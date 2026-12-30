import { ChatMessageDroppedError, type ApiClient } from '@twurple/api';
import type { ChatSender, ResolvedTwitchIdentities, SendChatOptions } from './types.js';

export const MAX_CHAT_MESSAGE_LENGTH = 500;

export function truncateChatMessage(message: string, maxLength = MAX_CHAT_MESSAGE_LENGTH): string {
  const trimmed = message.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  if (maxLength <= 3) {
    return trimmed.slice(0, maxLength);
  }
  return `${trimmed.slice(0, maxLength - 3)}...`;
}

export class HelixChatSender implements ChatSender {
  private readonly apiClient: ApiClient;
  private readonly identities: ResolvedTwitchIdentities;

  constructor(apiClient: ApiClient, identities: ResolvedTwitchIdentities) {
    this.apiClient = apiClient;
    this.identities = identities;
  }

  async say(channelName: string, message: string, options?: SendChatOptions): Promise<void> {
    const normalizedChannel = channelName.trim().replace(/^#/, '').toLowerCase();
    const broadcaster = this.identities.channelsByLogin.get(normalizedChannel);
    if (!broadcaster) {
      console.warn(`Cannot send chat message: unknown channel '${normalizedChannel}'.`);
      return;
    }

    const formatted = truncateChatMessage(message);
    if (!formatted) return;

    try {
      await this.apiClient.asUser(this.identities.bot.id, (ctx) =>
        ctx.chat.sendChatMessage(
          broadcaster.id,
          formatted,
          options?.replyParentMessageId ? { replyParentMessageId: options.replyParentMessageId } : undefined
        )
      );
    } catch (err) {
      if (err instanceof ChatMessageDroppedError) {
        console.warn(
          `Chat message dropped in #${broadcaster.login} (code=${err.code ?? 'unknown'}): ${err.message}`
        );
        return;
      }
      console.error(`Failed to send chat message to #${broadcaster.login}:`, err);
    }
  }
}
