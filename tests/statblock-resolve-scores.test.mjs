import assert from 'node:assert/strict';
import test from 'node:test';
import { extractResolveScores, parseImportPackage } from '../scripts/statblock-importer/core.mjs';
import { importLocalizedStatblock } from '../scripts/statblock-importer/service.mjs';

const ABILITY = 'STR 16 (+3) DEX 11 (+0) CON 14 (+2) INT 11 (+0) WIS 11 (+0) CHA 15 (+2)';

test('grit and will scores are read from the end of the ability line', () => {
  const result = extractResolveScores(`Knight\n${ABILITY} GRT 3 WIL 4\nSenses passive Perception 10`);
  assert.deepEqual(result.scores, { 투지: 3, 의지: 4 });
  assert.equal(result.statblock, `Knight\n${ABILITY}\nSenses passive Perception 10`);
});

test('a separate GRT/WIL line is read and removed, one axis alone is fine', () => {
  const result = extractResolveScores(`Knight\n${ABILITY}\nGRT 2\nSenses passive Perception 10`);
  assert.deepEqual(result.scores, { 투지: 2 });
  assert.equal(result.statblock, `Knight\n${ABILITY}\nSenses passive Perception 10`);
});

test('words inside descriptions are left alone', () => {
  const text = `Knight\n${ABILITY}\nStubborn. GRT 3 is shouted by the knight.`;
  const result = extractResolveScores(text);
  assert.equal(result.scores, null);
  assert.equal(result.statblock, text);
});

test('the import package carries the scores and a cleaned statblock', () => {
  const pack = parseImportPackage(`===STATBLOCK===\nKnight\n${ABILITY} GRT 1 WIL 0\n===LOCALIZATION===\n{"actorName":"기사"}`);
  assert.deepEqual(pack.resolveScores, { 투지: 1, 의지: 0 });
  assert.ok(!/GRT|WIL/.test(pack.statblock));
});

test('importing writes the scores onto the NPC abilities', async () => {
  let given = null;
  const updates = [];
  const actor = {
    id: 'a1',
    type: 'npc',
    name: 'Knight',
    folder: null,
    items: [],
    system: { abilities: { grit: { value: 0 }, will: { value: 0 } } },
    update: async (data) => { updates.push(data); return actor; },
    updateEmbeddedDocuments: async () => [],
  };
  const sbi = {
    active: true,
    api: {
      parse: (text) => { given = text; return { actor: {} }; },
      import: async () => ({ actor5e: actor }),
    },
  };
  await importLocalizedStatblock(
    { rawPayload: `===STATBLOCK===\nKnight\n${ABILITY} GRT 2 WIL 1\n===LOCALIZATION===\n{"actorName":"기사"}` },
    sbi,
  );
  assert.ok(!/GRT|WIL/.test(given));
  assert.equal(updates[0]['system.abilities.grit.value'], 2);
  assert.equal(updates[0]['system.abilities.will.value'], 1);
});
