import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REQUIRED_TWITCH_SCOPES,
  hasRequiredScopes,
  normalizeStoredToken,
  toBearerAccessToken
} from '../dist/tokenManager.js';
import { buildAuthorizeUrl } from '../dist/authFlow.js';

test('migrates legacy v1 token shape with expiresAt into Twurple AccessToken format', () => {
  const now = 1_700_000_000_000;
  const legacy = {
    accessToken: 'oauth:abc123token',
    refreshToken: 'refresh456',
    expiresAt: now + 1800 * 1000
  };

  const normalized = normalizeStoredToken(legacy, now);
  assert.deepEqual(normalized, {
    accessToken: 'abc123token',
    refreshToken: 'refresh456',
    scope: [],
    expiresIn: 1800,
    obtainmentTimestamp: now
  });
});

test('preserves modern Twurple AccessToken format', () => {
  const token = {
    accessToken: 'modernToken',
    refreshToken: 'modernRefresh',
    scope: ['user:read:chat', 'user:write:chat'],
    expiresIn: 14400,
    obtainmentTimestamp: 1_700_000_000_000
  };

  const normalized = normalizeStoredToken(token);
  assert.deepEqual(normalized, token);
});

test('validates required EventSub & Helix chat scopes and rejects legacy IRC scopes', () => {
  assert.equal(hasRequiredScopes(['chat:read', 'chat:edit']), false);
  assert.equal(hasRequiredScopes(['user:read:chat']), false);
  assert.equal(hasRequiredScopes(['user:read:chat', 'user:write:chat']), true);
  assert.equal(toBearerAccessToken('oauth:xyz'), 'xyz');
});

test('builds Twitch OAuth authorize URL with EventSub chat scopes', () => {
  const url = new URL(buildAuthorizeUrl('client123', 'http://localhost:3000/auth/callback', 'state1'));
  assert.equal(url.searchParams.get('client_id'), 'client123');
  assert.equal(url.searchParams.get('scope'), REQUIRED_TWITCH_SCOPES.join(' '));
});
