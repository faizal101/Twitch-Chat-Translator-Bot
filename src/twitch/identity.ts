import type { ApiClient } from '@twurple/api';
import type { ResolvedTwitchIdentities, ResolvedUserIdentity } from './types.js';

export async function resolveTwitchIdentities(
  apiClient: ApiClient,
  tokenUserId: string,
  botUsername: string,
  channelLogins: string[]
): Promise<ResolvedTwitchIdentities> {
  const normalizedBotLogin = botUsername.trim().replace(/^#/, '').toLowerCase();
  const normalizedChannels = channelLogins
    .map((c) => c.trim().replace(/^#/, '').toLowerCase())
    .filter((c) => c.length > 0);

  const uniqueLogins = Array.from(new Set([normalizedBotLogin, ...normalizedChannels]));

  const users = await apiClient.asUser(tokenUserId, (ctx) => ctx.users.getUsersByNames(uniqueLogins));
  const byLogin = new Map<string, ResolvedUserIdentity>();

  for (const user of users) {
    const identity: ResolvedUserIdentity = {
      id: user.id,
      login: user.name.toLowerCase(),
      displayName: user.displayName
    };
    byLogin.set(identity.login, identity);
  }

  const bot = byLogin.get(normalizedBotLogin);
  if (!bot) {
    throw new Error(`Could not resolve Twitch user for BOT_USERNAME='${botUsername}'. Check that the username exists.`);
  }

  if (bot.id !== tokenUserId) {
    const tokenUser = await apiClient.asUser(tokenUserId, (ctx) => ctx.users.getUserById(tokenUserId));
    const tokenOwnerDesc = tokenUser ? `'${tokenUser.name}' (id=${tokenUserId})` : `id=${tokenUserId}`;
    throw new Error(
      `OAuth token belongs to ${tokenOwnerDesc}, which does not match BOT_USERNAME='${bot.login}' (id=${bot.id}). Authorize while logged into '${bot.login}' or update BOT_USERNAME.`
    );
  }

  const channelsByLogin = new Map<string, ResolvedUserIdentity>();
  const channelsById = new Map<string, ResolvedUserIdentity>();

  for (const channelLogin of normalizedChannels) {
    const resolved = byLogin.get(channelLogin);
    if (!resolved) {
      console.warn(`Channel '${channelLogin}' was not found on Twitch and will be skipped.`);
      continue;
    }
    channelsByLogin.set(resolved.login, resolved);
    channelsById.set(resolved.id, resolved);
  }

  if (channelsByLogin.size === 0) {
    throw new Error('None of the configured CHANNEL_NAME channels could be resolved on Twitch.');
  }

  return {
    bot,
    channelsByLogin,
    channelsById
  };
}
