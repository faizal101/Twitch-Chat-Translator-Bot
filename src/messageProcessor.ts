import { detectLanguage, translateMessage } from './translator.js';
import type { IgnoreSet } from './commandHandler.js';
import { initializeChannelConfigs, type ChannelConfig as ChannelLanguageConfig } from './channelConfig.js';
import { requireEnv } from './env.js';
import type { ChatMessageFragment, ChatSender } from './twitch/types.js';

const COMMON_CHAT_EMOTES = new Set([
  'kappa',
  'pogchamp',
  'lul',
  'kekw',
  'kreygasm',
  'biblethump',
  'kappapride',
  'pogu',
  'omegalul',
  'trihard',
  'monkas',
  'wutface',
  '4head',
  'poggers',
  'pjsalt',
  'notlikethis',
  'swiftrage',
  'dansgame',
  'pepehands',
  'feelsbadman',
  'feelsgoodman',
  'sadge',
  'pepega',
  'mindblown',
  'forsenlol',
  'widepeepoHappy',
  'widepeepoSad',
  'bbclap',
  'mjalil',
  'ayaya'
]);

const URL_REGEX = /(?:https?:\/\/|www\.)\S+|\b\S+\.(?:com|net|io|gg|tv|me|xyz|org|dev|app|co)(?:\/\S*)?/gi;
const COMMON_EMOTE_REGEX = new RegExp(`\\b(${Array.from(COMMON_CHAT_EMOTES).join('|')})\\b`, 'gi');

export function initializeLanguageConfigs(channels: string[]): Map<string, ChannelLanguageConfig> {
  const globalPrimary = requireEnv('PRIMARY_LANG');
  const globalSecondary = process.env.SECONDARY_LANG;
  return initializeChannelConfigs(channels, { primary: globalPrimary, secondary: globalSecondary });
}

function stripUrls(message: string): string {
  return message.replace(URL_REGEX, '');
}

function stripCommonEmoteTokens(message: string): string {
  return message.replace(COMMON_EMOTE_REGEX, '');
}

function stripConfiguredEmoteTokens(message: string, channelEmotes?: ReadonlySet<string>): string {
  if (!channelEmotes || channelEmotes.size === 0) return message;

  return message
    .split(/\s+/)
    .filter((token) => token.length > 0 && !channelEmotes.has(token))
    .join(' ');
}

export function extractTextFromFragments(fragments: ReadonlyArray<ChatMessageFragment>): string {
  return fragments
    .filter((fragment) => fragment.type === 'text')
    .map((fragment) => fragment.text)
    .join(' ');
}

export function removeEmotes(
  input: string | ReadonlyArray<ChatMessageFragment>,
  channelEmotes?: ReadonlySet<string>
): string {
  const rawText = typeof input === 'string' ? input : extractTextFromFragments(input);
  let cleaned = stripUrls(rawText);
  cleaned = stripConfiguredEmoteTokens(cleaned, channelEmotes);
  cleaned = stripCommonEmoteTokens(cleaned);
  return cleaned.replace(/\s+/g, ' ').trim();
}

export async function processMessage(
  sender: ChatSender,
  message: string,
  channelName: string,
  isBroadcaster: boolean,
  _ignoreSet: IgnoreSet,
  langConfig: ChannelLanguageConfig
): Promise<void> {
  if (isBroadcaster || message.length <= 7) return;

  if (langConfig.translateEnabled === false) return;

  const detectedLang = await detectLanguage(message);

  if (langConfig.secondary) {
    if (detectedLang === langConfig.secondary) {
      await translateMessage(sender, message, channelName, langConfig.primary);
    } else if (detectedLang === langConfig.primary) {
      await translateMessage(sender, message, channelName, langConfig.secondary);
    } else {
      await translateMessage(sender, message, channelName, langConfig.primary);
    }
  } else if (detectedLang !== langConfig.primary) {
    await translateMessage(sender, message, channelName, langConfig.primary);
  }
}
