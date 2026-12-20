# Guide for AI agents and new contributors

Read this file first. `README.md` tells what the project does. `docs/SETUP.md` sets it up from zero.

## What the project is

Three parts and one JSON document:

| Part | Folder | Runs on | Language |
| --- | --- | --- | --- |
| Collector | `collector/` | A Linux host, from a systemd timer every 15 minutes (`systemd/`) | Python 3, standard library only |
| Worker | `worker/` | Cloudflare Workers with one KV namespace, deployed by `.github/workflows/deploy-worker.yml` | JavaScript (ES modules) |
| Widget | `widget/` | The Claude app on iPhone or iPad | JavaScript for the Claude widget runtime |

The collector reads each CLI (`collector/agy.py`, `codex.py`, `claude.py`), builds the document in `collect.py`, and sends it with `PUT` and a bearer token. The Worker keeps one copy in KV and serves it with `GET` at a random path. The widget reads it. The README has the JSON format.

## Hard rules

1. **No real values in git, issues, pull requests or logs.** That means the read address, `READ_PATH`, `WRITE_TOKEN`, the Cloudflare token and account ID, the `workers.dev` subdomain, email addresses, IP addresses and host names. Use the placeholders that the repo uses: `ai-quota-feed.example.workers.dev`, `replace-with-READ_PATH`, `replace-with-WRITE_TOKEN`.
2. **Never print a secret.** Do not `cat .env`, `echo $WRITE_TOKEN` or put a value in a command line. Send values to `gh secret set NAME` through a pipe. To check a value, count matches (`grep -c`), do not show it.
3. **The feed holds no account data.** Only the fields in the README. Error texts are short and hold no path, address or account (see `reason()` in `collect.py`).
4. **The collector must not spend quota.** Each reader uses a call that uses no tokens. Keep it so.
5. **One failed tool must not stop the others.** A failed tool keeps its last good rows (`build()` in `collect.py`).
6. **The workflow never runs on `pull_request_target`**, and a fork pull request gets no secrets. Keep `permissions: contents: read`.
7. **Worker logs stay off** (`observability.enabled: false` in `wrangler.jsonc`): request logs would hold the read path.
8. Commit with the GitHub noreply email address, not a private one.

## Test

```sh
python3 -m unittest discover -s collector/tests      # collector
cd worker && npm ci && npm test                         # Worker, with wrangler dev and test values
```

Run both before each commit. A change to a reader needs a test with a sample of the CLI output in `collector/tests/`. Remove account data from such samples.

## Before each commit: secret scan

Run this in the repo root on the host that has `.env`. It prints counts only. Each count must be 0.

```sh
set -a; . ./.env; set +a
host=${READ_URL#https://}; host=${host%%/*}
for v in "$READ_PATH" "$WRITE_TOKEN" "$host"; do
  { git log --all -p; grep -rIF --exclude=.env --exclude-dir=.git --exclude-dir=node_modules -- "$v" .; } | grep -cF -- "$v"
done
```

## Common tasks

| Task | Where |
| --- | --- |
| Add a new CLI | A new `collector/<tool>.py` with `read()` that returns rows, an entry in `READERS` in `collect.py`, tests, a name and logo in `widget/widget.js`, and a line in the README |
| Change the JSON format | `collect.py`, `isFeed()` in `worker/src/index.js`, the widget, the README table. Keep old readers working, or raise the version. |
| Change the read address | README, "Change the read address" |
| Change the widget | Edit `widget/widget.js` and `widget/widget.json` with placeholders. The real copy with the real address stays outside git. |
| Deploy the Worker | Push to `main` with a change in `worker/`, or `gh workflow run deploy-worker.yml` |

## Layout

```
AGENTS.md            this guide
README.md            what it is, JSON format, security model
docs/SETUP.md        setup from zero, with a check after each step
collector/           readers, collect.py, tests
worker/              Worker code, wrangler.jsonc, tests
systemd/             service and timer (expect /root/ai-quota-feed and root)
widget/              widget files with placeholders
.github/workflows/   Worker deploy
```
