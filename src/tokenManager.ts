import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import crypto from 'crypto';
import type { AccessToken } from '@twurple/auth';
import { CONFIG_DIR, ensureConfigDir } from './config.js';
import { loadBotConfig, restrictFilePermissions, saveBotConfig, writePrivateFile } from './botConfigStore.js';

export const REQUIRED_TWITCH_SCOPES = ['user:read:chat', 'user:write:chat'] as const;

const ENCRYPTION_KEY_FILE = join(CONFIG_DIR, 'encryption-key.txt');
const LEGACY_TOKEN_FILE = join(CONFIG_DIR, 'oauth-token.json');

export interface StoredToken extends AccessToken {
  accessToken: string;
  refreshToken: string | null;
  scope: string[];
  expiresIn: number | null;
  obtainmentTimestamp: number;
}

function getEncryptionKey(): Buffer {
  let key: string;
  if (process.env.ENCRYPTION_KEY) {
    key = process.env.ENCRYPTION_KEY.trim();
  } else if (existsSync(ENCRYPTION_KEY_FILE)) {
    restrictFilePermissions(ENCRYPTION_KEY_FILE);
    key = readFileSync(ENCRYPTION_KEY_FILE, 'utf-8').trim();
  } else {
    ensureConfigDir();
    key = crypto.randomBytes(32).toString('hex');
    try {
      writePrivateFile(ENCRYPTION_KEY_FILE, key);
      console.warn(
        'Generated new encryption key and saved to config/encryption-key.txt. For security, set ENCRYPTION_KEY environment variable instead.'
      );
    } catch (err) {
      console.error('Failed to save encryption key:', err);
      throw new Error('Cannot generate or load encryption key');
    }
  }

  const keyBuffer = Buffer.from(key, 'hex');
  if (keyBuffer.length !== 32) {
    throw new Error('Encryption key must be 32 bytes (64 hex characters)');
  }
  return keyBuffer;
}

export function encrypt(text: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${encrypted}:${authTag.toString('hex')}`;
}

export function decrypt(encryptedText: string): string {
  const key = getEncryptionKey();
  const parts = encryptedText.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted data format');
  }
  const iv = Buffer.from(parts[0], 'hex');
  const encrypted = parts[1];
  const authTag = Buffer.from(parts[2], 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

export function toBearerAccessToken(accessToken: string): string {
  const trimmed = accessToken.trim();
  return trimmed.startsWith('oauth:') ? trimmed.slice('oauth:'.length) : trimmed;
}

export function hasRequiredScopes(
  grantedScopes: readonly string[],
  requiredScopes: readonly string[] = REQUIRED_TWITCH_SCOPES
): boolean {
  const normalized = new Set(grantedScopes.map((s) => s.trim().toLowerCase()));
  return requiredScopes.every((req) => normalized.has(req.toLowerCase()));
}

export function normalizeStoredToken(raw: unknown, now = Date.now()): StoredToken | null {
  if (!raw || typeof raw !== 'object') return null;

  const obj = raw as Record<string, unknown>;
  if (typeof obj.accessToken !== 'string' || obj.accessToken.trim().length === 0) {
    return null;
  }

  const accessToken = toBearerAccessToken(obj.accessToken);
  const refreshToken =
    typeof obj.refreshToken === 'string' && obj.refreshToken.trim().length > 0
      ? obj.refreshToken.trim()
      : null;

  const scope = Array.isArray(obj.scope)
    ? obj.scope.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];

  if (typeof obj.obtainmentTimestamp === 'number' && Number.isFinite(obj.obtainmentTimestamp)) {
    const expiresIn =
      obj.expiresIn === null
        ? null
        : typeof obj.expiresIn === 'number' && Number.isFinite(obj.expiresIn)
          ? Math.max(0, Math.floor(obj.expiresIn))
          : 0;

    return {
      accessToken,
      refreshToken,
      scope,
      expiresIn,
      obtainmentTimestamp: obj.obtainmentTimestamp
    };
  }

  // Legacy v1 format: { accessToken, refreshToken, expiresAt }
  if (typeof obj.expiresAt === 'number' && Number.isFinite(obj.expiresAt)) {
    const remainingSeconds = Math.max(0, Math.floor((obj.expiresAt - now) / 1000));
    return {
      accessToken,
      refreshToken,
      scope,
      expiresIn: remainingSeconds,
      obtainmentTimestamp: now
    };
  }

  return {
    accessToken,
    refreshToken,
    scope,
    expiresIn: 0,
    obtainmentTimestamp: now
  };
}

export function loadStoredToken(): StoredToken | null {
  try {
    const botCfg = loadBotConfig();
    const encryptedFromConfig = botCfg?.oauth_token_encrypted;
    if (typeof encryptedFromConfig === 'string' && encryptedFromConfig.length > 0) {
      const decrypted = decrypt(encryptedFromConfig);
      return normalizeStoredToken(JSON.parse(decrypted));
    }

    if (existsSync(LEGACY_TOKEN_FILE)) {
      const encryptedLegacy = readFileSync(LEGACY_TOKEN_FILE, 'utf-8');
      const decrypted = decrypt(encryptedLegacy);
      return normalizeStoredToken(JSON.parse(decrypted));
    }

    return null;
  } catch (err) {
    console.warn('Failed to load stored token:', err);
    return null;
  }
}

export function saveToken(tokenData: AccessToken): void {
  const normalized: StoredToken = {
    accessToken: toBearerAccessToken(tokenData.accessToken),
    refreshToken: tokenData.refreshToken ?? null,
    scope: Array.isArray(tokenData.scope) ? [...tokenData.scope] : [],
    expiresIn: tokenData.expiresIn ?? null,
    obtainmentTimestamp: tokenData.obtainmentTimestamp ?? Date.now()
  };

  try {
    ensureConfigDir();
    const jsonData = JSON.stringify(normalized, null, 2);
    const encryptedData = encrypt(jsonData);
    const botCfg = loadBotConfig();
    botCfg.oauth_token_encrypted = encryptedData;
    saveBotConfig(botCfg);
    console.log('OAuth token saved securely to bot_config.json.');
  } catch (err) {
    console.warn('Failed to save token:', err);
  }
}
