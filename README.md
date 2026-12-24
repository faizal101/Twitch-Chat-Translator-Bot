# Twitch Chat Translator Bot

## Powered by Twitch EventSub, Helix Chat API, and Microsoft Azure Translator

A Twitch chat bot running on **Node.js 26 LTS** that listens to chat via **Twitch EventSub over WebSockets** (`channel.chat.message`), translates messages with Azure Cognitive Services Translator, and replies via the **Twitch Helix Send Chat Message API**.

## Upgrading from v1.x (IRC) to v2.0 (EventSub)

Version 2.0 replaces legacy Twitch IRC (`tmi.js`) with Twitch EventSub WebSockets + Helix Chat:

1. **Required Twitch OAuth scopes changed** from `chat:read` / `chat:edit` to **`user:read:chat`** and **`user:write:chat`**.
2. **`TWITCH_CLIENT_ID` is now always required** (every EventSub and Helix API call requires a Twitch Client ID).
3. **One-time re-authorization:** On first startup with `TWITCH_OAUTH_FLOW=true`, the bot detects that your old v1 token lacks `user:read:chat` / `user:write:chat` and prompts you with a browser URL to re-authorize once while logged into your bot account (`BOT_USERNAME`). After that, `@twurple/auth` automatically refreshes and re-encrypts tokens in `bot_config.json` seamlessly.

## Installing

- Clone the repository and `cd` into the directory.
- Install dependencies with `yarn install` (requires Node.js 24+ locally; Docker & CI run Node.js 26 LTS).
- Copy `.env.sample` to `.env` and configure your variables:

> **BOT_USERNAME** — Twitch login name of the bot account.\
> **CHANNEL_NAME** — Channel(s) where the bot should run. Supports multiple channels (comma or space separated, e.g., `channel1 channel2` or `channel1,channel2`). Defaults to `BOT_USERNAME` if not set.\
> **TWITCH_CLIENT_ID** — Always required. Client ID from your [Twitch Developer Console](https://dev.twitch.tv/console) application.\
> **TWITCH_OAUTH_FLOW** — Recommended (`true`). Uses the built-in OAuth browser callback flow and automatically refreshes expired tokens via `@twurple/auth`.\
> **TWITCH_CLIENT_SECRET** — Required when `TWITCH_OAUTH_FLOW=true`.\
> **TWITCH_OAUTH_REDIRECT_URI** — Optional; callback URL registered on your Twitch application. Defaults to `http://localhost:3000/auth/callback` (or `https://localhost:3000/auth/callback` if TLS cert/key paths are configured).\
> **TWITCH_OAUTH_CERT_PATH** and **TWITCH_OAUTH_KEY_PATH** — Optional paths to HTTPS certificate and key files.\
> **TWITCH_OAUTH** — Static User Access Token fallback (only used when `TWITCH_OAUTH_FLOW` is not enabled). Must belong to `BOT_USERNAME` and carry `user:read:chat` and `user:write:chat` scopes. Note that static tokens cannot auto-refresh when they expire.\
> **ENCRYPTION_KEY** — Optional 64-character hex string used to encrypt stored OAuth tokens with AES-256-GCM inside `bot_config.json`. If omitted, a key is generated in `config/encryption-key.txt`.\
> **AZURE_SUB_KEY** — Azure Translator subscription key (Global region). See the [Azure Translator Quickstart](https://learn.microsoft.com/en-us/azure/ai-services/translator/quickstart-text-rest-api).\
> **PRIMARY_LANG** — Primary target language code (ISO 639-1 / Azure format, e.g. `en`, `ja`, `ko`, `zh-Hans`). See [Azure Language Support](https://learn.microsoft.com/en-us/azure/ai-services/translator/language-support).\
> **SECONDARY_LANG** — Optional second target language for bilingual chats (translates primary->secondary and secondary->primary).\
> **Per-Channel Languages** — Optional environment defaults `PRIMARY_LANG_{CHANNEL}` and `SECONDARY_LANG_{CHANNEL}` (uppercase channel name) before runtime `!setprimlang` / `!setseclang` overrides.

<details>
  <summary>About the Azure free tier</summary>
  The F0 (Free) tier allows up to 2 million characters translated per month without overage charges.
</details>

Example `.env`:

```.env
BOT_USERNAME=your_bot_account
CHANNEL_NAME=channel1,channel2
TWITCH_CLIENT_ID=your_twitch_client_id
TWITCH_OAUTH_FLOW=true
TWITCH_CLIENT_SECRET=your_twitch_client_secret
ENCRYPTION_KEY=your64characterhexencryptionkey
AZURE_SUB_KEY=your_azure_translator_key
PRIMARY_LANG=en
```

Build and start the bot:

```bash
yarn build
yarn start
```

Run unit tests:

```bash
yarn test
```

## Docker Container

Using `TWITCH_OAUTH_FLOW=true` (recommended for long-running containers):

```bash
docker run -d --name twitch-chat-translator-bot \
  -p 3000:3000 \
  -e BOT_USERNAME=your_bot \
  -e CHANNEL_NAME=your_channel \
  -e TWITCH_CLIENT_ID=your_client_id \
  -e TWITCH_CLIENT_SECRET=your_client_secret \
  -e TWITCH_OAUTH_FLOW=true \
  -e PRIMARY_LANG=en \
  -e AZURE_SUB_KEY=your_azure_key \
  -v /local/path:/data \
  scsa20/twitch-chat-translator-bot:latest
```

## OAuth Setup

### Option 1: Local Callback

1. Log into the [Twitch Developer Console](https://dev.twitch.tv/console).
2. Click **Register Your Application**.
3. Add `http://localhost:3000/auth/callback` to **OAuth Redirect URLs**.
4. Set **Category** to **Chat Bot** and copy your **Client ID** and **Client Secret**.
5. Start the bot and open the printed authorization URL while logged into your **bot Twitch account** (`BOT_USERNAME`).

### Option 2: Self-Signed HTTPS Certificates (Local)

```bash
openssl req -nodes -new -x509 -keyout cert.key -out cert.pem -days 365 -subj "/CN=localhost"
```

In `.env`:
```env
TWITCH_OAUTH_CERT_PATH=./cert.pem
TWITCH_OAUTH_KEY_PATH=./cert.key
TWITCH_OAUTH_REDIRECT_URI=https://localhost:3000/auth/callback
```

### Option 3: Behind a Reverse Proxy (Cloudflare, nginx, etc.)

1. Forward port `3000` from your reverse proxy with `X-Forwarded-Proto` and `X-Forwarded-Host` headers.
2. Set `TWITCH_OAUTH_REDIRECT_URI=https://yourdomain.com/auth/callback` in `.env` and register the same URL in the Twitch Developer Console.

## Token Persistence & Auto-Refresh

When `TWITCH_OAUTH_FLOW=true` is enabled:

1. **Encrypted persistence:** Tokens (`accessToken`, `refreshToken`, `scope`, `expiresIn`, `obtainmentTimestamp`) are encrypted with AES-256-GCM and stored directly in `bot_config.json`.
2. **Automatic refresh:** `@twurple/auth`'s `RefreshingAuthProvider` refreshes tokens on demand for both EventSub WebSocket subscriptions and Helix chat requests, saving each new token immediately via `onRefresh`.
3. **Self-healing EventSub watchdog:** If the EventSub WebSocket stays disconnected longer than `EVENTSUB_WATCHDOG_TIMEOUT_MS` (default 3 minutes), the process exits nonzero so Docker (`restart: unless-stopped`) cleanly restarts it.

## Multi-Channel & Chat Commands

Set `CHANNEL_NAME` to one or more channels (comma or space separated). EventSub WebSocket `channel.chat.message` subscriptions cost `0` with a User Access Token (`user:read:chat`), so no broadcaster OAuth approval is required from the channels you join.

Broadcaster & moderator commands:

```text
!setprimlang <lang>       # Set primary language for this channel (aliases: !setprim, !setprimary)
!setseclang <lang|off>    # Set secondary language or 'off' to disable (aliases: !setsec, !setsecondary)
!getlangs                 # Show current language settings for this channel (aliases: !getlang, !langs, !languages)
!translate <on|off>       # Enable or disable translations for this channel (aliases: !translations)
!ignore add <username>    # Prevent translating messages from a user in this channel
!ignore remove <username> # Remove a user from this channel's ignore list
!ignore list              # List ignored users for this channel
```
