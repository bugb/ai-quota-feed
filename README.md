# ai-quota-feed

Publish the remaining quota of AI coding CLIs as one small JSON document. An iPhone Home Screen widget reads the document and shows the percent that remains and the time of the next reset.

Status: the Worker, the collector and the widget work.

- **Set up your own copy:** [docs/SETUP.md](docs/SETUP.md), from zero, with a check after each step.
- **AI agents and contributors:** read [AGENTS.md](AGENTS.md) first (rules, tests, layout).

Supported tools:

- `agy` (Antigravity CLI)
- `codex` (Codex CLI)
- `claude` (Claude Code)

## What it looks like

<img src="docs/widget.png" width="720" alt="Two iPhone Home Screens with the widget at the top: light mode with the medium and small sizes, dark mode with the large size">

Left: light mode with the medium and small sizes. Right: dark mode with the large size. The leading tool (Claude Code) has the large number. Each limit shows the percent that remains and its reset time. The picture is a mockup drawn on a computer with example numbers: the phone, the wallpaper and the app icons are placeholders, and a real iPhone can look a little different. The widget also has sizes for the Lock Screen.

## How it works

```mermaid
flowchart LR
  A[Collector script on a Linux host] -->|reads quota| B[agy CLI]
  A -->|reads quota| C[codex CLI]
  A -->|reads quota| G[claude CLI]
  A -->|PUT with write token, every 15 min| D[Cloudflare Worker + KV]
  E[iPhone widget] -->|GET at the random path| D
  F[GitHub Actions] -->|wrangler deploy on push to main| D
```

1. A collector script runs on a Linux host where the CLIs are logged in. A timer starts it every 15 minutes.
2. The script reads the quota of each tool and builds the JSON document.
3. The script sends the document to a Cloudflare Worker. The Worker stores it in KV.
4. The widget gets the document from the Worker with a plain GET.
5. GitHub Actions deploys the Worker on each push to `main` that changes `worker/`. The host needs no Cloudflare login.

## How the collector reads the quota

- `agy`: `agy usage --json` (`collector/agy.py`). The call uses no tokens. The script sets `SSH_CONNECTION`, so that `agy` reads its saved token file when no terminal is present.
- `codex`: the `account/rateLimits/read` call of `codex app-server` (`collector/codex.py`). The call uses no tokens.
- `claude`: `claude -p /usage` (`collector/claude.py`). The call uses no tokens. If the output has no 5-hour line, the feed has no 5-hour row for `claude`.

## JSON format (version 1)

```json
{
  "updated": 1797400000000,
  "meters": [
    {"tool": "agy", "group": "Gemini", "window": "5h", "left": 96, "resets": 1797410000000},
    {"tool": "agy", "group": "Gemini", "window": "week", "left": 98, "resets": 1797900000000},
    {"tool": "codex", "group": "", "window": "5h", "left": 80, "resets": 1797410000000},
    {"tool": "codex", "group": "", "window": "week", "left": 64, "resets": 1797900000000},
    {"tool": "claude", "group": "", "window": "5h", "left": 88, "resets": 1797410000000},
    {"tool": "claude", "group": "", "window": "week", "left": 57, "resets": 1797900000000}
  ],
  "errors": {}
}
```

| Field | Meaning |
| --- | --- |
| `updated` | Time of the last collector run. Unix time in milliseconds. |
| `meters[].tool` | `agy`, `codex` or `claude`. |
| `meters[].group` | Model group, for example `Gemini` for `agy` or `Fable` for a model limit of `claude`. Empty string for the main limit of a tool. |
| `meters[].window` | `5h` or `week`. |
| `meters[].left` | Percent that remains, 0 to 100. |
| `meters[].resets` | Time of the next reset. Unix time in milliseconds, or `null`. |
| `errors` | One short reason for each tool that failed, for example `{"codex": "not logged in"}`. When a tool fails, its last good rows stay in `meters`. |

The document holds only these fields. It holds no account name, no email address and no token.

## Security model

The widget cannot log in and cannot hold a token. So the read address cannot be fully private. The random path is the password of the read side.

| Side | Protection |
| --- | --- |
| Write (`PUT`) | A token in the `Authorization` header. Only the collector has it. |
| Read (`GET`) | A random path of 32 characters or more. Each other path returns 404. |
| Transit | https only. The path is encrypted in transit. |
| Guessing | A rate limit on the Worker. |
| Search engines | `X-Robots-Tag: noindex` on each response. |
| Leak of the address | Set a new `READ_PATH` secret, start the deploy workflow again, and update the address in the widget and on the host. |

A person who has the full read address can read the percent values and the reset times. That person cannot write, and the document does not say whose quota it is.

Cloudflare Access and an IP allowlist do not work here: a widget cannot open a login page, and the IP address of a phone changes.

## Secrets

No secret is in git. The values are in three places:

| Name | GitHub Actions secret | Worker secret | Env file on the host |
| --- | --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | yes | no | no |
| `CLOUDFLARE_ACCOUNT_ID` | yes | no | no |
| `READ_PATH` | yes | yes (set by the workflow) | yes |
| `WRITE_TOKEN` | yes | yes (set by the workflow) | yes |

- `CLOUDFLARE_API_TOKEN`: make it in the Cloudflare dashboard. Scope: edit Workers scripts and Workers KV, for one account only.
- `READ_PATH` and `WRITE_TOKEN`: make them on the host with `openssl rand -hex 32`.
- Save each value with `gh secret set NAME` and send the value through a pipe. Do not print a value and do not put it in a command line.
- The env file on the host has mode `600`. See `.env.example` for the names.

## Deploy (CI/CD)

- The workflow in `.github/workflows/` starts only on `push` to `main` (paths: `worker/**`) and on `workflow_dispatch`.
- It never starts on `pull_request_target`. A pull request from a fork gets no secrets.
- It runs `wrangler deploy` and sets `READ_PATH` and `WRITE_TOKEN` as Worker secrets.

### Change the read address

Do this on the host, in the repo. The steps print no value.

```sh
new=$(openssl rand -hex 32)
sed -i -f - .env <<<"s/^READ_PATH=.*/READ_PATH=$new/; s#^\(READ_URL=https://[^/]*/\).*#\1$new#"
printf %s "$new" | gh secret set READ_PATH
unset new
gh workflow run deploy-worker.yml
```

Then put the new address in the widget. The address is the `READ_URL` line in `.env`.

## Install the collector

The host needs Python 3, and `agy`, `codex` and `claude` must be logged in as `root`. The unit files expect the repo at `/root/ai-quota-feed`. For another folder or user, see step 8 of [docs/SETUP.md](docs/SETUP.md).

1. Make `.env` in the repo root with mode 600. `.env.example` shows the names.
2. Run one time by hand: `python3 collector/collect.py`
3. Start the timer:

```sh
install -m 644 systemd/ai-quota-feed.service systemd/ai-quota-feed.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now ai-quota-feed.timer
systemctl list-timers ai-quota-feed.timer
journalctl -u ai-quota-feed.service -n 20
```

Tests: `python3 -m unittest discover -s collector/tests`

## iPhone widget

`widget/` holds the files of a widget for the Claude app (iOS 26.4 or later). To use it, set your read address in `URL_FEED` in `widget.js` and your host name in `hosts` in `widget.json`, then ask Claude to make the widget from these two files. To put another tool first, change `FIRST` in `widget.js`. Keep the artifact private: the file holds the read address.

Logo credits: the widget loads the Claude logo (Anthropic), the Antigravity logo (Google) and the Codex logo (OpenAI). Each logo and name belongs to its owner. This project has no link to these companies.

## Layout

```
AGENTS.md    guide for AI agents and contributors (CLAUDE.md links to it)
docs/SETUP.md  setup from zero
collector/   script that reads the quota and sends the JSON
worker/      Cloudflare Worker and wrangler config
.github/workflows/   deploy workflow for the Worker
systemd/     service and timer units
widget/      copy of the iPhone widget files
docs/        setup guide and the picture for this README
```

## License

MIT. See [LICENSE](LICENSE).

## Security

Do not commit real addresses, tokens, account names or IP addresses. Use placeholders in examples.

## Worker development

```sh
cd worker
npm ci
npm test         # starts `wrangler dev` with test values
npm run dev      # reads local values from worker/.dev.vars (names in worker/.env.example)
```

The rate limit is 30 requests per minute for each IP address. A request over the limit gets 429. A new PUT can take 60 seconds to show in each Cloudflare location.
