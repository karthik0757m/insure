"""Stage 4: find an advisor (language first), show only bookable slots, book without double booking."""
from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime
from pathlib import Path

from .data import DATA, ROOT

DEMO_DATE = "2026-10-26"
DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
STATE = ROOT / "state" / "bookings.json"
_lock = threading.Lock()
_bookings: dict[str, dict] = {}


def _load():
    global _bookings
    try:
        _bookings = json.loads(STATE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        _bookings = {}


def _save():
    try:
        STATE.parent.mkdir(exist_ok=True)
        STATE.write_text(json.dumps(_bookings, indent=1), encoding="utf-8")
    except OSError:
        pass


def reset_bookings():
    with _lock:
        _bookings.clear()
        _save()


_load()


def _hm(s: str) -> int:
    h, m = s.split(":")
    return int(h) * 60 + int(m)


def works_on(adv, ts: str) -> bool:
    a, b = adv["working_days"].split("-")
    i, j, d = DAYS.index(a), DAYS.index(b), datetime.fromisoformat(ts).weekday()
    return i <= d <= j if i <= j else (d >= i or d <= j)


def in_lunch(adv, ts: str) -> bool:
    a, b = adv["lunch_break"].split("-")
    t = datetime.fromisoformat(ts)
    start = t.hour * 60 + t.minute
    return start < _hm(b) and start + 30 > _hm(a)


def in_shift(adv, ts: str) -> bool:
    t = datetime.fromisoformat(ts)
    start = t.hour * 60 + t.minute
    return _hm(adv["shift_start"]) <= start and start + 30 <= _hm(adv["shift_end"])


def advisor(aid: str) -> dict | None:
    return next((a for a in DATA.advisors if a["advisor_id"] == aid), None)


def rank(language: str | None = None, specialisation: str | None = None, mode: str | None = None) -> list[dict]:
    """Language first (people trust advice in their own language), then specialism, then rating and reviews."""
    out = []
    for a in DATA.advisors:
        if mode and mode not in a["consultation_modes"]:
            continue
        lang = bool(language) and language in a["languages"]
        spec = bool(specialisation) and specialisation in a["specialisations"]
        free = len(open_slots(a["advisor_id"]))
        out.append({**{k: v for k, v in a.items() if k != "email"}, "speaks_your_language": lang, "matches_need": spec, "open_slots": free})
    out.sort(key=lambda a: (not a["speaks_your_language"], not a["matches_need"], a["open_slots"] == 0, -a["rating"], -a["review_count"]))
    return out


def open_slots(aid: str, day: str | None = None) -> list[dict]:
    adv = advisor(aid)
    if not adv:
        return []
    return [s for s in DATA.slots
            if s["advisor_id"] == aid and s["status"] == "available" and s["slot_id"] not in _bookings
            and s["slot_start"] >= DEMO_DATE and (day is None or s["slot_start"].startswith(day))
            and works_on(adv, s["slot_start"]) and not in_lunch(adv, s["slot_start"]) and in_shift(adv, s["slot_start"])]


def _e(code, message, field=None):
    return {"ok": False, "errors": [{"code": code, "field": field, "message": message}]}


def book(slot_id: str, name: str, mode: str, contact: str | None = None, language: str | None = None, case: dict | None = None) -> dict:
    if not (name or "").strip():
        return _e("name_required", "Please tell us your name so the advisor knows who to expect.", "name")
    with _lock:
        slot = next((s for s in DATA.slots if s["slot_id"] == slot_id), None)
        if slot is None:
            return _e("slot_not_found", "That time slot doesn't exist. Please pick another.", "slot_id")
        adv = advisor(slot["advisor_id"])
        if mode not in adv["consultation_modes"]:
            return _e("mode_not_offered", f"{adv['advisor_name']} offers {', '.join(adv['consultation_modes'])} consultations.", "mode")
        if slot_id in _bookings or slot["status"] != "available" or slot not in open_slots(adv["advisor_id"]):
            return _e("slot_taken", "Someone has just booked that time. Please pick another slot.", "slot_id")
        bid = "BKG-" + uuid.uuid4().hex[:8].upper()
        rec = {"booking_id": bid, "slot_id": slot_id, "advisor_id": adv["advisor_id"], "advisor_name": adv["advisor_name"],
               "slot_start": slot["slot_start"], "slot_end": slot["slot_end"], "mode": mode, "name": name.strip()[:80],
               "contact": (contact or "")[:120], "language": language, "case": case or {}}
        _bookings[slot_id] = rec
        _save()
    return {"ok": True, "booking": rec}


def bookings() -> list[dict]:
    return list(_bookings.values())
