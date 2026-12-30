import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

const CONFIG_DIR = join(process.cwd(), 'config');
const PATH = join(CONFIG_DIR, 'bot_config.json');

function load() {
  try {
    return JSON.parse(readFileSync(PATH, 'utf8') || '{}');
  } catch (e) {
    return {};
  }
}

function save(obj) {
  writeFileSync(PATH, JSON.stringify(obj, null, 2), 'utf8');
}

function clean() {
  const cfg = load();
  if (!cfg.ignored_users) {
    console.log('No ignored_users to clean');
    return;
  }
  const keys = Object.keys(cfg.ignored_users);
  for (const k of keys) {
    if (k === 'global') continue;
    if (k.startsWith('ignore-users-') || k.includes('.migrated') || k.includes('.json')) {
      const m = k.match(/^ignore-users-(.+?)(?:\.json)?(?:\.migrated)*$/);
      const channel = m ? m[1] : null;
      if (channel) {
        cfg.ignored_users[channel] = Array.from(
          new Set([...(cfg.ignored_users[channel] || []), ...(Array.isArray(cfg.ignored_users[k]) ? cfg.ignored_users[k] : [])])
        );
        delete cfg.ignored_users[k];
      }
    }
  }
  save(cfg);
  console.log('Cleaned bot_config.json');
}

clean();
