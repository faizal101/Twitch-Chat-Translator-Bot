# Twitch Chat Translator Bot

A Twitch chat bot that reads chat, detects each message's language, and posts a translation when it isn't in the language you want. Powered by **Twitch EventSub** and **Microsoft Azure Translator**, running on **Node.js 26 LTS**.

```text
viewer123:  こんにちは、今日の配信楽しみにしてました！
bot:        [ja->en]: Hello, I've been looking forward to today's stream!
```

- Translate into one language, or between two for bilingual chats
- Works in several channels at once, with per-channel languages and ignore lists
- Skips emotes (Twitch, 7TV, BTTV, FFZ), links, and very short messages
- Broadcasters and moderators control it with chat commands
- Keeps its Twitch login fresh automatically

Full documentation, troubleshooting, and the project TODO list are on [GitHub](https://github.com/faizal101/Twitch-Chat-Translator-Bot).

## What you need

1. **A Twitch account for the bot**, for example `yourname_tl`.
2. **A Twitch application** from the [Twitch Developer Console](https://dev.twitch.tv/console):
   *Register Your Application*, set **Category** to *Chat Bot* and **Client Type** to *Confidential*, add `http://localhost:3000/auth/callback` as an OAuth Redirect URL, then copy the **Client ID** and **Client Secret**.
3. **An Azure Translator key** (the free tier covers 2 million characters a month). Create a [Translator resource](https://learn.microsoft.com/en-us/azure/ai-services/translator/quickstart-text-rest-api) and set the region to **Global**.

## Quick start

### With Docker Compose (recommended)

Create a `.env` file:

```env
BOT_USERNAME=your_bot_account
CHANNEL_NAME=channel1,channel2
TWITCH_CLIENT_ID=your_twitch_client_id
TWITCH_CLIENT_SECRET=your_twitch_client_secret
TWITCH_OAUTH_FLOW=true
AZURE_SUB_KEY=your_azure_translator_key
PRIMARY_LANG=en
```

Create a `docker-compose.yml` next to it:

```yaml
services:
  twitch-translator-bot:
    image: scsa20/twitch-chat-translator-bot:latest
    container_name: twitch-translator-bot
    restart: unless-stopped
    env_file: .env
    volumes:
      - ./data:/data
    ports:
      - 127.0.0.1:3000:3000 # only used for the one-time Twitch login
```

Start it and watch the logs:

```bash
docker compose up -d
docker compose logs -f
```

### With `docker run`

```bash
docker run -d --name twitch-chat-translator-bot \
  --restart unless-stopped \
  -p 127.0.0.1:3000:3000 \
  -e BOT_USERNAME=your_bot_account \
  -e CHANNEL_NAME=channel1,channel2 \
  -e TWITCH_CLIENT_ID=your_twitch_client_id \
  -e TWITCH_CLIENT_SECRET=your_twitch_client_secret \
  -e TWITCH_OAUTH_FLOW=true \
  -e AZURE_SUB_KEY=your_azure_translator_key \
  -e PRIMARY_LANG=en \
  -v "$(pwd)/data:/data" \
  scsa20/twitch-chat-translator-bot:latest
```

### Log in once

The first time, the logs show a long `https://id.twitch.tv/...` link. Open it in a browser **where the bot's Twitch account is logged in** (a private window helps) and click **Authorize**. The bot asks only for `user:read:chat` and `user:write:chat`, and the channels it joins don't need to approve anything.

Then look for these lines in the logs:

```text
* Connected to Twitch EventSub WebSocket
Bot connected as 'your_bot_account' to 2 channel(s): #channel1, #channel2
```

The login is saved encrypted and refreshed automatically, so you won't be asked again.

> **Bot on a remote server?** The login page runs on port 3000 of the machine running the bot. From your own computer, open a tunnel first: `ssh -L 3000:localhost:3000 user@your-server`. Or put the bot behind a reverse proxy and set `TWITCH_OAUTH_REDIRECT_URI` to your public address (and add the same address to your Twitch application). The examples bind port 3000 to `127.0.0.1` so it isn't exposed to your network; if the proxy runs on another machine, publish it as `3000:3000` instead.

> **Keep the `/data` volume.** It holds your encrypted login, per-channel languages, and ignore lists.

## Settings

### Required

| Variable | Description |
| --- | --- |
| `BOT_USERNAME` | Twitch login name of the bot account. |
| `CHANNEL_NAME` | Channel(s) to join, separated by spaces or commas. |
| `TWITCH_CLIENT_ID` | Client ID of your Twitch application (always required). |
| `AZURE_SUB_KEY` | Azure Translator key. |
| `PRIMARY_LANG` | Language to translate into (`en`, `ja`, `ko`, `zh-Hans`, ...). |

### Twitch login

| Variable | Description |
| --- | --- |
| `TWITCH_OAUTH_FLOW=true` | **Recommended.** One-time browser login, then automatic token refresh. |
| `TWITCH_CLIENT_SECRET` | Client Secret of your Twitch application (needed with the flow above). |
| `TWITCH_OAUTH` | A ready-made user token with `user:read:chat` and `user:write:chat`. It **can't refresh itself** and expires after a few hours, so use it only for quick tests. |

### Optional

| Variable | Description |
| --- | --- |
| `SECONDARY_LANG` | Second language for bilingual chats. |
| `PRIMARY_LANG_<CHANNEL>`, `SECONDARY_LANG_<CHANNEL>` | Per-channel languages, using the channel name in capitals. |
| `IGNORE_USERS` | Comma-separated usernames to never translate. |
| `ENCRYPTION_KEY` | 64 hex characters (`openssl rand -hex 32`) to encrypt the saved login. |
| `TWITCH_OAUTH_REDIRECT_URI` | Login callback address (default `http://localhost:3000/auth/callback`). |
| `TWITCH_OAUTH_CERT_PATH`, `TWITCH_OAUTH_KEY_PATH` | HTTPS certificate and key for the login page. |
| `EVENTSUB_WATCHDOG_TIMEOUT_MS` | How long to wait for a lost Twitch connection before exiting so Docker can restart the bot (default `180000`). |

## Chat commands

Only **broadcasters and moderators** can use these.

| Command | What it does |
| --- | --- |
| `!setprimlang <lang>` | Set the language messages are translated into. |
| `!setseclang <lang>` / `!setseclang off` | Set or turn off the second language. |
| `!getlangs` | Show this channel's languages. |
| `!translate on` / `!translate off` | Turn translations on or off for this channel. |
| `!ignore add <user>` / `!ignore remove <user>` / `!ignore list` | Manage this channel's ignore list. |

## Troubleshooting

- **Nothing is translated:** check `docker compose logs` for Azure errors (`AZURE_SUB_KEY`, region **Global**). Messages of 7 characters or fewer, messages already in your language, and the broadcaster's own messages are skipped on purpose.
- **"OAuth token belongs to ... which does not match BOT_USERNAME":** you logged in as the wrong account. Redo the login in a private window with only the bot account signed in.
- **The login link shows up again after upgrading from v1.x:** expected once, because the permissions changed. Authorize and you're done.
- **Stopped working after a few hours:** you're probably using a static `TWITCH_OAUTH` token. Switch to `TWITCH_OAUTH_FLOW=true`.
- **Redirect URI mismatch:** `TWITCH_OAUTH_REDIRECT_URI` must exactly match one of the redirect URLs in your Twitch application.

## Upgrading from v1.x

Version 2.0 replaces Twitch IRC with EventSub and the Chat API. Set `TWITCH_CLIENT_ID`, switch to `TWITCH_OAUTH_FLOW=true` (tokens from `twitchapps.com/tmi` no longer work), authorize once when the bot prints the login link, and keep your `/data` volume so your settings carry over.

## Links

- Source, full docs, TODO list, and contributing: [github.com/faizal101/Twitch-Chat-Translator-Bot](https://github.com/faizal101/Twitch-Chat-Translator-Bot)