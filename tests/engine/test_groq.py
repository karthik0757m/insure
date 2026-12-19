"""Groq backup and the provider chain: Gemini → Groq → offline. No network: a fake transport stands in for api.groq.com."""
import io
import json
import urllib.error

import pytest

from backend import assistant, gemini, groq, llm

ARJUN = {"profile_id": "CUS-Y8WBE7QA"}


@pytest.fixture
def keys(monkeypatch):
    for k in ("SAFFRON_OFFLINE", "SAFFRON_PROVIDER", "GOOGLE_API_KEY", "GROQ_MODEL", "GEMINI_MODEL", "GEMINI_FALLBACK_MODEL"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("GEMINI_API_KEY", "g-key")
    monkeypatch.setenv("GROQ_API_KEY", "groq-key")
    monkeypatch.setattr(llm, "_claude_ready", lambda: False)
    return monkeypatch


class FakeHTTP:
    def __init__(self, body):
        self.body = json.dumps(body).encode()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self):
        return self.body


def completion(message, finish="stop"):
    return {"choices": [{"message": {"role": "assistant", **message}, "finish_reason": finish}]}


def test_chain_order_and_forcing(keys):
    assert llm.chain() == ["gemini", "groq"] and llm.provider() == "gemini"
    keys.setenv("SAFFRON_PROVIDER", "groq")
    assert llm.chain() == ["groq", "gemini"]
    keys.delenv("SAFFRON_PROVIDER")
    keys.delenv("GEMINI_API_KEY")
    assert llm.chain() == ["groq"] and llm.name() == "Groq (Llama 3.3 70B)"
    keys.setenv("SAFFRON_OFFLINE", "1")
    assert llm.chain() == [] and not llm.available()


def test_request_shape(keys):
    seen = {}

    def fake_open(req, timeout):
        seen["url"], seen["headers"], seen["body"] = req.full_url, dict(req.header_items()), json.loads(req.data)
        return FakeHTTP(completion({"content": "ok"}))

    msg = groq.chat([{"role": "user", "content": "hi"}], tools=assistant.TOOLS, _open=fake_open)
    assert msg["content"] == "ok"
    assert seen["url"] == "https://api.groq.com/openai/v1/chat/completions"
    assert seen["headers"]["Authorization"] == "Bearer groq-key"
    body = seen["body"]
    assert body["model"] == "llama-3.3-70b-versatile" and body["tool_choice"] == "auto"
    fns = {t["function"]["name"]: t["function"] for t in body["tools"]}
    assert set(fns) == {t["name"] for t in assistant.TOOLS} and all(t["type"] == "function" for t in body["tools"])
    assert fns["assess_family"]["parameters"]["type"] == "object" and fns["assess_family"]["parameters"]["properties"] == {}
    assert fns["quote_plan"]["parameters"]["required"] == ["product_id"]


def test_rate_limit_is_named_and_the_key_never_logged(keys, capsys):
    def fake_open(req, timeout):
        raise urllib.error.HTTPError(req.full_url, 429, "x", {}, io.BytesIO(json.dumps(
            {"error": {"message": "Rate limit reached (groq-key)", "type": "tokens"}}).encode()))
    with pytest.raises(groq.GroqError) as e:
        groq.chat([{"role": "user", "content": "hi"}], _open=fake_open)
    assert e.value.status == 429 and e.value.reason()["provider"] == "groq"
    err = capsys.readouterr().err
    assert "HTTP 429" in err and "groq-key" not in err


def test_tool_loop_runs_engine_tools(keys):
    calls = []
    script = [
        completion({"content": None, "tool_calls": [{"id": "c1", "type": "function",
                    "function": {"name": "assess_family", "arguments": "{}"}}]}, "tool_calls"),
        completion({"content": "Your family would need ₹2.08 Cr."}),
    ]

    def fake_chat(messages, tools=None, **kw):
        calls.append([dict(m) for m in messages])
        return {**script[len(calls) - 1]["choices"][0]["message"], "finish_reason": None, "model": "llama-3.3-70b-versatile"}

    keys.setattr(groq, "chat", fake_chat)
    keys.delenv("GEMINI_API_KEY")
    r = assistant.answer("How much cover?", ARJUN)
    assert r["mode"] == "model" and r["model"] == "Groq (Llama 3.3 70B)" and r["reply"].startswith("Your family")
    tool_msg = calls[1][-1]
    assert tool_msg["role"] == "tool" and tool_msg["tool_call_id"] == "c1"
    assert "total_need" in json.loads(tool_msg["content"])          # the number came from the engine
    assert calls[0][0]["role"] == "system" and "Features:" not in calls[0][0]["content"]   # the compact catalogue


def test_gemini_quota_falls_to_groq_then_offline(keys, capsys):
    def limited(*a, **k):
        raise gemini.GeminiError(429, "You exceeded your current quota", "gemini-2.0-flash")
    keys.setattr(gemini, "generate", limited)
    keys.setattr(groq, "chat", lambda messages, tools=None, **kw: {"role": "assistant", "content": "From Groq."})
    r = assistant.answer("What should I do?", ARJUN)
    assert r["mode"] == "model" and r["reply"] == "From Groq." and r["fallback_reason"]["provider"] == "gemini"

    def groq_limited(*a, **k):
        raise groq.GroqError(429, "Rate limit reached", "llama-3.3-70b-versatile")
    keys.setattr(groq, "chat", groq_limited)
    r = assistant.answer("walk me through the calculation process", ARJUN)
    assert r["mode"] == "offline" and [t["provider"] for t in r["tried"]] == ["gemini", "groq"]
    assert r["parts"][0]["key"] == "as.walk_intro"                  # the walkthrough still works with every key out of quota
    assert "answered offline after 2 provider(s)" in capsys.readouterr().err


def test_groq_falls_back_to_its_second_model(keys, capsys):
    urls = []

    def fake_open(req, timeout):
        body = json.loads(req.data)
        urls.append(body["model"])
        if body["model"] == "llama-3.3-70b-versatile":
            raise urllib.error.HTTPError(req.full_url, 413, "x", {}, io.BytesIO(json.dumps(
                {"error": {"message": "Request too large for model on tokens per minute (TPM): Limit 12000"}}).encode()))
        return FakeHTTP({"model": body["model"], **completion({"content": "ok"})})

    msg = groq.chat([{"role": "user", "content": "hi"}], _open=fake_open)
    assert urls == ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"] and msg["model"] == "llama-3.1-8b-instant"
    assert groq.label(msg["model"]) == "Groq (Llama 3.1 8B)"
    assert "retrying on llama-3.1-8b-instant after llama-3.3-70b-versatile returned 413" in capsys.readouterr().err
    urls.clear()

    def bad_key(req, timeout):
        urls.append(1)
        raise urllib.error.HTTPError(req.full_url, 401, "x", {}, io.BytesIO(b'{"error":{"message":"Invalid API Key"}}'))
    with pytest.raises(groq.GroqError):
        groq.chat([{"role": "user", "content": "hi"}], _open=bad_key)
    assert urls == [1]                                               # a bad key: no point trying another model
