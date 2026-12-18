"""The assistant: offline intents answer from the engine; the model loop runs engine tools and returns buttons."""
from types import SimpleNamespace as NS

from fastapi.testclient import TestClient

from backend import assistant, llm
from backend.api import app

client = TestClient(app)
ARJUN = {"profile_id": "CUS-Y8WBE7QA"}


def off(monkeypatch):
    monkeypatch.setenv("SAFFRON_OFFLINE", "1")


def test_question_is_required_and_named(monkeypatch):
    off(monkeypatch)
    r = client.post("/api/assistant", json={"question": "   "})
    assert r.status_code == 422 and r.json()["errors"][0]["field"] == "question"
    r = client.post("/api/assistant", json={"question": "x" * 601})
    assert r.json()["errors"][0]["code"] == "too_long"


def test_offline_cover_uses_engine_numbers(monkeypatch):
    off(monkeypatch)
    r = client.post("/api/assistant", json={"question": "How much cover do I need?", "state": ARJUN}).json()
    assert r["mode"] == "offline"
    v = r["parts"][0]["vars"]
    assert r["parts"][0]["key"] == "as.cover" and v["gap"] == 10405544 and v["price"] == 992 and v["plan"] == "Saffron Kesaro Term"
    assert r["actions"][0] == {"kind": "open_section", "section": "stage-2", "label_key": "as.btn_breakdown", "label": "Show the breakdown"}


def test_offline_without_details_asks_for_step_1(monkeypatch):
    off(monkeypatch)
    r = client.post("/api/assistant", json={"question": "What will it cost me?"}).json()
    assert r["parts"][0]["key"] == "as.no_details" and r["actions"][0]["section"] == "stage-1"


def test_offline_whatif_glossary_plan_advisor(monkeypatch):
    off(monkeypatch)
    ask = lambda q: client.post("/api/assistant", json={"question": q, "state": ARJUN}).json()
    w = ask("What if I lose my job?")
    assert w["parts"][0]["key"] == "as.whatif" and w["actions"][0] == {"kind": "run_whatif", "preset": "job_loss", "label_key": "as.btn_whatif", "label": "See it side by side"}
    g = ask("What is a free-look period?")
    assert g["parts"][0]["key"] == "gdef.free-look-period" and g["parts"][0]["irdai"] is True and "**" not in g["parts"][0]["en"]
    p = ask("Tell me about Kesaro Return")
    assert p["actions"][0]["kind"] == "open_plan" and p["parts"][0]["head"] == "Saffron Kesaro Return"
    a = ask("Can I talk to an advisor in Hindi?")
    assert a["parts"][0]["key"] == "as.advisor" and a["actions"][0]["kind"] == "book_advisor"
    assert ask("blah")["parts"][0]["key"] == "as.help"


def test_tools_return_short_rupees_and_guard_inputs():
    ctx = assistant.Ctx(ARJUN)
    a = assistant.t_assess(ctx, {})
    assert a["gap"] == "₹1.04 Cr" and a["suggested_plan"]["monthly"] == "₹992"
    q = assistant.t_quote(ctx, {"product_id": "PRD-X4CBUF", "sum_assured": 10500000, "term": 29})
    assert q["ok"] and q["instalment"] == "₹992" and q["within_rules"]
    assert assistant.t_quote(ctx, {"product_id": "nope"})["error"] == "unknown_product"
    assert assistant.t_action(ctx, {"kind": "open_section", "label": "x", "section": "attic"})["error"] == "bad_section"
    assert assistant.t_assess(assistant.Ctx({}), {})["error"] == "no_details"


def _msg(content, stop):
    return NS(content=content, stop_reason=stop)


def test_model_loop_runs_tools_then_answers(monkeypatch):
    monkeypatch.delenv("SAFFRON_OFFLINE", raising=False)
    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(llm, "provider", lambda: "claude")
    seen = []
    script = [
        _msg([NS(type="tool_use", id="t1", name="assess_family", input={}, model_dump=lambda: {"type": "tool_use", "id": "t1", "name": "assess_family", "input": {}})], "tool_use"),
        _msg([NS(type="tool_use", id="t2", name="add_action", input={"kind": "set_cover", "label": "Use ₹1.05 Cr", "value": 10500000},
                 model_dump=lambda: {"type": "tool_use", "id": "t2", "name": "add_action", "input": {}})], "tool_use"),
        _msg([NS(type="text", text="आपके परिवार को ₹1.04 Cr और चाहिए।", model_dump=lambda: {"type": "text", "text": "x"})], "end_turn"),
    ]

    def fake_create(**kw):
        seen.append({**kw, "messages": list(kw["messages"])})
        return script[len(seen) - 1]

    monkeypatch.setattr(llm, "create", fake_create)
    r = assistant.answer("मुझे कितना कवर चाहिए?", ARJUN, "Hindi", [])
    assert r["mode"] == "model" and r["reply"].startswith("आपके") and r["actions"] == [{"kind": "set_cover", "label": "Use ₹1.05 Cr", "value": 10500000}]
    # the engine's answer went back to the model, and the system prompt asked for Hindi and carried the catalogue
    tool_result = seen[1]["messages"][-1]["content"][0]
    assert tool_result["tool_use_id"] == "t1" and "₹1.04 Cr" in tool_result["content"]
    assert "Reply in Hindi" in seen[0]["system"][0]["text"] and "Saffron Kesaro Return" in seen[0]["system"][0]["text"]
    assert seen[0]["output_config"] == {"effort": "low"} and "tool_choice" not in seen[0]


def test_model_refusal_or_error_falls_back_offline(monkeypatch):
    monkeypatch.delenv("SAFFRON_OFFLINE", raising=False)
    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(llm, "provider", lambda: "claude")
    monkeypatch.setattr(llm, "create", lambda **kw: _msg([], "refusal"))
    r = assistant.answer("How much cover do I need?", ARJUN)
    assert r["mode"] == "offline" and r["note"] == "refusal" and r["parts"][0]["key"] == "as.cover"

    def boom(**kw):
        raise TimeoutError("slow")
    monkeypatch.setattr(llm, "create", boom)
    r = assistant.answer("How much cover do I need?", ARJUN)
    assert r["mode"] == "offline" and r["note"] == "model_error"


def test_every_offline_key_is_translated_in_all_languages():
    import json, pathlib, re
    src = pathlib.Path(assistant.__file__).read_text(encoding="utf-8")
    sent = {"as." + k: en for k, en in re.findall(r'P\("(\w+)", "((?:[^"\\]|\\.)*)"', src)}
    buttons = set(re.findall(r'"label_key": "(as\.\w+)"', src))
    assert len(sent) >= 8 and len(buttons) >= 7
    i18n = pathlib.Path(assistant.__file__).resolve().parent.parent / "i18n"
    en = json.loads((i18n / "en.json").read_text(encoding="utf-8"))
    for k, text in sent.items():
        assert en[k] == text, k                      # the English file says exactly what the engine says
    for code in ["hi", "ur", "mr", "te", "ml", "ta", "or", "pa", "bn", "kn", "gu"]:
        d = json.loads((i18n / f"{code}.json").read_text(encoding="utf-8"))
        for k in list(sent) + sorted(buttons):
            assert k in d, (code, k)
            assert sorted(re.findall(r"\{\w+\}", d[k])) == sorted(re.findall(r"\{\w+\}", en[k])), (code, k)
