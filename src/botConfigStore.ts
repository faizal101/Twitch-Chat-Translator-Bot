import { readFileSync, writeFileSync, existsSync, chmodSync } from 'fs';
import { join } from 'path';
import { CONFIG_DIR } from './config.js';

const BOT_CONFIG_PATH = join(CONFIG_DIR, 'bot_config.json');
const PRIVATE_FILE_MODE = 0o600;

export function writePrivateFile(path: string, contents: string): void {
  writeFileSync(path, contents, { encoding: 'utf-8', mode: PRIVATE_FILE_MODE });
  restrictFilePermissions(path);
}

export function restrictFilePermissions(path: string): void {
  try {
    chmodSync(path, PRIVATE_FILE_MODE);
  } catch {
    // Some mounts (e.g. Windows or SMB volumes) don't support POSIX permissions.
  }
}

export function loadBotConfig(): any {
  try {
    if (!existsSync(BOT_CONFIG_PATH)) return {};
    const raw = readFileSync(BOT_CONFIG_PATH, 'utf-8') || '{}';
    return JSON.parse(raw);
  } catch (err) {
    console.warn('Failed to load bot config:', err);
    return {};
  }
}

export function saveBotConfig(obj: any): void {
  try {
    writePrivateFile(BOT_CONFIG_PATH, JSON.stringify(obj, null, 2));
  } catch (err) {
    console.warn('Failed to save bot config:', err);
  }
}

export const BOT_CONFIG_PATH_EXPORT = BOT_CONFIG_PATH;
