import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTextFromFragments, removeEmotes } from '../dist/messageProcessor.js';

test('drops EventSub emote, cheermote, mention, and gif fragments while keeping text', () => {
  const fragments = [
    { type: 'mention', text: '@streamer' },
    { type: 'text', text: ' hola ' },
    { type: 'emote', text: 'Kappa' },
    { type: 'text', text: ' mundo ' },
    { type: 'cheermote', text: 'Cheer100' },
    { type: 'gif', text: 'giphy' }
  ];

  assert.equal(extractTextFromFragments(fragments), ' hola   mundo ');
  assert.equal(removeEmotes(fragments), 'hola mundo');
});

test('preserves emojis and non-Latin text without character-index corruption', () => {
  const fragments = [
    { type: 'text', text: '🎉🎊 こんにちは世界 ' },
    { type: 'emote', text: 'SubEmote123' },
    { type: 'text', text: ' 元気ですか' }
  ];

  const cleaned = removeEmotes(fragments, new Set(['catJAM']));
  assert.equal(cleaned, '🎉🎊 こんにちは世界 元気ですか');
});

test('removes cached 7TV/BTTV/FFZ emotes and URLs from text fragments', () => {
  const fragments = [
    { type: 'text', text: 'check https://example.com/clip catJAM buenos dias omegalul' }
  ];

  const cleaned = removeEmotes(fragments, new Set(['catJAM']));
  assert.equal(cleaned, 'check buenos dias');
});

test('preserves ordinary words that are not cached emotes when given plain string', () => {
  const cleaned = removeEmotes('hello world', new Set(['catJAM']));
  assert.equal(cleaned, 'hello world');
});
