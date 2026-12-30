# Twitch Chat Translator Bot

### Powered by Twitch EventSub and Microsoft Azure Translator

A Twitch chat bot that reads chat in your channel(s), detects the language of each message, and posts a translation when it isn't in the language you want. It's handy for streams with an international or bilingual audience.

**What it looks like in chat:**

```text
viewer123:  こんにちは、今日の配信楽しみにしてました！
bot:        [ja->en]: Hello, I've been looking forward to today's stream!
```

**Highlights**

- Translate to a primary language, and optionally a second one for bilingual chats.
- Works in several channels at once, with separate languages and ignore lists per channel.
- Skips emotes (Twitch, 7TV, BTTV, FFZ), links, and very short messages so you don't get nonsense translations.
- Broadcasters and moderators can change settings from chat with simple commands.
- Keeps itself logged in: Twitch tokens are refreshed automatically and stored encrypted.
- Runs on Twitch's current chat system (EventSub and the Chat API), not the old IRC.

---

## Contents

1. [What you need](#what-you-need)
2. [Quick start with Docker](#quick-start-with-docker)
3. [Quick start without Docker](#quick-start-without-docker)
4. [Settings reference](#settings-reference)
5. [Connecting the bot to Twitch (one-time login)](#connecting-the-bot-to-twitch-one-time-login)
6. [Chat commands](#chat-commands)
7. [Languages](#languages)
8. [Good to know](#good-to-know)
9. [Troubleshooting](#troubleshooting)
10. [Upgrading from v1.x](#upgrading-from-v1x)
11. [TODO list](#todo-list)
12. [Contributing](#contributing)

---

## What you need

| You need | Where to get it |
| --- | --- |
| A Twitch account for the bot | Create a normal Twitch account (for example `yourname_tl`). The bot posts as this account. |
| A Twitch application | [Twitch Developer Console](https://dev.twitch.tv/console) gives you a **Client ID** and **Client Secret** (see [below](#connecting-the-bot-to-twitch-one-time-login)). |
| An Azure Translator key | [Create a Translator resource](https://learn.microsoft.com/en-us/azure/ai-services/translator/quickstart-text-rest-api) in Azure and set the region to **Global**. |
| Docker, **or** Node.js 24+ and Yarn | Docker is the easiest way to keep the bot running. |

<details>
<summary>Is Azure free?</summary>

The free tier translates up to **2 million characters per month** at no cost, which is plenty for most chats, and Azure won't charge you if you stay on the free tier. A 30-page document is about 17,000 characters, so 2 million characters is a lot of chat. If your chat is very busy and you hit the limit, translations pause until the next month (or you can move to a paid tier).

</details>

Machine translation isn't perfect, and it probably won't be for a long time. It can still make a stream feel much more welcoming to people who don't share the streamer's language.

---

## Quick start with Docker

1. **Make a folder** for the bot and create a file called `.env` in it:

   ```env
   BOT_USERNAME=your_bot_account
   CHANNEL_NAME=channel1,channel2
   TWITCH_CLIENT_ID=your_twitch_client_id
   TWITCH_CLIENT_SECRET=your_twitch_client_secret
   TWITCH_OAUTH_FLOW=true
   AZURE_SUB_KEY=your_azure_translator_key
   PRIMARY_LANG=en
   ```

   Tip: add `ENCRYPTION_KEY=` followed by the output of `openssl rand -hex 32` to keep your saved Twitch login encrypted with your own key.

2. **Start the bot** with this `docker-compose.yml` next to your `.env`:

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

   ```bash
   docker compose up -d
   docker compose logs -f
   ```

   Prefer a single command? See [`README.dockerhub.md`](README.dockerhub.md) for a `docker run` example.

3. **Log in once.** The first time, the logs show a long `https://id.twitch.tv/...` link. Open it **while logged into the bot's Twitch account** and click *Authorize*. Details are in [Connecting the bot to Twitch](#connecting-the-bot-to-twitch-one-time-login).

4. **Check the logs.** You should see lines like:

   ```text
   * Connected to Twitch EventSub WebSocket
   Subscribed to EventSub topic: ...
   Bot connected as 'your_bot_account' to 2 channel(s): #channel1, #channel2
   ```

   Now post a message in another language in one of the channels and the translation should appear.

> **Keep the `./data` folder.** It holds your encrypted login, per-channel languages, and ignore lists. If you delete it, you'll need to log in again and your settings reset.

---

## Quick start without Docker

You need **Node.js 24 or newer** and **Yarn 1** (`npm install -g yarn@1.22.22` if you don't have it).

```bash
git clone https://github.com/faizal101/Twitch-Chat-Translator-Bot.git
cd Twitch-Chat-Translator-Bot
yarn install
cp .env.sample .env     # then open .env and fill in your values
yarn build
yarn start
```

Settings and the saved login are stored in a `config/` folder next to where you run the bot.

---

## Settings reference

Put these in your `.env` file (or pass them as environment variables to Docker).

### Required

| Setting | What it does |
| --- | --- |
| `BOT_USERNAME` | The Twitch login name of the bot account. |
| `CHANNEL_NAME` | Channel(s) the bot should work in. Use spaces or commas for several: `channel1 channel2` or `channel1,channel2`. Defaults to `BOT_USERNAME` if empty. |
| `TWITCH_CLIENT_ID` | Client ID of your Twitch application. **Always required.** |
| `AZURE_SUB_KEY` | Your Azure Translator key. |
| `PRIMARY_LANG` | The language to translate **into**, such as `en`, `ja`, `ko`, or `zh-Hans`. |

### Twitch login (pick one)

| Setting | What it does |
| --- | --- |
| `TWITCH_OAUTH_FLOW=true` | **Recommended.** The bot walks you through logging in once, then keeps the login fresh by itself. Needs `TWITCH_CLIENT_SECRET`. |
| `TWITCH_CLIENT_SECRET` | Client Secret of your Twitch application (needed with `TWITCH_OAUTH_FLOW=true`). |
| `TWITCH_OAUTH` | A ready-made user access token for the bot account, with the `user:read:chat` and `user:write:chat` permissions. **It can't refresh itself**, so the bot will stop working when the token expires (about every 4 hours). Only use this for quick tests. |

### Optional

| Setting | What it does |
| --- | --- |
| `SECONDARY_LANG` | A second language for bilingual chats. See [Languages](#languages). |
| `PRIMARY_LANG_<CHANNEL>`, `SECONDARY_LANG_<CHANNEL>` | Per-channel defaults, using the channel name in capitals, for example `PRIMARY_LANG_MYCHANNEL=ja`. |
| `IGNORE_USERS` | Comma-separated usernames to never translate, in every channel. |
| `ENCRYPTION_KEY` | 64 hex characters (`openssl rand -hex 32`) used to encrypt your saved Twitch login. If you leave it out, a key is generated and saved next to your data, which is convenient but less secure. |
| `TWITCH_OAUTH_REDIRECT_URI` | Where Twitch sends you after you approve the login. Default: `http://localhost:3000/auth/callback`. |
| `TWITCH_OAUTH_CERT_PATH`, `TWITCH_OAUTH_KEY_PATH` | Paths to an HTTPS certificate and key for the login page. |
| `EVENTSUB_WATCHDOG_TIMEOUT_MS` | How long (in milliseconds) the bot waits for a lost Twitch connection to come back before it exits so Docker can restart it. Default: `180000` (3 minutes). |

---

## Connecting the bot to Twitch (one-time login)

### 1. Create a Twitch application

1. Sign in to the [Twitch Developer Console](https://dev.twitch.tv/console) (with any account, for example your main one).
2. Click **Register Your Application**.
3. **Name:** anything you like. **Category:** *Chat Bot*. **Client Type:** *Confidential*.
4. **OAuth Redirect URLs:** add `http://localhost:3000/auth/callback` (or your own address, see below).
5. Save, then copy the **Client ID** and generate a **Client Secret**.

### 2. Log in as the bot

When the bot starts with `TWITCH_OAUTH_FLOW=true` and has no valid login saved, it prints a link in its logs. Open that link in a browser **where the bot's Twitch account is logged in** (a private window is handy if your own account is logged in) and click **Authorize**.

The bot asks for two permissions: `user:read:chat` (read chat) and `user:write:chat` (post translations). That's it. The channels you join don't need to approve anything.

If you authorize while logged into the wrong account, the bot refuses to start and tells you which account the login belongs to.

You only do this once. The login is saved (encrypted) and refreshed automatically from then on. You'll only be asked again if the saved login is revoked, or if you change the required permissions.

### Where does the login page run?

The login page opens on **port 3000** of the machine running the bot.

- **Bot runs on your own computer:** the default `http://localhost:3000/auth/callback` just works.
- **Bot runs on a server or NAS you can't open `localhost` on:** use an SSH tunnel from your computer, then open the link as usual:

  ```bash
  ssh -L 3000:localhost:3000 user@your-server
  ```

- **Behind a reverse proxy (Cloudflare, nginx, and so on):** forward your public address to port 3000, then set your public address as the redirect URI in **both** `.env` and the Twitch console. If the proxy runs on a different machine than the bot, change the port line in `docker-compose.yml` from `127.0.0.1:3000:3000` to `3000:3000` so the proxy can reach it.

  ```env
  TWITCH_OAUTH_REDIRECT_URI=https://bot.example.com/auth/callback
  ```

- **You want HTTPS locally:** create a self-signed certificate, point the bot at it, and register the `https://` address in the Twitch console. Your browser will show a security warning; choose *Advanced* and continue.

  ```bash
  openssl req -nodes -new -x509 -keyout cert.key -out cert.pem -days 365 -subj "/CN=localhost"
  ```

  ```env
  TWITCH_OAUTH_CERT_PATH=./cert.pem
  TWITCH_OAUTH_KEY_PATH=./cert.key
  TWITCH_OAUTH_REDIRECT_URI=https://localhost:3000/auth/callback
  ```

You have **5 minutes** to finish logging in before the bot gives up and exits. If that happens, just start it again.

---

## Chat commands

These work in any channel the bot is in, and **only broadcasters and moderators** can use them.

| Command | What it does |
| --- | --- |
| `!setprimlang <lang>` | Set the language messages are translated into (aliases: `!setprim`, `!setprimary`). |
| `!setseclang <lang>` or `!setseclang off` | Set or turn off the second language (aliases: `!setsec`, `!setsecondary`). |
| `!getlangs` | Show this channel's current languages (aliases: `!getlang`, `!langs`, `!languages`). |
| `!translate on` / `!translate off` | Turn translations on or off for this channel (alias: `!translations`). |
| `!ignore add <username>` | Stop translating that user in this channel. |
| `!ignore remove <username>` | Start translating that user again. |
| `!ignore list` | Show the ignored users for this channel. |

Everything you set with commands is saved per channel and survives restarts.

---

## Languages

Use the codes from [Azure's language list](https://learn.microsoft.com/en-us/azure/ai-services/translator/language-support): `en`, `ja`, `ko`, `es`, `zh-Hans`, and so on.

- **Only `PRIMARY_LANG` set:** anything that isn't in the primary language is translated **into** it.
- **`PRIMARY_LANG` and `SECONDARY_LANG` set:** the bot translates between the two. Primary-language messages go into the secondary language, secondary-language messages go into the primary, and everything else goes into the primary.

<details>
<summary>Example: a bilingual Japanese and English stream</summary>

Say a Japanese VTuber has both Japanese and Western fans, and only understands Japanese.

- With just `PRIMARY_LANG=ja`, English messages are translated into Japanese. The VTuber and Japanese fans understand everyone, but when someone writes in Japanese, the Western fans are left out.
- Add `SECONDARY_LANG=en`. Now Japanese messages are translated into English too, so everyone can follow everyone.

</details>

For a setup with several channels, use `PRIMARY_LANG_<CHANNEL>` and `SECONDARY_LANG_<CHANNEL>` (for example `PRIMARY_LANG_MYCHANNEL=en`). Channels without their own values use the global ones.

---

## Good to know

**What the bot skips**

- Messages from the broadcaster.
- Messages from users on the channel's ignore list, and from common bots (Nightbot, StreamElements, Streamlabs, Moobot, Fossabot, and others).
- Messages of 7 characters or fewer once emotes and links have been removed.
- Emotes from Twitch, 7TV, BetterTTV, and FrankerFaceZ, plus links.
- Messages already in your target language.

**Other things**

- The bot posts translations as `/me` messages, so they appear in the bot's name colour.
- Translations longer than Twitch's 500-character limit are shortened with `...`.
- If two of your channels are in a Twitch *Shared Chat* session, the bot translates each message once, in the channel it was written in.
- Making the bot a **moderator** is optional, but it raises Twitch's message rate limits, which helps in very busy chats.
- If the connection to Twitch drops, the bot reconnects by itself. If it can't recover for 3 minutes, it exits so Docker (`restart: unless-stopped`) restarts it.

**Where your data lives**

Settings, ignore lists, and the encrypted Twitch login are all kept in one file, `bot_config.json`, inside your `data` (Docker) or `config` (no Docker) folder. Back it up if you care about your settings.

---

## Troubleshooting

**The bot is running but doesn't translate anything**
- Check the logs for errors. Azure problems show up as `Detect request failed` or `Translate request failed` (check `AZURE_SUB_KEY` and that the region is **Global**).
- Short messages (7 characters or fewer) and messages already in the target language are intentionally skipped.
- The broadcaster's own messages are skipped, so test from a different account.
- Run `!getlangs` in chat to confirm translations are `on` and see the languages.

**"OAuth token belongs to ..., which does not match BOT_USERNAME"**
You logged in as the wrong Twitch account. Open the login link again in a private window where only the bot account is signed in, or fix `BOT_USERNAME`.

**The login link appears again after an upgrade**
Expected the first time after moving from v1.x, because the permissions changed. Authorize once and you're done.

**"Authorization timed out"**
The login must finish within 5 minutes. Restart the bot and complete it faster.

**The Twitch page says the redirect URI doesn't match**
The `TWITCH_OAUTH_REDIRECT_URI` in your `.env` must exactly match one of the redirect URLs in your Twitch application, including `http` or `https` and the port.

**"Twitch auth is required" or "Required environment variable ... is not set"**
A required setting is missing. Check the [settings reference](#settings-reference), and make sure `TWITCH_CLIENT_ID` is set, since it's needed in every setup.

**It stopped working after some hours**
- With `TWITCH_OAUTH_FLOW=true`, this shouldn't happen. Check the logs for `Twitch OAuth token refresh failed`, which means the saved login was revoked and you need to authorize again.
- With a static `TWITCH_OAUTH` token, this is expected, because those tokens expire and can't refresh. Switch to `TWITCH_OAUTH_FLOW=true`.

**A channel isn't working**
The bot logs `Channel '...' was not found on Twitch` for names it can't find. Check the spelling in `CHANNEL_NAME`. The bot can't join a channel where it is banned.

---

## Upgrading from v1.x

Version 2.0 moves from the old Twitch chat connection (IRC) to Twitch's current system (EventSub and the Chat API). IRC connections could silently die when the login expired, which is why the bot sometimes needed a restart.

What you need to do:

1. **Set `TWITCH_CLIENT_ID`.** It's now required in every setup.
2. **Use `TWITCH_OAUTH_FLOW=true`** (with `TWITCH_CLIENT_SECRET`). Tokens from `twitchapps.com/tmi` no longer work, because they have the old IRC permissions.
3. **Authorize once more** when the bot prints the login link. The permissions changed to `user:read:chat` and `user:write:chat`.
4. **Keep your data folder.** Your channel settings and ignore lists carry over.

Behaviour changes: the bot no longer needs Twitch's own emote lists (Twitch emotes are recognised directly from each message), and Docker images now run on Node.js 26.

---

## TODO list

Note: The TODO list isn't in order.

- [x] Allow the user to choose what language to translate to
- [x] Implement a user ignore list
- [x] Multi-channel support
- [ ] Implement a language ignore list
- [x] Split the function, one for detect and one to actually translate the message
- [ ] Think of a name of the bot
- [ ] Break message into multiple messages if it's too large
- [x] Allow the bot to translate to multiple languages (useful for (semi)-bilingual chat)
- [ ] Implement a web GUI for configurating the bot
- [x] Per-channel settings and chat commands for broadcasters and moderators
- [x] Skip emotes (Twitch, 7TV, BTTV, FFZ) and links when translating
- [x] Keep the Twitch login fresh automatically (token auto-refresh)
- [x] Move from Twitch IRC to EventSub and the Twitch Chat API
- [x] Run on the current Node.js LTS (26) with unit tests in CI
- [ ] Send translations as threaded replies to the original message
- [ ] Show the official Twitch "Chat Bot" badge on the bot's messages

---

## Contributing

Feel free to create a PR to this repo. You could work on one of the tasks in the TODO list, fix a bug or even implement a feature I haven't considered.

If you want to hack on the code:

```bash
yarn install
yarn build      # compile TypeScript into dist/
yarn test       # build and run the unit tests
yarn dev        # rebuild and restart automatically while you edit
```

Before opening a PR, run `yarn test` and describe what you changed and how you tried it. Local development needs Node.js 24 or newer; the Docker image and CI use Node.js 26 LTS.
