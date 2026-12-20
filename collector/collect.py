#!/usr/bin/env python3
"""Build the quota document and send it to the Worker with PUT."""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import agy
import claude
import codex

READERS = {"agy": agy.read, "codex": codex.read, "claude": claude.read}


def load_env(path):
    """Add the values of the env file for a manual run. systemd sets them itself."""
    if not path.is_file():
        return
    for line in path.read_text().splitlines():
        name, sep, value = line.partition("=")
        if sep and not name.startswith("#"):
            os.environ.setdefault(name.strip(), value.strip())


def state_file():
    folder = os.environ.get("STATE_DIRECTORY") or os.path.expanduser("~/.local/state/ai-quota-feed")
    return Path(folder) / "last-good.json"


def load_state(path):
    try:
        state = json.loads(path.read_text())
        return state if isinstance(state, dict) else {}
    except (OSError, ValueError):
        return {}


def reason(error):
    """A short text with no path, no address and no account data."""
    if isinstance(error, FileNotFoundError):
        return "CLI not found"
    if "Timeout" in type(error).__name__:
        return "timed out"
    if type(error) is RuntimeError:
        return str(error)
    return "unexpected answer"


def build(readers, state, now_ms):
    """Return the document. A failed tool keeps its last good rows in `state`."""
    meters, errors = [], {}
    for tool, read in readers.items():
        try:
            state[tool] = read()
        except Exception as error:  # one tool must not stop the other
            errors[tool] = reason(error)
        meters += state.get(tool, [])
    return {"updated": now_ms, "meters": meters, "errors": errors}


def put(url, token, document):
    if not url.startswith("https://"):
        raise ValueError("READ_URL must use https")
    request = urllib.request.Request(
        url, data=json.dumps(document).encode(), method="PUT",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "User-Agent": "ai-quota-feed",
        },
    )
    with urllib.request.urlopen(request, timeout=30):
        pass


def main():
    load_env(Path(__file__).resolve().parents[1] / ".env")
    url, token = os.environ.get("READ_URL"), os.environ.get("WRITE_TOKEN")
    if not url or not token:
        print("READ_URL and WRITE_TOKEN are necessary", file=sys.stderr)
        return 2

    path = state_file()
    state = load_state(path)
    document = build(READERS, state, int(time.time() * 1000))
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(state))
    temporary.replace(path)

    for tool, text in document["errors"].items():
        print(f"{tool}: {text}", file=sys.stderr)
    try:
        put(url, token, document)
    except urllib.error.HTTPError as error:
        print(f"PUT failed: HTTP {error.code}", file=sys.stderr)
        return 1
    except Exception as error:  # the message can hold the address: print the type only
        print(f"PUT failed: {type(error).__name__}", file=sys.stderr)
        return 1
    print(f"sent {len(document['meters'])} meters, {len(document['errors'])} errors")
    return 0


if __name__ == "__main__":
    sys.exit(main())
