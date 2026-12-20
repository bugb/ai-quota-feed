"""Read the Claude Code quota with `claude -p /usage`."""
import json
import os
import re
import shutil
import subprocess
from datetime import datetime, timedelta, timezone

MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()

# Examples:
#   Current session: 12% used · resets 3:30pm (UTC)
#   Current week (all models): 4% used · day 7 of 7 · resets Dec 20, 9pm (UTC)
LINE = re.compile(r"^Current (session|week)(?: \(([^)]+)\))?: (\d+(?:\.\d+)?)% used(.*)$")
RESET = re.compile(
    r"resets (?:([A-Z][a-z]{2}) (\d{1,2})(?:,| at) )?(\d{1,2})(?::(\d\d))?(am|pm) \(UTC\)"
)


def binary():
    return os.environ.get("CLAUDE_BIN") or shutil.which("claude") or os.path.expanduser("~/.local/bin/claude")


def epoch_ms(text, now):
    """Time of the reset. The text has no year, and sometimes no date."""
    found = RESET.search(text)
    if not found:
        return None
    month, day, hour, minute, half = found.groups()
    hour = int(hour) % 12 + (12 if half == "pm" else 0)
    when = now.replace(hour=hour, minute=int(minute or 0), second=0, microsecond=0)
    if month:
        when = when.replace(month=MONTHS.index(month) + 1, day=int(day))
        if when < now - timedelta(days=2):
            when = when.replace(year=when.year + 1)
    elif when <= now:
        when += timedelta(days=1)
    return int(when.timestamp() * 1000)


def parse(doc, now):
    if doc.get("is_error") or doc.get("num_turns") != 0:
        raise RuntimeError("usage command failed")
    rows = []
    for line in doc.get("result", "").splitlines():
        found = LINE.match(line.strip())
        if not found:
            continue
        kind, group, used, rest = found.groups()
        rows.append({
            "tool": "claude",
            "group": "" if group in (None, "all models") else group,
            "window": "5h" if kind == "session" else "week",
            "left": max(0, min(100, round(100 - float(used)))),
            "resets": epoch_ms(rest, now),
        })
    if not rows:
        raise RuntimeError("no quota rows (is claude logged in?)")
    return rows


def read(timeout=120):
    # UTC makes the reset text clear. No hooks, MCP servers, updates or saved session.
    env = dict(os.environ, TZ="UTC", DISABLE_AUTOUPDATER="1")
    done = subprocess.run(
        [binary(), "-p", "/usage", "--output-format", "json", "--no-session-persistence",
         "--strict-mcp-config", "--settings", '{"disableAllHooks": true}'],
        env=env, cwd="/", stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=timeout,
    )
    if done.returncode != 0:
        raise RuntimeError(f"claude exit code {done.returncode}")
    return parse(json.loads(done.stdout), datetime.now(timezone.utc))
