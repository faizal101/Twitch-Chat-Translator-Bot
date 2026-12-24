import { normalizeUsername } from './utils.js';
import { loadIgnoreListFromFile, parseEnvIgnoreUsers, saveIgnoreList } from './ignoreList.js';
import type { ChannelConfig } from './channelConfig.js';
import { setPrimary, setSecondary, setTranslateEnabled } from './channelConfig.js';
import type { ChatSender } from './twitch/types.js';

export type IgnoreSet = Set<string>;

const GET_LANGS_ALIASES = new Set(['!getlangs', '!getlang', '!langs', '!languages']);
const SET_PRIMARY_ALIASES = new Set(['!setprimlang', '!setprim', '!setprimary']);
const SET_SECONDARY_ALIASES = new Set(['!setseclang', '!setsec', '!setsecondary']);
const TRANSLATE_ALIASES = new Set(['!translate', '!translations']);

export function initializeIgnoreSets(channels: string[]): Map<string, IgnoreSet> {
  const perChannelIgnoreSets = new Map<string, IgnoreSet>();
  const envIgnored = parseEnvIgnoreUsers();
  for (const channel of channels) {
    const initialIgnore = new Set<string>(loadIgnoreListFromFile(channel));
    for (const u of envIgnored) initialIgnore.add(u);
    perChannelIgnoreSets.set(channel, initialIgnore);
  }
  return perChannelIgnoreSets;
}

export async function handleIgnoreCommand(
  sender: ChatSender,
  channelName: string,
  message: string,
  ignoreSet: IgnoreSet
): Promise<boolean> {
  const parts = message.trim().split(/\s+/);
  const sub = (parts[1] || '').toLowerCase();

  if (sub === 'add' || sub === '+') {
    const raw = parts[2];
    if (!raw) {
      await sender.say(channelName, '/me Usage: !ignore add <username>');
      return true;
    }
    const normalized = normalizeUsername(raw);
    if (!normalized) {
      await sender.say(channelName, '/me Invalid username.');
      return true;
    }
    if (ignoreSet.has(normalized)) {
      await sender.say(channelName, `/me ${normalized} is already in ignore list.`);
      return true;
    }
    ignoreSet.add(normalized);
    saveIgnoreList(ignoreSet, channelName);
    await sender.say(channelName, `/me Added ${normalized} to ignore list.`);
    return true;
  }

  if (sub === 'remove' || sub === '-') {
    const raw = parts[2];
    if (!raw) {
      await sender.say(channelName, '/me Usage: !ignore remove <username>');
      return true;
    }
    const normalized = normalizeUsername(raw);
    if (!normalized) {
      await sender.say(channelName, '/me Invalid username.');
      return true;
    }
    if (!ignoreSet.has(normalized)) {
      await sender.say(channelName, `/me ${normalized} is not in ignore list.`);
      return true;
    }
    ignoreSet.delete(normalized);
    saveIgnoreList(ignoreSet, channelName);
    await sender.say(channelName, `/me Removed ${normalized} from ignore list.`);
    return true;
  }

  if (sub === 'list') {
    const list = Array.from(ignoreSet.values()).sort();
    const preview = list.slice(0, 20).join(', ') || '(empty)';
    const suffix = list.length > 20 ? ` ... and ${list.length - 20} more` : '';
    await sender.say(channelName, `/me Ignore list: ${preview}${suffix}`);
    return true;
  }

  await sender.say(channelName, '/me Commands: !ignore add <username> | !ignore remove <username> | !ignore list');
  return true;
}

export function isIgnoreMessage(message: string): boolean {
  return message.toLowerCase().startsWith('!ignore');
}

export function isGetLangsCommand(message: string): boolean {
  const cmd = (message.trim().split(/\s+/)[0] || '').toLowerCase();
  return GET_LANGS_ALIASES.has(cmd);
}

export function isLanguageCommand(message: string): boolean {
  const cmd = (message.trim().split(/\s+/)[0] || '').toLowerCase();
  return (
    SET_PRIMARY_ALIASES.has(cmd) ||
    SET_SECONDARY_ALIASES.has(cmd) ||
    GET_LANGS_ALIASES.has(cmd) ||
    TRANSLATE_ALIASES.has(cmd)
  );
}

export async function handleLanguageCommand(
  sender: ChatSender,
  channelName: string,
  message: string,
  perChannelLanguages: Map<string, ChannelConfig>,
  langConfig: ChannelConfig | undefined
): Promise<boolean> {
  const parts = message.trim().split(/\s+/);
  const cmd = (parts[0] || '').toLowerCase();
  const arg = parts[1];

  if (SET_PRIMARY_ALIASES.has(cmd)) {
    if (!arg) {
      await sender.say(channelName, '/me Usage: !setprimlang <lang>');
      return true;
    }
    setPrimary(channelName, arg);
    const cfg = perChannelLanguages.get(channelName) || { primary: arg };
    cfg.primary = arg;
    perChannelLanguages.set(channelName, cfg);
    await sender.say(channelName, `/me Primary language set to ${arg}`);
    return true;
  }

  if (SET_SECONDARY_ALIASES.has(cmd)) {
    if (!arg) {
      await sender.say(channelName, '/me Usage: !setseclang <lang|off>');
      return true;
    }
    if (arg.toLowerCase() === 'off') {
      setSecondary(channelName, null);
      const cfg = perChannelLanguages.get(channelName) || { primary: process.env.PRIMARY_LANG || 'en' };
      delete cfg.secondary;
      perChannelLanguages.set(channelName, cfg);
      await sender.say(channelName, '/me Secondary language disabled');
      return true;
    }
    setSecondary(channelName, arg);
    const cfg = perChannelLanguages.get(channelName) || { primary: process.env.PRIMARY_LANG || 'en' };
    cfg.secondary = arg;
    perChannelLanguages.set(channelName, cfg);
    await sender.say(channelName, `/me Secondary language set to ${arg}`);
    return true;
  }

  if (GET_LANGS_ALIASES.has(cmd)) {
    return handleGetLangsCommand(sender, channelName, perChannelLanguages.get(channelName) || langConfig);
  }

  if (TRANSLATE_ALIASES.has(cmd)) {
    if (!arg) {
      await sender.say(channelName, '/me Usage: !translate <on|off>');
      return true;
    }
    const enabled = arg.toLowerCase() !== 'off' && arg.toLowerCase() !== 'false';
    setTranslateEnabled(channelName, enabled);
    const cfg = perChannelLanguages.get(channelName) || { primary: process.env.PRIMARY_LANG || 'en' };
    cfg.translateEnabled = enabled;
    perChannelLanguages.set(channelName, cfg);
    await sender.say(channelName, `/me Translations ${enabled ? 'enabled' : 'disabled'}`);
    return true;
  }

  return false;
}

export async function handleGetLangsCommand(
  sender: ChatSender,
  channelName: string,
  langConfig: ChannelConfig | undefined
): Promise<boolean> {
  const primary = langConfig?.primary || process.env.PRIMARY_LANG || 'en';
  const secondary = langConfig?.secondary || 'off';
  const translateEnabled = langConfig?.translateEnabled !== false ? 'on' : 'off';
  await sender.say(
    channelName,
    `/me Languages for ${channelName}: primary=${primary}, secondary=${secondary}, translate=${translateEnabled}`
  );
  return true;
}

export function normalizeCommandTyping(message: string): string {
  const lowerMsg = message.toLowerCase();
  if (lowerMsg.startsWith('!ignore')) {
    if (lowerMsg === '!ignoreadd' || lowerMsg.startsWith('!ignoreadd ')) {
      return '!ignore add' + message.slice('!ignoreadd'.length);
    }
    if (lowerMsg === '!ignoreremove' || lowerMsg.startsWith('!ignoreremove ')) {
      return '!ignore remove' + message.slice('!ignoreremove'.length);
    }
    if (lowerMsg === '!ignorelist') {
      return '!ignore list';
    }
  }
  return message;
}
