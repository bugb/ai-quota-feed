"""Read the agy (Antigravity CLI) quota with `agy usage --json`."""
import json
import os
import shutil
import subprocess
from datetime import datetime

WINDOWS = {"5h": "5h", "weekly": "week"}


def binary():
    return os.environ.get("AGY_BIN") or shutil.which("agy") or os.path.expanduser("~/.local/bin/agy")


def epoch_ms(text):
    if not text:
        return None
    return int(datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() * 1000)


def parse(doc):
    if doc.get("status") != "SUCCESS":
        raise RuntimeError("usage command failed")
    rows = []
    for group in doc["command"]["data"]["groups"]:
        name = group["name"].removesuffix(" Models").removesuffix(" models")
        for bucket in group["buckets"]:
            window = WINDOWS.get(bucket["window"])
            fraction = bucket.get("remaining_fraction")
            if window is None or fraction is None:
                continue
            rows.append({
                "tool": "agy",
                "group": name,
                "window": window,
                "left": max(0, min(100, round(fraction * 100))),
                "resets": epoch_ms(bucket.get("reset_time")),
            })
    if not rows:
        raise RuntimeError("no quota rows")
    return rows


def read(timeout=60):
    env = dict(os.environ)
    # Without an SSH variable, agy does not use the saved token file.
    env.setdefault("SSH_CONNECTION", "127.0.0.1 1 127.0.0.1 22")
    done = subprocess.run(
        [binary(), "usage", "--json"], env=env, stdin=subprocess.DEVNULL,
        capture_output=True, text=True, timeout=timeout,
    )
    if done.returncode != 0:
        raise RuntimeError(f"agy exit code {done.returncode}")
    return parse(json.loads(done.stdout))
