import assert from 'node:assert/strict';
import test from 'node:test';
import { handleNarrationCard, isNarrationItem, narrationTitle } from '../scripts/narration/narration.mjs';

const feat = (name, value = '<p>그림자가 길게 늘어진다.</p>') => ({
  type: 'feat',
  name,
  uuid: 'Actor.a.Item.i',
  actor: { id: 'a' },
  system: { description: { value } },
});

test('only (묘사) feats are narration', () => {
  assert.equal(isNarrationItem(feat('(묘사) 등장')), true);
  assert.equal(isNarrationItem(feat(' (묘사)투지 흔들림')), true);
  assert.equal(isNarrationItem(feat('(버팀) 잿빛 방진')), false);
  assert.equal(isNarrationItem({ ...feat('(묘사) 등장'), type: 'weapon' }), false);
  assert.equal(narrationTitle(feat('(묘사) 투지 흔들림')), '투지 흔들림');
});

test('clicking a narration feat posts the body publicly instead of the item card', async () => {
  const created = [];
  globalThis.ChatMessage = { create: async (data) => { created.push(data); return data; }, getSpeaker: () => ({ alias: 'x' }) };
  const config = { data: { speaker: { actor: 'a', alias: '몬지몬지' } }, rollMode: 'gmroll' };
  assert.equal(handleNarrationCard(feat('(묘사) 등장'), config), false);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(created.length, 1);
  assert.match(created[0].content, /^<div class="ncm-narration" style="[^"]+"><div class="ncm-narration-p" style="[^"]+">그림자가 길게 늘어진다\.<\/div><\/div>$/);
  assert.equal(created[0].whisper, undefined);
  assert.deepEqual(created[0].speaker, { actor: 'a', alias: '몬지몬지' });
  assert.equal(created[0].flags['nihil-compendium-module'].narration.title, '등장');
  assert.equal(handleNarrationCard(feat('창'), config), true);
  delete globalThis.ChatMessage;
});
