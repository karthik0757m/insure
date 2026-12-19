"""Shared test setup: "today" is pinned to the data pack's own first booking day, so advisor slots are stable."""
import pytest


@pytest.fixture(autouse=True)
def _pack_date(monkeypatch):
    monkeypatch.setenv("SAFFRON_TODAY", "2026-10-26")
