import dotenv from 'dotenv';
import { ApiClient } from '@twurple/api';
import { ensureConfigDir } from './config.js';
import { migrateConfigIfNeeded } from './migrator.js';
import {
  initializeIgnoreSets,
  handleIgnoreCommand,
  handleLanguageCommand,
  isIgnoreMessage,
  isLanguageCommand,
  normalizeCommandTyping,
  type IgnoreSet
} from './commandHandler.js';
import { initializeLanguageConfigs, removeEmotes, processMessage } from './messageProcessor.js';
import { type ChannelConfig } from './channelConfig.js';
import { requireEnv } from './env.js';
import { EmoteService } from './emoteService.js';
import { isBroadcasterUser, isPrivilegedUser } from './utils.js';
import { initializeTwitchAuth } from './twitch/auth.js';
import { resolveTwitchIdentities } from './twitch/identity.js';
import { HelixChatSender } from './twitch/chatSender.js';
import { TwitchEventSubChatListener } from './twitch/chatListener.js';
import type { ChatMessage, ChatSender } from './twitch/types.js';

dotenv.config();

const BUILT_IN_IGNORED_BOT_USERS = new Set([
  'streamelements',
  'streamlabs',
  'nightbot',
  'moobot',
  'fossabot',
  'phantombot',
  'ankhbot',
  'streamerbot',
  'mixitup',
  'firebot',
  'wizebot',
  'frostytools'
]);

let perChannelIgnoreSets: Map<string, IgnoreSet> = new Map();
let perChannelLanguages: Map<string, ChannelConfig> = new Map();
let emoteService: EmoteService | null = null;
let chatListener: TwitchEventSubChatListener | null = null;
let chatSender: ChatSender | null = null;

async function main(): Promise<void> {
  ensureConfigDir();
  await migrateConfigIfNeeded();

  const botUsername = requireEnv('BOT_USERNAME');
  const channelInput = process.env.CHANNEL_NAME || botUsername;
  const requestedChannels = channelInput
    .split(/[,\s]+/)
    .map((c) => c.trim().replace(/^#/, '').toLowerCase())
    .filter((c) => c.length > 0);

  const { authProvider, tokenUserId } = await initializeTwitchAuth();
  const apiClient = new ApiClient({ authProvider });

  const identities = await resolveTwitchIdentities(apiClient, tokenUserId, botUsername, requestedChannels);
  const resolvedChannels = Array.from(identities.channelsByLogin.keys());

  perChannelIgnoreSets = initializeIgnoreSets(resolvedChannels);
  perChannelLanguages = initializeLanguageConfigs(resolvedChannels);

  emoteService = new EmoteService();
  await emoteService.start(
    Array.from(identities.channelsByLogin.values()).map((broadcaster) => ({
      channel: broadcaster.login,
      broadcasterId: broadcaster.id,
      config: perChannelLanguages.get(broadcaster.login)?.emoteProviders
    }))
  );

  chatSender = new HelixChatSender(apiClient, identities);
  chatListener = new TwitchEventSubChatListener({
    apiClient,
    identities,
    onMessage: onChatMessage
  });

  chatListener.start();
  console.log(
    `Bot connected as '${identities.bot.login}' to ${resolvedChannels.length} channel(s): ${resolvedChannels.map((c) => `#${c}`).join(', ')}`
  );
}

async function onChatMessage(msg: ChatMessage): Promise<void> {
  if (!chatSender) return;

  const channelName = msg.channelName;
  const ignoreSet = perChannelIgnoreSets.get(channelName) || new Set<string>();
  const langConfig = perChannelLanguages.get(channelName);
  if (!langConfig) return;

  const normalizedRaw = normalizeCommandTyping(msg.rawText.trim());
  const isBroadcaster = isBroadcasterUser(msg.badges);
  const isPrivileged = isPrivilegedUser(msg.badges);
  const usernameLower = msg.chatterLogin;

  if (isIgnoreMessage(normalizedRaw)) {
    if (!isPrivileged) return;
    await handleIgnoreCommand(chatSender, channelName, normalizedRaw, ignoreSet);
    return;
  }

  if (isLanguageCommand(normalizedRaw)) {
    if (!isPrivileged) return;
    if (await handleLanguageCommand(chatSender, channelName, normalizedRaw, perChannelLanguages, langConfig)) {
      return;
    }
  }

  if (ignoreSet.has(usernameLower) || BUILT_IN_IGNORED_BOT_USERS.has(usernameLower)) return;
  if (isBroadcaster) return;

  const cleanedMessage = removeEmotes(msg.fragments, emoteService?.getChannelEmotes(channelName));
  if (cleanedMessage.length <= 7) return;

  await processMessage(chatSender, cleanedMessage, channelName, isBroadcaster, ignoreSet, langConfig);
}

function shutdown(signal: string): void {
  console.log(`\nReceived ${signal}, shutting down...`);
  chatListener?.stop();
  emoteService?.stop();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

main().catch((err) => {
  console.error('Failed to start bot:', err?.message || err);
  process.exit(1);
});
