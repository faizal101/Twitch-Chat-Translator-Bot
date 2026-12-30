export interface ChatMessageFragment {
  type: string;
  text: string;
}

export interface ChatMessage {
  messageId: string;
  channelName: string;
  broadcasterId: string;
  chatterId: string;
  chatterLogin: string;
  chatterDisplayName: string;
  badges: Record<string, string>;
  rawText: string;
  fragments: ChatMessageFragment[];
  sourceBroadcasterId: string | null;
  replyParentMessageId: string | null;
}

export interface SendChatOptions {
  replyParentMessageId?: string;
}

export interface ChatSender {
  say(channelName: string, message: string, options?: SendChatOptions): Promise<void>;
}

export interface ResolvedUserIdentity {
  id: string;
  login: string;
  displayName: string;
}

export interface ResolvedTwitchIdentities {
  bot: ResolvedUserIdentity;
  channelsByLogin: Map<string, ResolvedUserIdentity>;
  channelsById: Map<string, ResolvedUserIdentity>;
}

export interface EventSubChatEventLike {
  messageId: string;
  broadcasterId: string;
  broadcasterName: string;
  chatterId: string;
  chatterName: string;
  chatterDisplayName: string;
  badges: Record<string, string>;
  messageText: string;
  messageParts: ReadonlyArray<{ type: string; text: string }>;
  sourceBroadcasterId: string | null;
  parentMessageId: string | null;
}

export function stripActionWrapper(text: string): string {
  if (text.startsWith('\u0001ACTION ') && text.endsWith('\u0001')) {
    return text.slice('\u0001ACTION '.length, -1);
  }
  return text;
}

export function mapEventSubChatMessage(event: EventSubChatEventLike): ChatMessage {
  return {
    messageId: event.messageId,
    channelName: event.broadcasterName.toLowerCase(),
    broadcasterId: event.broadcasterId,
    chatterId: event.chatterId,
    chatterLogin: event.chatterName.toLowerCase(),
    chatterDisplayName: event.chatterDisplayName,
    badges: { ...event.badges },
    rawText: stripActionWrapper(event.messageText),
    fragments: event.messageParts.map((part) => ({
      type: part.type,
      text: part.text
    })),
    sourceBroadcasterId: event.sourceBroadcasterId,
    replyParentMessageId: event.parentMessageId
  };
}

export function isSelfChatMessage(msg: Pick<ChatMessage, 'chatterId'>, botUserId: string): boolean {
  return msg.chatterId === botUserId;
}

export function isMirroredSharedChatMessage(
  msg: Pick<ChatMessage, 'broadcasterId' | 'sourceBroadcasterId'>
): boolean {
  return Boolean(msg.sourceBroadcasterId && msg.sourceBroadcasterId !== msg.broadcasterId);
}
