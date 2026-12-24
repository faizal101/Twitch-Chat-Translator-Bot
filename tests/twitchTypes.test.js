import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isMirroredSharedChatMessage,
  isSelfChatMessage,
  mapEventSubChatMessage,
  stripActionWrapper
} from '../dist/twitch/types.js';
import { truncateChatMessage } from '../dist/twitch/chatSender.js';

test('maps EventSub chat event and strips /me ACTION wrapper on rawText', () => {
  const mapped = mapEventSubChatMessage({
    messageId: 'msg-1',
    broadcasterId: '100',
    broadcasterName: 'Scsa20',
    chatterId: '200',
    chatterName: 'ViewerOne',
    chatterDisplayName: 'ViewerOne',
    badges: { subscriber: '6' },
    messageText: '\u0001ACTION hola amigos\u0001',
    messageParts: [{ type: 'text', text: 'hola amigos' }],
    sourceBroadcasterId: null,
    parentMessageId: null
  });

  assert.equal(mapped.channelName, 'scsa20');
  assert.equal(mapped.chatterLogin, 'viewerone');
  assert.equal(mapped.rawText, 'hola amigos');
  assert.deepEqual(mapped.fragments, [{ type: 'text', text: 'hola amigos' }]);
  assert.equal(stripActionWrapper('normal text'), 'normal text');
});

test('identifies self messages from the bot user ID', () => {
  assert.equal(isSelfChatMessage({ chatterId: '999' }, '999'), true);
  assert.equal(isSelfChatMessage({ chatterId: '123' }, '999'), false);
});

test('deduplicates mirrored Shared Chat messages from other broadcasters', () => {
  assert.equal(
    isMirroredSharedChatMessage({ broadcasterId: '100', sourceBroadcasterId: null }),
    false
  );
  assert.equal(
    isMirroredSharedChatMessage({ broadcasterId: '100', sourceBroadcasterId: '100' }),
    false
  );
  assert.equal(
    isMirroredSharedChatMessage({ broadcasterId: '100', sourceBroadcasterId: '200' }),
    true
  );
});

test('truncates outgoing Helix chat messages above 500 characters', () => {
  const shortMsg = 'hello world';
  assert.equal(truncateChatMessage(shortMsg), shortMsg);

  const longMsg = 'a'.repeat(520);
  const truncated = truncateChatMessage(longMsg);
  assert.equal(truncated.length, 500);
  assert.equal(truncated.endsWith('...'), true);
});
