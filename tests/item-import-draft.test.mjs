import assert from 'node:assert/strict';
import test from 'node:test';
import { addDraftEffects, applyOwnedDraft, changeDraftDamage, damageRows, removeDraftEffect } from '../scripts/workbench/item-import-draft.mjs';
import { prepareItemCopy } from '../scripts/shared/item-copy-adapter.mjs';

test('Editing a reusable weapon preserves scaling, original data, effect flags and activity links on export', async t => {
  const previous = globalThis.foundry;
  t.after(() => { globalThis.foundry = previous; });
  let next = 0;
  globalThis.foundry = { utils: { randomID: () => `new${++next}` } };
  const baseline = { _id: 'old', name: 'Longsword', type: 'weapon', system: {
    damage: { base: { number: 1, denomination: 8, types: ['slashing'], scaling: { mode: 'whole', number: 2 } } },
    activities: { attack: { damage: { includeBase: true, parts: [] }, effects: [] } },
  }, effects: [] };
  const original = { uuid: 'Item.old', toObject: () => structuredClone(baseline) };
  const draft = structuredClone(baseline);
  changeDraftDamage(draft, 'attack', 'base', { formula: '2d6 + 1', types: ['fire'] });
  assert.equal(damageRows(draft, 'attack')[0].formula, '2d6 + 1');
  assert.deepEqual(draft.system.damage.base.scaling, baseline.system.damage.base.scaling);
  const template = { toObject: () => ({ effects: [{ _id: 'template', transfer: false, flags: { 'midi-qol': { example: true } } }] }) };
  addDraftEffects(draft, original, template, 'attack');
  const exported = await prepareItemCopy(original, { draft, pack: 'ncoc-rule-data.base-items' });
  assert.equal(exported.effects[0].origin, 'Compendium.ncoc-rule-data.base-items.Item.new2');
  assert.deepEqual(exported.system.activities.attack.effects, [{ _id: 'new1' }]);
  assert.deepEqual(exported.effects[0].flags, { 'midi-qol': { example: true } });
  removeDraftEffect(draft, 'new1');
  assert.deepEqual(draft.system.activities.attack.effects, []);
  assert.deepEqual(baseline.effects, []);
  assert.equal(baseline.system.damage.base.denomination, 8);
});

test('Owned drafts explicitly delete omitted effects when Foundry merges embedded Item data', async t => {
  const previous = globalThis.foundry;
  t.after(() => { globalThis.foundry = previous; });
  globalThis.foundry = { utils: { diffObject: (before, after) => Object.fromEntries(Object.entries(after).filter(([key, value]) => JSON.stringify(before[key]) !== JSON.stringify(value))) } };
  const baseline = { name: 'Original', system: {}, effects: [{ _id: 'old' }] };
  const effects = new Map([['old', { _id: 'old' }]]);
  let name = baseline.name;
  const item = { effects, toObject: () => ({ name, system: {}, effects: [...effects.values()] }),
    async update(patch) {
      name = patch.name ?? name;
      for (const effect of patch.effects ?? []) effects.set(effect._id, effect);
      return this;
    },
    async deleteEmbeddedDocuments(type, ids) {
      assert.equal(type, 'ActiveEffect');
      for (const id of ids) effects.delete(id);
    },
  };
  await applyOwnedDraft(item, baseline, { name: 'Modified', system: {}, effects: [{ _id: 'new' }] });
  assert.equal(name, 'Modified');
  assert.deepEqual([...effects.keys()], ['new']);
  const updated = item.toObject();
  item.update = async () => { throw new Error('A deletion-only draft needs no Item.update'); };
  await applyOwnedDraft(item, updated, { ...updated, effects: [] });
  assert.equal(effects.size, 0);
});
