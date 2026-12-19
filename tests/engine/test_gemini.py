"""Gemini (free tier): the request Google receives, the tool loop, refusals, rate limits and provider choice.
No network: a fake transport stands in for generativelanguage.googleapis.com."""
import io
import json
import urllib.error

import pytest

from backend import assistant, gemini, llm
from backend import translate as mt

SCHEMA = {"type": "object", "properties": {"items": {"type": "array", "items": {"type": "object",
          "properties": {"key": {"type": "string"}, "text": {"type": "string"}}, "additionalProperties": False}}},
          "required": ["items"], "additionalProperties": False}

ARJUN = {"profile_id": "CUS-Y8WBE7QA"}


@pytest.fixture
def gem(monkeypatch):
    for k in ("SAFFRON_OFFLINE", "SAFFRON_PROVIDER", "GOOGLE_API_KEY", "ANTHROPIC_API_KEY",
              "GEMINI_MODEL", "GEMINI_FALLBACK_MODEL", "GROQ_API_KEY"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    return monkeypatch


def reply(parts, finish="STOP"):
    return {"candidates": [{"content": {"role": "model", "parts": parts}, "finishReason": finish}]}


class FakeHTTP:
    def __init__(self, body):
        self.body = json.dumps(body).encode()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self):
        return self.body


def test_provider_choice(monkeypatch):
    for k in ("SAFFRON_OFFLINE", "SAFFRON_PROVIDER", "GEMINI_API_KEY", "GOOGLE_API_KEY", "GROQ_API_KEY"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setattr(llm, "_claude_ready", lambda: False)
    assert llm.provider() is None and not llm.available() and llm.name() is None
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    assert llm.provider() == "gemini" and llm.name() == "Gemini"
    monkeypatch.setattr(llm, "_claude_ready", lambda: True)
    assert llm.provider() == "gemini"                      # the free key wins when both are set
    monkeypatch.setenv("SAFFRON_PROVIDER", "claude")
    assert llm.provider() == "claude"
    monkeypatch.setenv("SAFFRON_OFFLINE", "1")
    assert llm.provider() is None


def test_request_shape(gem):
    seen = {}

    def fake_open(req, timeout):
        seen["url"], seen["headers"], seen["body"] = req.full_url, dict(req.header_items()), json.loads(req.data)
        return FakeHTTP(reply([{"text": "ok"}]))

    gemini.generate("Be kind.", [{"role": "user", "parts": [{"text": "hi"}]}], tools=assistant.TOOLS, _open=fake_open)
    assert gemini.model() == "gemini-2.5-flash"
    assert seen["url"].endswith("/v1beta/models/gemini-2.5-flash:generateContent")
    assert seen["headers"]["X-goog-api-key"] == "test-key"          # key in a header, never in the URL
    assert "key=" not in seen["url"]
    body = seen["body"]
    assert body["systemInstruction"] == {"parts": [{"text": "Be kind."}]}
    decls = {d["name"]: d for d in body["tools"][0]["functionDeclarations"]}
    assert set(decls) == {t["name"] for t in assistant.TOOLS}
    assert "parameters" not in decls["assess_family"]               # no-input tools send no empty object
    assert "additionalProperties" not in json.dumps(body["tools"])   # Gemini's schema subset rejects it
    assert decls["quote_plan"]["parameters"]["required"] == ["product_id"]
    assert "thinkingConfig" not in body["generationConfig"]          # 2.5 models reject thinkingLevel
    assert "responseMimeType" not in body["generationConfig"] and "responseFormat" not in body["generationConfig"]

    gemini.generate("s", [], json_schema=SCHEMA, _open=fake_open)
    cfg = seen["body"]["generationConfig"]
    assert cfg["responseMimeType"] == "application/json"
    assert cfg["responseSchema"]["required"] == ["items"] and "additionalProperties" not in json.dumps(cfg["responseSchema"])
    assert "responseFormat" not in cfg

    gem.setenv("GEMINI_MODEL", "gemini-3.6-flash")                   # newer models get a short thinking level
    gemini.generate("s", [], _open=fake_open)
    assert seen["url"].endswith("/models/gemini-3.6-flash:generateContent")
    assert seen["body"]["generationConfig"]["thinkingConfig"] == {"thinkingLevel": "low"}


def _http_error(code, message):
    def fake_open(req, timeout):
        raise urllib.error.HTTPError(req.full_url, code, "err", {}, io.BytesIO(json.dumps({"error": {"message": message}}).encode()))
    return fake_open


def test_http_error_is_named_and_logged_without_the_key(gem, capsys):
    gem.setenv("GEMINI_FALLBACK_MODEL", "none")
    with pytest.raises(gemini.GeminiError) as e:
        gemini.generate("s", [], _open=_http_error(400, "API key not valid: test-key"))
    assert e.value.status == 400
    err = capsys.readouterr().err
    assert "gemini-2.5-flash HTTP 400: API key not valid" in err and "test-key" not in err


@pytest.mark.parametrize("code", [400, 404, 429, 503])
def test_model_level_errors_try_the_fallback_models(gem, capsys, code):
    urls = []

    def fake_open(req, timeout):
        urls.append(req.full_url)
        if len(urls) == 1:
            return _http_error(code, "nope")(req, timeout)
        return FakeHTTP(reply([{"text": "ok"}]))

    resp = gemini.generate("s", [], _open=fake_open)
    assert gemini.text_of(resp["candidates"][0]["content"]) == "ok"
    assert [u.split("/models/")[1] for u in urls] == ["gemini-2.5-flash:generateContent", "gemini-2.5-flash-lite:generateContent"]
    assert f"retrying on gemini-2.5-flash-lite after gemini-2.5-flash returned {code}" in capsys.readouterr().err


def test_free_tier_cascade_order(gem):
    urls = []

    def fake_open(req, timeout):
        urls.append(req.full_url.split("/models/")[1].split(":")[0])
        if len(urls) < 2:
            return _http_error(404, "models/x is not found for API version v1beta")(req, timeout)
        return FakeHTTP(reply([{"text": "ok"}]))

    gemini.generate("s", [], _open=fake_open)
    assert urls == ["gemini-2.5-flash", "gemini-2.5-flash-lite"]
    gem.setenv("GEMINI_FALLBACK_MODEL", "none")
    assert gemini.fallback_models() == [] and gemini.fallback_model() == ""


def test_account_errors_and_exhausted_chains_do_not_loop(gem):
    calls = []

    def count(code, msg="x"):
        def fake_open(req, timeout):
            calls.append(req.full_url)
            return _http_error(code, msg)(req, timeout)
        return fake_open

    with pytest.raises(gemini.GeminiError) as e:                     # a bad key: no other model would help
        gemini.generate("s", [], _open=count(400, "API key not valid. Please pass a valid API key."))
    assert len(calls) == 1 and e.value.reason() == {"provider": "gemini", "status": 400, "model": "gemini-2.5-flash",
                                                    "message": "API key not valid. Please pass a valid API key."}
    calls.clear()
    with pytest.raises(gemini.GeminiError):
        gemini.generate("s", [], _open=count(400, "User location is not supported for the API use."))
    assert len(calls) == 1
    calls.clear()
    with pytest.raises(gemini.GeminiError) as e:                     # every model limited: each tried once, then offline
        gemini.generate("s", [], _open=count(429))
    assert len(calls) == 2 and e.value.status == 429 and e.value.model == "gemini-2.5-flash-lite"
    calls.clear()
    with pytest.raises(gemini.GeminiError):                          # Google's quota text mentions billing: still a 429
        gemini.generate("s", [], _open=count(429, "You exceeded your current quota, please check your plan and billing details."))
    assert len(calls) == 2
    calls.clear()
    with pytest.raises(gemini.GeminiError):
        gemini.generate("s", [], _open=count(401))                   # not in RETRY_ON
    assert len(calls) == 1


def test_offline_fallback_says_why(gem, capsys):
    def bad(*a, **k):
        raise gemini.GeminiError(400, "Invalid JSON payload received.", "gemini-2.5-flash")
    gem.setattr(gemini, "generate", bad)
    r = assistant.answer("What is a rider?", ARJUN)
    assert r["mode"] == "offline" and r["parts"][0]["key"] == "gdef.rider"
    assert r["fallback_reason"] == {"provider": "gemini", "status": 400, "model": "gemini-2.5-flash", "message": "Invalid JSON payload received."}
    assert "answered offline" in capsys.readouterr().err
    from fastapi.testclient import TestClient
    from backend.api import app
    j = TestClient(app).post("/api/assistant", json={"question": "What is a rider?", "state": ARJUN}).json()
    assert j["fallback_reason"]["status"] == 400


def test_conversation_alternates_and_opens_with_the_visitor(gem):
    seen = {}

    def fake(system, contents, **k):
        seen["contents"] = [dict(c, parts=list(c["parts"])) for c in contents]
        return reply([{"text": "Sure."}])
    gem.setattr(gemini, "generate", fake)
    history = [{"role": "assistant", "text": "Hello"}, {"role": "user", "text": "hi"}, {"role": "user", "text": "  "},
               {"role": "user", "text": "what is a rider"}, {"role": "assistant", "text": "A rider is an add-on."},
               {"role": "assistant", "text": "Anything else?"}, {"role": "user", "text": "and waiver?"}]
    r = assistant.answer("and waiver?", ARJUN, history=history)
    assert r["mode"] == "model"
    roles = [c["role"] for c in seen["contents"]]
    assert roles[0] == "user" and all(a != b for a, b in zip(roles, roles[1:]))
    assert all(p["text"].strip() for c in seen["contents"] for p in c["parts"])
    assert seen["contents"][-1]["parts"][0]["text"] == "and waiver?"   # the repeated question is not sent twice


def test_env_file_loads_without_overriding_real_variables(tmp_path, monkeypatch):
    from backend import envfile
    f = tmp_path / ".env"
    f.write_text('# local\nexport GEMINI_API_KEY="from-file"\nGEMINI_MODEL=gemini-x # note\nSAFFRON_T_KEEP=file\n', encoding="utf-8")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.setenv("SAFFRON_T_KEEP", "render")
    assert envfile.load(f) == 2
    import os
    assert os.environ["GEMINI_API_KEY"] == "from-file" and os.environ["GEMINI_MODEL"] == "gemini-x"
    assert os.environ["SAFFRON_T_KEEP"] == "render"                   # the real environment wins
    for k in ("GEMINI_API_KEY", "GEMINI_MODEL"):
        monkeypatch.delenv(k)


def test_tool_loop_keeps_signatures_and_answers(gem):
    sent = []
    script = [
        reply([{"functionCall": {"id": "c1", "name": "assess_family", "args": {}}, "thoughtSignature": "SIG-1"}]),
        reply([{"functionCall": {"id": "c2", "name": "add_action", "args": {"kind": "set_cover", "label": "Use ₹1.05 Cr", "value": 10500000}}}]),
        reply([{"text": "Thinking…", "thought": True}, {"text": "आपके परिवार को ₹1.04 Cr और चाहिए।"}]),
    ]

    def fake_generate(system, contents, tools=None, **kw):
        sent.append({"system": system, "contents": json.loads(json.dumps(contents)), "tools": tools})
        return script[len(sent) - 1]

    gem.setattr(gemini, "generate", fake_generate)
    r = assistant.answer("मुझे कितना कवर चाहिए?", ARJUN, "Hindi", [{"role": "assistant", "text": "Hello"}])
    assert r["mode"] == "model" and r["model"] == "Gemini"
    assert r["reply"] == "आपके परिवार को ₹1.04 Cr और चाहिए।"            # thought parts are not shown
    assert r["actions"] == [{"kind": "set_cover", "label": "Use ₹1.05 Cr", "value": 10500000}]
    # history starts with the visitor, the model's turn went back unchanged (signature kept), results matched by id
    second = sent[1]["contents"]
    assert second[0]["role"] == "user"
    assert second[-2] == {"role": "model", "parts": [{"functionCall": {"id": "c1", "name": "assess_family", "args": {}}, "thoughtSignature": "SIG-1"}]}
    fr = second[-1]["parts"][0]["functionResponse"]
    assert second[-1]["role"] == "user" and fr["id"] == "c1" and fr["name"] == "assess_family"
    assert "₹1.04 Cr" in json.dumps(fr["response"], ensure_ascii=False)
    assert "reply in Hindi, the language the site is set to" in sent[0]["system"] and "Hinglish" in sent[0]["system"] and "Saffron Kesaro Return" in sent[0]["system"]


def test_blocked_rate_limited_or_empty_falls_back_offline(gem):
    gem.setattr(gemini, "generate", lambda *a, **k: reply([], "SAFETY"))
    r = assistant.answer("How much cover do I need?", ARJUN)
    assert r["mode"] == "offline" and r["note"] == "refusal" and r["parts"][0]["key"] == "as.cover"

    gem.setattr(gemini, "generate", lambda *a, **k: {"promptFeedback": {"blockReason": "SAFETY"}})
    assert assistant.answer("How much cover do I need?", ARJUN)["note"] == "refusal"

    def limited(*a, **k):
        raise gemini.GeminiError(429, "Quota exceeded")
    gem.setattr(gemini, "generate", limited)
    r = assistant.answer("How much cover do I need?", ARJUN)
    assert r["mode"] == "offline" and r["note"] == "model_error" and r["tried"][0]["provider"] == "gemini"
    assert r["fallback_reason"]["status"] == 429

    gem.setattr(gemini, "generate", lambda *a, **k: {"candidates": []})
    assert assistant.answer("How much cover do I need?", ARJUN)["note"] == "empty"


def test_page_translation_never_spends_the_gemini_quota(gem, tmp_path):
    gem.setattr(mt, "CACHE", tmp_path)

    def must_not_run(*a, **k):
        raise AssertionError("translation called Gemini")
    gem.setattr(gemini, "generate", must_not_run)
    from backend import googlemt
    gem.setattr(googlemt, "translate_texts", lambda code, texts: ["नमस्ते {name}" for _ in texts])
    r = mt.translate("hi", "Hindi", {"a": "Hello {name}"})
    assert r["ok"] and r["strings"] == {"a": "नमस्ते {name}"}

@pytest.mark.parametrize("status,msg", [(429, "You exceeded your current quota, please check your plan and billing details."),
                                        (404, "This model models/gemini-2.0-flash is no longer available.")])
def test_ask_model_fails_over_from_gemini_to_groq(gem, capsys, status, msg):
    from backend import groq
    gem.setenv("GROQ_API_KEY", "groq-key")
    gem.setattr(llm, "_claude_ready", lambda: False)

    def gemini_down(*a, **k):
        raise gemini.GeminiError(status, msg, "gemini-2.5-flash-lite")
    gem.setattr(gemini, "generate", gemini_down)
    gem.setattr(groq, "chat", lambda messages, tools=None, **kw: {"role": "assistant", "content": "आपको ₹1.05 Cr कवर चाहिए।",
                                                                 "model": "llama-3.3-70b-versatile"})
    r = assistant.ask_model("मुझे कितना कवर चाहिए?", assistant.Ctx(ARJUN), "Hindi", [])
    assert r["ok"] and r["mode"] == "model" and r["model"] == "Groq (Llama 3.3 70B)"
    assert r["tried"] == [{"provider": "gemini", "status": status, "model": "gemini-2.5-flash-lite", "message": msg}]
    assert "gemini failed, trying the next provider" in capsys.readouterr().err
    a = assistant.answer("मुझे कितना कवर चाहिए?", ARJUN, "Hindi", [])          # the endpoint path too: never offline here
    assert a["mode"] == "model" and a["model"] == "Groq (Llama 3.3 70B)"


def test_default_cascade_has_no_retired_models():
    assert gemini.DEFAULT_MODEL == "gemini-2.5-flash" and gemini.DEFAULT_FALLBACK == "gemini-2.5-flash-lite"
    assert "2.0" not in gemini.DEFAULT_MODEL + gemini.DEFAULT_FALLBACK
