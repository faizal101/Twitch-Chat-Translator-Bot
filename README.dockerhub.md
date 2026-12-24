# Twitch Chat Translator Bot

A lightweight Twitch chat bot running on **Node.js 26 LTS** that listens to chat via **Twitch EventSub WebSockets**, translates messages with Azure Translator, and sends translations via the **Twitch Helix Chat API**.

## Quick start (v2.0+)

Version 2.0 uses Twitch EventSub (`channel.chat.message`) and Helix (`POST /helix/chat/messages`), requiring OAuth scopes **`user:read:chat`** and **`user:write:chat`**.

### Required environment variables

- `BOT_USERNAME` — Twitch username of the bot account.
- `CHANNEL_NAME` — Twitch channel(s) to join (space or comma separated).
- `TWITCH_CLIENT_ID` — Twitch application Client ID from the [Twitch Developer Console](https://dev.twitch.tv/console).
- `AZURE_SUB_KEY` — Azure Translator resource key.
- `PRIMARY_LANG` — Target language code (for example `en`, `ja`, `ko`, or `zh-Hans`).

### Authentication variables (choose OAuth flow or static token)

- `TWITCH_OAUTH_FLOW=true` *(recommended)* — Enables the built-in OAuth browser flow and automatic background token refresh.
- `TWITCH_CLIENT_SECRET` — Required when `TWITCH_OAUTH_FLOW=true`.
- `TWITCH_OAUTH_REDIRECT_URI` — Optional OAuth callback URL (defaults to `http://localhost:3000/auth/callback`).
- `TWITCH_OAUTH_CERT_PATH` and `TWITCH_OAUTH_KEY_PATH` — Optional HTTPS cert/key paths for callback server.
- `TWITCH_OAUTH` — Static User Access Token fallback (`user:read:chat` + `user:write:chat` scopes) if not using `TWITCH_OAUTH_FLOW=true`. Static tokens do not auto-refresh.

### Optional variables

- `ENCRYPTION_KEY` — 64-character hex key for AES-256-GCM token encryption in `bot_config.json`.
- `SECONDARY_LANG` — Optional second target language for bilingual chat setups.
- `IGNORE_USERS` — Optional comma-separated list of usernames to ignore across all channels.

## Run with Docker (Recommended OAuth Flow)

```bash
docker run -d --name twitch-chat-translator-bot \
  --restart unless-stopped \
  -p 3000:3000 \
  -e BOT_USERNAME=your_bot_username \
  -e CHANNEL_NAME=your_channel \
  -e TWITCH_OAUTH_FLOW=true \
  -e TWITCH_CLIENT_ID=your_client_id \
  -e TWITCH_CLIENT_SECRET=your_client_secret \
  -e AZURE_SUB_KEY=your_azure_key \
  -e PRIMARY_LANG=en \
  -v "$(pwd)/data:/data" \
  scsa20/twitch-chat-translator-bot:latest
```

On first startup (or when upgrading from v1.x IRC tokens), check `docker logs twitch-chat-translator-bot` and open the printed Twitch authorization URL while logged into your bot account. Tokens are encrypted in `/data/bot_config.json` and refreshed automatically.

## Persistent data

Mount `/data` so channel settings, ignore lists, and encrypted OAuth tokens persist across container restarts:

```bash
-v "$(pwd)/data:/data"
```

## Chat commands (broadcaster & moderators only)

```text
!ignore add <username>    # Add a user to the current channel's ignore list
!ignore remove <username> # Remove a user from the current channel's ignore list
!ignore list              # List ignored users for the current channel
!setprimlang <lang>       # Set primary language for this channel (aliases: !setprim, !setprimary)
!setseclang <lang|off>    # Set secondary language or 'off' to disable (aliases: !setsec, !setsecondary)
!getlangs                 # Show current language settings for this channel (aliases: !getlang, !langs, !languages)
!translate <on|off>       # Enable or disable translations for this channel (aliases: !translations)
```
