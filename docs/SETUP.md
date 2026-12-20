# Set up from zero

This guide sets up your own copy: a Cloudflare Worker, a collector on a Linux host, and the iPhone widget. Do the steps in order. Each step ends with a check.

Time: about 30 minutes.

## What you need

| Item | Why |
| --- | --- |
| A GitHub account and the `gh` CLI, logged in | You fork the repo and save secrets for GitHub Actions. |
| A Cloudflare account (the free plan is enough) | The Worker and its KV store run there. |
| A Linux host with systemd and Python 3.10 or later | The collector runs there every 15 minutes. |
| One or more of `agy`, `codex`, `claude`, logged in on that host | The collector reads their quota. A tool that is not installed shows as an error in the feed. The others still work. |
| `openssl` and `curl` on the host | You make random values and test the Worker. |
| An iPhone or iPad with iOS 26.4 or later and the Claude app | Only for the widget. |

Rules for all steps:

- Never print a secret, never put one in a command line, and never commit one. Send values to `gh secret set` through a pipe.
- The examples use placeholders such as `<you>` and `<subdomain>`. Put in your own values only on your host.

## 1. Fork and clone

```sh
gh repo fork bugb/ai-quota-feed --clone
cd ai-quota-feed
```

Check: `git log --oneline -1` shows a commit.

## 2. Make a Cloudflare API token

1. In the Cloudflare dashboard, open **Workers & Pages** one time. If Cloudflare asks for a `workers.dev` subdomain, pick one. Your Worker address uses it.
2. Open **My Profile > API Tokens > Create Token > Create Custom Token**.
3. Add these permissions:
   - Account, **Workers Scripts**, Edit
   - Account, **Workers KV Storage**, Edit
4. Under **Account Resources**, select only your account.
5. Make the token and copy it. Cloudflare shows it one time.
6. Copy your **Account ID** from the right side of the Workers & Pages overview page.

Check: the token page shows the token as active.

## 3. Save the GitHub Actions secrets

Run these in the repo folder. Each command reads the value from your keyboard or from a pipe and prints nothing.

```sh
gh secret set CLOUDFLARE_API_TOKEN      # paste the token at the prompt (it does not show)
gh secret set CLOUDFLARE_ACCOUNT_ID     # paste the account ID at the prompt

# Make the read path and the write token, and keep a copy in .env (mode 600).
umask 077
read_path=$(openssl rand -hex 32)
write_token=$(openssl rand -hex 32)
printf %s "$read_path"   | gh secret set READ_PATH
printf %s "$write_token" | gh secret set WRITE_TOKEN
cat > .env <<EOF
READ_URL=https://ai-quota-feed.<subdomain>.workers.dev/$read_path
WRITE_TOKEN=$write_token
READ_PATH=$read_path
EOF
unset read_path write_token
```

Check: `gh secret list` shows four names. `ls -l .env` shows `-rw-------`. `git status` does not show `.env` (`.gitignore` has it).

## 4. Deploy the Worker

GitHub turns off Actions in a new fork. Turn them on first: open the **Actions** tab of your fork and click the button that enables workflows.

```sh
gh workflow run deploy-worker.yml
gh run watch
```

The first deploy makes the KV namespace and sets `READ_PATH` and `WRITE_TOKEN` as Worker secrets. Later, each push to `main` that changes `worker/` deploys again.

Check: the run ends with a green mark.

## 5. Find the Worker address

The workflow log hides the `workers.dev` name, because it can show who owns the account. Find it in one of two ways:

- Dashboard: **Workers & Pages > ai-quota-feed > Settings > Domains & Routes**. The address is `https://ai-quota-feed.<subdomain>.workers.dev`.
- API: `curl -s -H "Authorization: Bearer <token>" https://api.cloudflare.com/client/v4/accounts/<account-id>/workers/subdomain` gives `{"result":{"subdomain":"..."}}`. Do not save this command in your shell history if it holds the token.

Put the subdomain in the `READ_URL` line of `.env` (in place of `<subdomain>`).

Check: run the three tests below. They print status codes only.

```sh
set -a; . ./.env; set +a
base=${READ_URL%/*}
curl -s -o /dev/null -w 'wrong path: %{http_code} (want 404)\n' "$base/nothing"
curl -s -o /dev/null -w 'PUT, no token: %{http_code} (want 401)\n' -X PUT --data '{}' "$READ_URL"
curl -s -o /dev/null -w 'read: %{http_code} (404 until the first collector run, then 200)\n' "$READ_URL"
```

## 6. Log in the CLIs on the host

Log in each tool as the user that runs the collector (the units use `root`):

| Tool | Log in | The collector runs |
| --- | --- | --- |
| `agy` | start `agy` and log in (see `agy --help`) | `agy usage --json` |
| `codex` | `codex login` | `codex app-server`, call `account/rateLimits/read` |
| `claude` | `claude` and then `/login` | `claude -p /usage --output-format json` |

None of these calls uses tokens of your plan. If a CLI is not on `PATH`, set `AGY_BIN`, `CODEX_BIN` or `CLAUDE_BIN` in `.env` to its full path.

Check: each of these commands shows your quota: `agy usage --json`, `claude -p /usage`.

## 7. Run the collector one time

```sh
python3 collector/collect.py
```

Check: it prints `sent N meters, 0 errors`, and the read test of step 5 now gives 200. A line such as `codex: CLI not found` means that one tool failed. The other tools still go into the feed.

## 8. Start the timer

The unit files expect the repo at `/root/ai-quota-feed` and run as `root`. For another folder or user, change `EnvironmentFile`, `ExecStart`, `HOME` and `PATH` in `systemd/ai-quota-feed.service` before you install it, and add `User=<you>`.

```sh
install -m 644 systemd/ai-quota-feed.service systemd/ai-quota-feed.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now ai-quota-feed.timer
```

Check: `systemctl list-timers ai-quota-feed.timer` shows the next run. After a run, `journalctl -u ai-quota-feed.service -n 5` shows `sent N meters`.

## 9. Make the widget

1. Copy `widget/widget.js` and `widget/widget.json` to a private folder outside git.
2. In the copy of `widget.js`, set `URL_FEED` to your `READ_URL`.
3. In the copy of `widget.json`, put your Worker host name (`ai-quota-feed.<subdomain>.workers.dev`) in `hosts` in place of the example host. Keep `t2.gstatic.com` (the logos).
4. To put another tool first, change `FIRST` in `widget.js` to `agy` or `codex`.
5. In the Claude app (or in Claude Code with the artifact tools), ask Claude to make an iPhone widget from these two files.
6. On the iPhone: hold the Home Screen, tap **Edit > Add Widget > Claude**, and pick the widget.

Keep the widget artifact private, and do not share or pin it: its code holds your read address.

Check: the widget shows your percents. The numbers change after the next collector run (at most 15 minutes).

## Change the read address

Do this when the address leaks. See "Change the read address" in the README. Then repeat step 9, item 2.

## Troubleshooting

| You see | Cause and fix |
| --- | --- |
| `READ_URL and WRITE_TOKEN are necessary` | `.env` is missing or has no values. Do step 3 again. |
| `PUT failed: HTTP 401` | The `WRITE_TOKEN` in `.env` is not the Worker secret. Set both again (step 3), then deploy (step 4). |
| `PUT failed: HTTP 404` | Wrong `READ_URL` host or path, or the Worker has no secrets yet. Do steps 4 and 5 again. |
| `PUT failed: HTTP 429` | More than 30 requests in a minute from one IP address. Wait one minute. |
| `agy: ... ` or `claude: no quota rows (is claude logged in?)` | That CLI is not logged in for the user of the unit. Do step 6 as that user. |
| `CLI not found` | The CLI is not on the unit's `PATH`. Set `AGY_BIN`, `CODEX_BIN` or `CLAUDE_BIN` in `.env`. |
| The widget shows old numbers | The timer does not run, or a run failed. Look at `journalctl -u ai-quota-feed.service`. A new PUT can take 60 seconds to reach each Cloudflare location. |
| The deploy fails with an auth error | The Cloudflare token has the wrong permissions or account. Do step 2 again. |
