"""Claude Code quota, from the status line input of Claude Code.

Claude Code gives `rate_limits` to the status line command. The status line
calls save() and the collector calls read(). No login token is used.
"""
import json
import os
import time
from pathlib import Path

WINDOWS = {"five_hour": "5h", "seven_day": "week"}


def cache_file():
    return Path(os.path.expanduser("~/.cache/ai-quota-feed/claude.json"))


def _load(path):
    try:
        data = json.loads(path.read_text())
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save(payload, path=None):
    """Keep the newest value of each window.

    An idle session sends old values again, so in one window the used percent
    only goes up, and a later reset time replaces an earlier one.
    """
    limits = payload.get("rate_limits") or {}
    path = path or cache_file()
    stored = _load(path)
    changed = False
    for name in WINDOWS:
        window = limits.get(name) or {}
        used, resets = window.get("used_percentage"), window.get("resets_at")
        if used is None or resets is None:
            continue
        old = stored.get(name)
        if old is None or (resets, used) > (old["resets_at"], old["used_percentage"]):
            stored[name] = {"used_percentage": used, "resets_at": resets}
            changed = True
    if not changed:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f"{path.name}.{os.getpid()}")
    temporary.write_text(json.dumps(stored))
    temporary.replace(path)


def parse(stored, now):
    """Rows for the windows that are still open at `now` (seconds)."""
    rows = []
    for name, window in WINDOWS.items():
        bucket = stored.get(name)
        if not bucket or bucket["resets_at"] <= now:
            continue
        rows.append({
            "tool": "claude",
            "group": "",
            "window": window,
            "left": max(0, min(100, round(100 - bucket["used_percentage"]))),
            "resets": int(bucket["resets_at"] * 1000),
        })
    if not rows:
        raise RuntimeError("no recent Claude Code session")
    return rows


def read():
    return parse(_load(cache_file()), time.time())
