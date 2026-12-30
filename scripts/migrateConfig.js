import { readFileSync, writeFileSync, existsSync, renameSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import crypto from 'crypto';

function getConfigDir() {
  const configuredIgnorePath = process.env.IGNORE_USERS_PATH;
  const configuredIgnoreDir = process.env.IGNORE_USERS_DIR;
  const runtimeConfigDir = configuredIgnorePath
    ? dirname(configuredIgnorePath)
    : configuredIgnoreDir
    ? configuredIgnoreDir
    : join(process.cwd(), 'config');
  return runtimeConfigDir;
}

function getEncryptionKey(configDir) {
  const ENCRYPTION_KEY_FILE = join(configDir, 'encryption-key.txt');
  let key;
  if (process.env.ENCRYPTION_KEY) {
    key = process.env.ENCRYPTION_KEY;
  } else if (existsSync(ENCRYPTION_KEY_FILE)) {
    key = readFileSync(ENCRYPTION_KEY_FILE, 'utf-8').trim();
  } else {
    throw new Error('No encryption key found; set ENCRYPTION_KEY or have encryption-key.txt in config dir');
  }
  const keyBuffer = Buffer.from(key, 'hex');
  if (keyBuffer.length !== 32) throw new Error('Encryption key must be 32 bytes (64 hex chars)');
  return keyBuffer;
}

function decrypt(encryptedText, keyBuffer) {
  const parts = encryptedText.split(':');
  if (parts.length !== 3) throw new Error('Invalid encrypted data');
  const iv = Buffer.from(parts[0], 'hex');
  const encrypted = parts[1];
  const authTag = Buffer.from(parts[2], 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuffer, iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

function ensureBotConfig(configDir) {
  const botPath = join(configDir, 'bot_config.json');
  if (!existsSync(botPath)) {
    writeFileSync(botPath, JSON.stringify({}, null, 2), 'utf-8');
  }
  return botPath;
}

function loadJson(path) {
  try {
    if (!existsSync(path)) return null;
    return JSON.parse(readFileSync(path, 'utf-8') || '{}');
  } catch (err) {
    console.warn('Failed to read JSON', path, err);
    return null;
  }
}

function saveJson(path, obj) {
  writeFileSync(path, JSON.stringify(obj, null, 2), 'utf-8');
}

function migrate() {
  const configDir = getConfigDir();
  const botPath = ensureBotConfig(configDir);
  const botCfg = loadJson(botPath) || {};

  // Migrate oauth token file
  const tokenFile = join(configDir, 'oauth-token.json');
  if (existsSync(tokenFile)) {
    try {
      const encryptedData = readFileSync(tokenFile, 'utf-8');
      // validate decryption
      const key = getEncryptionKey(configDir);
      const decrypted = decrypt(encryptedData, key);
      JSON.parse(decrypted); // ensure valid
      botCfg.oauth_token_encrypted = encryptedData;
      saveJson(botPath, botCfg);
      renameSync(tokenFile, tokenFile + '.migrated');
      console.log('Migrated oauth token into bot_config.json and renamed original.');
    } catch (err) {
      console.warn('Skipping token migration due to error:', err.message || err);
    }
  } else {
    console.log('No oauth-token.json to migrate.');
  }

  // Migrate ignore users: global and per-channel
  const files = readdirSync(configDir);
  const ignoreFiles = files.filter((f) => f.startsWith('ignore-users'));
  if (!botCfg.ignored_users) botCfg.ignored_users = {};

  for (const fname of ignoreFiles) {
    const full = join(configDir, fname);
    try {
      const data = loadJson(full);
      if (!data) continue;
      if (fname === 'ignore-users.json') {
        // global list -> store under key "global"
        botCfg.ignored_users.global = Array.isArray(data) ? data : [];
      } else {
        // expect ignore-users-<channel>.json
        const m = fname.match(/^ignore-users-(.+)\.json$/);
        const channel = m ? m[1] : fname;
        botCfg.ignored_users[channel] = Array.isArray(data) ? data : [];
      }
      saveJson(botPath, botCfg);
      renameSync(full, full + '.migrated');
      console.log(`Migrated ${fname} into bot_config.json and renamed original.`);
    } catch (err) {
      console.warn('Skipping ignore file', fname, 'due to error', err.message || err);
    }
  }

  console.log('Migration complete.');
}

migrate();
