import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tempConfigDir = mkdtempSync(join(tmpdir(), 'twitch-translator-bot-test-'));
process.env.IGNORE_USERS_DIR = tempConfigDir;

const { handleIgnoreCommand, handleLanguageCommand, normalizeCommandTyping } = await import(
  '../dist/commandHandler.js'
);

test.after(() => {
  rmSync(tempConfigDir, { recursive: true, force: true });
});

function createFakeSender() {
  const sent = [];
  return {
    sent,
    async say(channelName, message, options) {
      sent.push({ channelName, message, options });
    }
  };
}

test('handles !ignore add, list, and remove through ChatSender', async () => {
  const sender = createFakeSender();
  const ignoreSet = new Set();

  await handleIgnoreCommand(sender, 'scsa20', normalizeCommandTyping('!ignoreadd @SomeBot'), ignoreSet);
  assert.equal(ignoreSet.has('somebot'), true);
  assert.equal(sender.sent.at(-1).message, '/me Added somebot to ignore list.');

  await handleIgnoreCommand(sender, 'scsa20', '!ignore list', ignoreSet);
  assert.equal(sender.sent.at(-1).message, '/me Ignore list: somebot');

  await handleIgnoreCommand(sender, 'scsa20', '!ignore remove somebot', ignoreSet);
  assert.equal(ignoreSet.has('somebot'), false);
  assert.equal(sender.sent.at(-1).message, '/me Removed somebot to ignore list.'.replace(' to ', ' from '));
});

test('handles !setprimlang, !setseclang, !translate, and !getlangs through ChatSender', async () => {
  const sender = createFakeSender();
  const perChannelLanguages = new Map([['scsa20', { primary: 'en', translateEnabled: true }]]);

  await handleLanguageCommand(sender, 'scsa20', '!setprimlang ja', perChannelLanguages, perChannelLanguages.get('scsa20'));
  await handleLanguageCommand(sender, 'scsa20', '!setseclang en', perChannelLanguages, perChannelLanguages.get('scsa20'));
  await handleLanguageCommand(sender, 'scsa20', '!getlangs', perChannelLanguages, perChannelLanguages.get('scsa20'));

  assert.equal(
    sender.sent.at(-1).message,
    '/me Languages for scsa20: primary=ja, secondary=en, translate=on'
  );

  await handleLanguageCommand(sender, 'scsa20', '!translate off', perChannelLanguages, perChannelLanguages.get('scsa20'));
  assert.equal(perChannelLanguages.get('scsa20').translateEnabled, false);
  assert.equal(sender.sent.at(-1).message, '/me Translations disabled');
});
