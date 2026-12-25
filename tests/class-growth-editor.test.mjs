import test from 'node:test';
import assert from 'node:assert/strict';
import { readClassGrowth, classGrowthRows, moveClassGrowthRow, removeClassGrowthRow, createClassGrowthRow, buildClassGrowthUpdate } from '../scripts/workbench/class-growth-editor.mjs';
import { growthItemEditSnapshot, growthManualEditUpdate } from '../scripts/workbench/growth-manual-edits.mjs';

const GROWTH = 'luxterraNpcGrowth';
const MODULE = 'ncoc-rule-data';
const fake = source => ({ type: source.type, toObject: () => structuredClone(source) });

test('growth flow moves one choice level and retains the other choices and source IDs', () => {
  const item = fake({ type: 'class', system: { advancement: [{ _id: 'choice1', type: 'ItemChoice', configuration: {
    pool: [{ uuid: 'Item.feat' }], choices: { 2: { count: 1, replacement: false }, 6: { count: 1, replacement: true } },
  }, value: {} }] } });
  const draft = readClassGrowth(item);
  const rows = classGrowthRows(draft);
  moveClassGrowthRow(draft, rows[0], 4);
  const update = buildClassGrowthUpdate(item, draft);
  assert.equal(update['system.advancement'][0]._id, 'choice1');
  assert.deepEqual(update['system.advancement'][0].configuration.choices, {
    4: { count: 1, replacement: false }, 6: { count: 1, replacement: true },
  });
  removeClassGrowthRow(draft, classGrowthRows(draft)[0]);
  assert.deepEqual(draft.advancements[0].configuration.choices, { 6: { count: 1, replacement: true } });
});

test('NPC growth updates keep existing stage templates and mark custom revision', () => {
  const source = { type: 'class', system: { advancement: [] }, flags: { [MODULE]: { [GROWTH]: {
    type: 'class', progression: { revision: 'initial', slots: [], bases: {}, upgrades: [], attacks: [] },
  } } } };
  const draft = readClassGrowth(fake(source));
  createClassGrowthRow(draft, 6, 'upgrade');
  draft.plan.upgrades[0].key = 'monster-origin';
  draft.plan.upgrades[0].workbenchOverrides = { damage: '2d6', dc: 14 };
  const update = buildClassGrowthUpdate(fake(source), draft);
  const progression = update['flags.ncoc-rule-data.luxterraNpcGrowth.progression'];
  assert.match(progression.revision, /^initial\/workbench-/);
  assert.equal(progression.upgrades[0].workbenchOverrides.damage, '2d6');
  assert.ok(update['flags.ncoc-rule-data.workbenchClassRevision']);
});

test('object-backed advancement keeps native IDs and deletes obsolete choice levels', () => {
  const entry = { _id: 'choice1', type: 'ItemChoice', configuration: { pool: [{ uuid: 'Item.feat' }],
    choices: { 2: { count: 1 } } }, value: {} };
  const item = fake({ type: 'class', system: { advancement: { choice1: entry } } });
  const draft = readClassGrowth(item);
  moveClassGrowthRow(draft, classGrowthRows(draft)[0], 5);
  const update = buildClassGrowthUpdate(item, draft);
  assert.equal(update['system.advancement'].choice1.configuration.choices[5].count, 1);
  assert.ok(Object.hasOwn(update, 'system.advancement.choice1.configuration.choices.-=2'));
});

test('manual growth edits record changed damage and effect and ignore spent resources', () => {
  const source = { type: 'feat', name: '테스트', flags: { [MODULE]: { [GROWTH]: { type: 'feature' } } },
    system: { uses: { max: '1', spent: 0 }, activities: { a: { damage: { parts: [{ number: 1, denomination: 4 }] } } } }, effects: [] };
  const initial = growthItemEditSnapshot(fake(source));
  source.system.activities.a.damage.parts[0].number = 2;
  source.system.uses.spent = 1;
  source.effects.push({ _id: 'effect1', name: '표식', changes: [] });
  const edits = growthManualEditUpdate(fake(source), initial)['flags.ncoc-rule-data.workbenchLocalEdits'];
  assert.deepEqual(edits.map(edit => edit.path).sort(), ['effects.effect1', 'system.activities.a.damage.parts']);
});

test('edits to growth documents in any rule data compendium are stored for every creature', () => {
  for (const [pack, actor, key] of [
    ['ncoc-rule-data.luxterra-npc-growth', null, 'workbenchEdits'],
    ['ncoc-rule-data.luxterra-class-features', null, 'workbenchEdits'],
    ['ncoc-rule-data.luxterra-spells', null, 'workbenchEdits'],
    ['world.items', null, 'workbenchLocalEdits'],
    [null, {}, 'workbenchLocalEdits'],
    [undefined, null, 'workbenchLocalEdits'],
  ]) {
    const source = { type: 'feat', name: '테스트', flags: { [MODULE]: { [GROWTH]: { type: 'feature' } } }, system: {}, effects: [] };
    const initial = growthItemEditSnapshot(fake(source));
    source.name = '고친 이름';
    assert.deepEqual(Object.keys(growthManualEditUpdate({ ...fake(source), pack, actor }, initial)), [`flags.${MODULE}.${key}`]);
  }
});
