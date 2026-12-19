"""Load KEY=VALUE lines from the project's .env into os.environ, standard library only.

Real environment variables always win (Render's dashboard settings are never overridden). Safe to call
more than once. Lines may be blank, comments (#), or start with `export `; values may be quoted.
"""
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
_loaded = False


def load(path: Path | None = None) -> int:
    """Returns how many variables were added."""
    global _loaded
    if _loaded and path is None:
        return 0
    _loaded = _loaded or path is None
    f = path or ROOT / ".env"
    try:
        lines = f.read_text(encoding="utf-8-sig").splitlines()
    except OSError:
        return 0
    added = 0
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
            v = v[1:-1]
        elif " #" in v:
            v = v.split(" #", 1)[0].rstrip()
        if k and k not in os.environ:
            os.environ[k] = v
            added += 1
    return added
