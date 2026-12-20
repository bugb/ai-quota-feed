# ai-quota-feed

Publish the remaining quota of AI coding CLIs as one small JSON document. An iPhone Home Screen widget reads the document and shows the percent that remains and the time of the next reset.

Status: plan only. The issues list the work.

Supported tools (planned):

- `agy` (Antigravity CLI)
- `codex` (Codex CLI)

## How it works

```mermaid
flowchart LR
  A[Collector script on a Linux host] -->|reads quota| B[agy CLI]
  A -->|reads quota| C[codex CLI]
  A -->|PUT with write token, every 15 min| D[Cloudflare Worker + KV]
  E[iPhone widget] -->|GET, no key| D
```

1. A collector script runs on a Linux host where the CLIs are logged in. A timer starts it every 15 minutes.
2. The script reads the quota of each tool and builds the JSON document.
3. The script sends the document to a Cloudflare Worker. The Worker stores it in KV.
4. The widget gets the document from the Worker with a plain GET.

## JSON format (version 1)

```json
{
  "updated": 1797400000000,
  "meters": [
    {"tool": "agy", "group": "Gemini", "window": "5h", "left": 96, "resets": 1797410000000},
    {"tool": "agy", "group": "Gemini", "window": "week", "left": 98, "resets": 1797900000000},
    {"tool": "codex", "group": "", "window": "5h", "left": 80, "resets": 1797410000000},
    {"tool": "codex", "group": "", "window": "week", "left": 64, "resets": 1797900000000}
  ],
  "errors": {}
}
```

| Field | Meaning |
| --- | --- |
| `updated` | Time of the last collector run. Unix time in milliseconds. |
| `meters[].tool` | `agy` or `codex`. |
| `meters[].group` | Model group, for example `Gemini`. Empty string if the tool has no groups. |
| `meters[].window` | `5h` or `week`. |
| `meters[].left` | Percent that remains, 0 to 100. |
| `meters[].resets` | Time of the next reset. Unix time in milliseconds, or `null`. |
| `errors` | One short reason for each tool that failed, for example `{"codex": "not logged in"}`. When a tool fails, its last good rows stay in `meters`. |

The document holds only these fields. It holds no account name, no email address and no token.

## Rules for the read address

The widget cannot send a key. So the read address is the only protection:

- The Worker serves the document at a long random path.
- A GET with no header returns the document. Each other path returns 404.
- A write needs a token in the `Authorization` header.
- The random path and the write token stay out of git. Keep them in an env file on the host and in the Worker secrets. See `.env.example` (planned).

## Planned layout

```
collector/   script that reads the quota and sends the JSON
worker/      Cloudflare Worker and wrangler config
systemd/     service and timer units
widget/      copy of the iPhone widget files (optional)
```

## Security

Do not commit real addresses, tokens, account names or IP addresses. Use placeholders in examples.
