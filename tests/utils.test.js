import test from 'node:test';
import assert from 'node:assert/strict';
import { isBroadcasterUser, isPrivilegedUser, normalizeUsername } from '../dist/utils.js';

test('treats EventSub moderator badge as privileged', () => {
  assert.equal(isPrivilegedUser({ moderator: '1' }), true);
  assert.equal(isPrivilegedUser({ badges: { moderator: '1' } }), true);
});

test('treats EventSub lead_moderator badge as privileged', () => {
  assert.equal(isPrivilegedUser({ lead_moderator: '1' }), true);
});

test('treats broadcasters as privileged and identifies broadcaster badge', () => {
  assert.equal(isPrivilegedUser({ broadcaster: '1' }), true);
  assert.equal(isBroadcasterUser({ broadcaster: '1' }), true);
  assert.equal(isBroadcasterUser({ moderator: '1' }), false);
});

test('does not treat subscribers or VIPs without mod badge as privileged', () => {
  assert.equal(isPrivilegedUser({ subscriber: '12', vip: '1' }), false);
  assert.equal(isPrivilegedUser({}), false);
  assert.equal(isPrivilegedUser(null), false);
});

test('normalizes Twitch usernames cleanly', () => {
  assert.equal(normalizeUsername('@@Some_User123 '), 'some_user123');
  assert.equal(normalizeUsername('invalid-name!'), null);
});
