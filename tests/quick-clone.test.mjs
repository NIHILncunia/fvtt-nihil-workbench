import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeQuickClone,
  crRow,
  defaultQuickCloneRules,
  gradeBand,
  hitPointFormula,
  nextCr,
  normalizeQuickCloneRules,
  parseCr,
  proficiencyForCr,
} from '../scripts/workbench/quick-clone-rules.mjs';
import {
  buildQuickCloneOverrides,
  quickCloneStateFromActor,
  rerollQuickClone,
} from '../scripts/workbench/quick-clone-app.mjs';
import { rulesConfigContent, rulesFromForm } from '../scripts/workbench/quick-clone-settings.mjs';

const rules = defaultQuickCloneRules();

function sequence(...values) {
  let index = 0;
  return () => values[index++ % values.length];
}

test('grade bands split the CR range into thirds (CR 5 HP 84–105)', () => {
  const row = crRow(rules, 5);
  assert.deepEqual(gradeBand(row.hpMin, row.hpMax, rules, 'normal'), { min: 84, max: 91 });
  assert.deepEqual(gradeBand(row.hpMin, row.hpMax, rules, 'elite'), { min: 91, max: 98 });
  assert.deepEqual(gradeBand(row.hpMin, row.hpMax, rules, 'boss'), { min: 98, max: 105 });
});

test('HP formula is reverse-built from size hit die and Con modifier', () => {
  assert.deepEqual(hitPointFormula(93, 8, 1), { count: 17, die: 8, bonus: 17, average: 93, formula: '17d8 + 17' });
  assert.equal(hitPointFormula(7, 6, -1).formula, '3d6 - 3');
  assert.equal(hitPointFormula(1, 4, 0).formula, '1d4');
  const big = hitPointFormula(330, 20, 7);
  assert.ok(Math.abs(big.average - 330) <= 10, big.formula);
});

test('rolled HP stays in the grade band and temperament multiplies it before the direct adjustment', () => {
  const actor = {
    name: '고블린',
    _source: {
      name: '고블린',
      system: {
        details: { cr: 5, type: { value: 'humanoid', subtype: 'goblinoid' } },
        traits: { size: 'med' },
        abilities: { str: { value: 14 }, dex: { value: 16 }, con: { value: 12 }, int: { value: 10 }, wis: { value: 12 }, cha: { value: 8 } },
      },
      prototypeToken: { name: '고블린', width: 1, height: 1 },
    },
  };
  const base = quickCloneStateFromActor(actor);
  assert.equal(base.cr, 5);
  assert.equal(base.type, 'humanoid');
  assert.equal(base.abilities.dex, 16);

  for (const value of [0, 0.5, 0.999]) {
    const elite = rerollQuickClone({ ...base, grade: 'elite' }, rules, { random: () => value });
    assert.ok(elite.hpRoll >= 91 && elite.hpRoll <= 98, String(elite.hpRoll));
  }

  const state = rerollQuickClone({ ...base, grade: 'boss', temperament: 'tank' }, rules, { random: sequence(0, 0) });
  assert.equal(state.hpRoll, 98);
  const computed = computeQuickClone({ ...state, attacks: 2, adjust: { hp: 5, ac: -1, hit: 1, damage: 0, dc: 2 } }, rules);
  assert.equal(computed.hp, Math.round(98 * 1.15) + 5);
  assert.equal(computed.ac, 14);
  assert.equal(computed.proficiency, 3);
  assert.equal(computed.hit, 3 + 3 + 1);
  assert.equal(computed.dc, 8 + 3 + 1 + 2);

  const overrides = buildQuickCloneOverrides(actor, { ...state, name: '고블린 두목', adjust: { hp: 5, ac: -1, hit: 1, damage: 0, dc: 2 }, size: 'lg' }, computed);
  assert.equal(overrides.name, '고블린 두목');
  assert.equal(overrides.system.details.cr, 5);
  assert.deepEqual(overrides.system.details.type, { value: 'humanoid', subtype: 'goblinoid' });
  assert.deepEqual(overrides.system.attributes.hp, { value: computed.hp, max: computed.hp, formula: computed.hpFormula.formula });
  assert.deepEqual(overrides.system.attributes.ac, { calc: 'flat', flat: 14 });
  assert.equal(overrides.system.bonuses.mwak.attack, '+1');
  assert.equal(overrides.system.bonuses.spell.dc, '+2');
  assert.equal(overrides.prototypeToken.name, '고블린 두목');
  assert.equal(overrides.flags['nihil-compendium-module'].quickClone.grade, 'boss');
});

test('no direct adjustment leaves the bonuses alone', () => {
  const actor = { name: 'A', _source: { name: 'A', system: { details: { cr: 1 }, bonuses: { mwak: { attack: '1' } } } } };
  const state = rerollQuickClone(quickCloneStateFromActor(actor), rules, { random: () => 0 });
  const overrides = buildQuickCloneOverrides(actor, state, computeQuickClone(state, rules));
  assert.equal(overrides.system.bonuses, undefined);
  const adjusted = { ...state, adjust: { ...state.adjust, hit: -2 } };
  assert.equal(buildQuickCloneOverrides(actor, adjusted, computeQuickClone(adjusted, rules)).system.bonuses.mwak.attack, '1 - 2');
});

test('CR helpers', () => {
  assert.equal(parseCr('1/4'), 0.25);
  assert.equal(parseCr('7'), 7);
  assert.equal(parseCr('x'), null);
  assert.equal(nextCr(0.5), 1);
  assert.equal(nextCr(0.125), 0.25);
  assert.equal(nextCr(30), 30);
  assert.equal(proficiencyForCr(0.25), 2);
  assert.equal(proficiencyForCr(17), 6);
});

test('stored settings override defaults and blank settings fall back to defaults', () => {
  assert.deepEqual(normalizeQuickCloneRules({}), rules);
  assert.deepEqual(normalizeQuickCloneRules(null), rules);
  const custom = normalizeQuickCloneRules({
    table: [{ cr: 5, hpMin: 200, hpMax: 100, ac: 18 }],
    grades: { boss: { from: 90, to: 80 } },
    temperaments: { power: { hp: 0.5 } },
  });
  const row = crRow(custom, 5);
  assert.equal(row.hpMin, 100);
  assert.equal(row.hpMax, 200);
  assert.equal(row.ac, 18);
  assert.equal(row.dmgMin, 22);
  assert.deepEqual(custom.grades.boss, { from: 80, to: 90 });
  assert.deepEqual(custom.temperaments.power, { hp: 0.5, damage: 1.15 });
});

test('settings form round-trips every rule value', () => {
  const html = rulesConfigContent(rules);
  const values = {};
  for (const match of html.matchAll(/name="([^"]+)" type="number"[^>]*value="([^"]*)"/g)) values[match[1]] = match[2];
  assert.equal(Object.keys(values).filter((key) => key.startsWith('table.')).length, rules.table.length * 8);
  values['table.5.hpMin'] = '90';
  values['temperaments.tank.hp'] = '1.3';
  const parsed = rulesFromForm(values);
  assert.equal(crRow(parsed, 5).hpMin, 90);
  assert.equal(parsed.temperaments.tank.hp, 1.3);
  assert.equal(crRow(parsed, 20).hpMax, 336);
  assert.ok(Math.abs(parsed.grades.elite.from - 100 / 3) < 0.1);
});

test('damage scaling keeps the die type and changes only the dice count', async () => {
  const { attackDamageEntries, damageItemUpdates, planDamageScaling } = await import('../scripts/workbench/quick-clone-damage.mjs');
  const activities = (list) => new Map(list.map((activity) => [activity.id, activity]));
  const longsword = {
    id: 'sword', name: 'Longsword', type: 'weapon',
    _source: { system: { damage: { base: { number: 1, denomination: 8, bonus: '', custom: { enabled: false } } }, activities: {} } },
    system: {
      offersBaseDamage: true,
      activities: activities([
        { id: 'a1', type: 'attack', name: '', ability: 'str', damage: { includeBase: true }, labels: { damage: [{ formula: '1d8 + 3' }] } },
        { id: 'a2', type: 'attack', name: 'Two-handed', ability: 'str', damage: { includeBase: true }, labels: { damage: [{ formula: '1d10 + 3' }] } },
      ]),
    },
  };
  const claw = {
    id: 'claw', name: 'Claw', type: 'feat',
    _source: { system: { activities: { c1: { damage: { parts: [{ number: 2, denomination: 6, bonus: '@mod', custom: { enabled: false } }, { number: 1, denomination: 4, bonus: '' }] } } } } },
    system: {
      activities: activities([
        { id: 'c1', type: 'attack', name: 'Claw', ability: 'dex', damage: { includeBase: false }, labels: { damage: [{ formula: '2d6 + 2' }, { formula: '1d4' }] } },
      ]),
    },
  };
  const custom = {
    id: 'odd', name: 'Odd', type: 'weapon',
    _source: { system: { damage: { base: { number: 1, denomination: 6, custom: { enabled: true, formula: '1d6 + 1d4' } } } } },
    system: { offersBaseDamage: true, activities: activities([{ id: 'o1', type: 'attack', damage: { includeBase: true }, labels: { damage: [{ formula: '1d6 + 1d4' }] } }]) },
  };
  const firebolt = {
    id: 'fire', name: 'Fire Bolt', type: 'spell',
    _source: { system: { activities: { f1: { damage: { parts: [{ number: 1, denomination: 10, bonus: '' }] } } } } },
    system: { activities: activities([{ id: 'f1', type: 'attack', damage: { includeBase: false }, labels: { damage: [{ formula: '2d10' }] } }]) },
  };
  const items = new Map([[longsword.id, longsword], [claw.id, claw], [custom.id, custom], [firebolt.id, firebolt]]);
  const actor = { items, system: { abilities: { str: { mod: 3 }, dex: { mod: 2 } } } };

  const entries = attackDamageEntries(actor);
  assert.deepEqual(entries.map((entry) => entry.key), ['sword:base', 'claw:c1']);
  assert.equal(entries[0].average, 7.5);
  assert.equal(entries[1].average, 7 + 2 + 2.5);

  // 능력치가 근력 20(+5)으로 오르면 보정 차이를 넣고, 목표 16에 맞춘다: 4.5n + 5 ≈ 16 → 2d8.
  const plans = planDamageScaling(entries, { abilities: { str: 20, dex: 14 }, target: 16 });
  assert.equal(plans[0].current, 9.5);
  assert.equal(plans[0].dice, '2d8');
  assert.equal(plans[0].projected, 14);
  // 발톱: 다른 부분(1d4 + 2) 4.5 빼고 3.5n ≈ 11.5 → 3d6.
  assert.equal(plans[1].dice, '3d6');

  const updates = damageItemUpdates(actor, plans);
  assert.deepEqual(updates[0], { _id: 'sword', 'system.damage.base.number': 2 });
  assert.equal(updates[1]['system.activities.c1.damage.parts'][0].number, 3);
  assert.equal(updates[1]['system.activities.c1.damage.parts'][0].denomination, 6);
  assert.equal(updates[1]['system.activities.c1.damage.parts'][1].number, 1);
  assert.equal(claw._source.system.activities.c1.damage.parts[0].number, 2);
});

test('presets resolve from the source monster first, then monster features, then equipment', async () => {
  const presets = await import('../scripts/workbench/quick-clone-presets.mjs');
  const doc = (name, extra = {}) => ({ name, type: extra.type ?? 'weapon', uuid: `uuid-${name}`, toObject: () => ({ _id: 'x', name, folder: 'f', sort: 5, ownership: {}, _stats: { compendiumSource: null }, ...extra }) });
  const guard = { items: [doc('Spear'), doc('Shield', { type: 'equipment' })] };
  const pack = (entries, documents) => ({
    getIndex: async () => entries,
    getDocument: async (id) => documents[id],
  });
  const previous = globalThis.game;
  globalThis.game = {
    packs: new Map([
      ['dnd5e.actors24', pack([{ _id: 'g', name: 'Guard' }], { g: guard })],
      ['dnd5e.monsterfeatures24', pack([{ _id: 'p', name: 'Parry' }, { _id: 't', name: '전술적 협공 (Pack Tactics)' }], { p: doc('Parry', { type: 'feat' }), t: doc('전술적 협공 (Pack Tactics)', { type: 'feat' }) })],
      ['dnd5e.equipment24', pack([{ _id: 'j', name: 'Javelin' }], { j: doc('Javelin') })],
    ]),
  };
  try {
    const preset = presets.findPreset('파이터:방패병');
    assert.ok(preset);
    const result = await presets.resolvePreset(preset, presets.existingItemNames({ items: [{ name: '방패 (Shield)', type: 'equipment' }, { name: 'Pack Tactics', type: 'spell' }] }));
    assert.deepEqual(result.found.map((entry) => [entry.name, entry.from]), [
      ['Spear', 'Guard'],
      ['Javelin', '장비'],
      ['Parry', '몬스터 특성'],
      ['Pack Tactics', '몬스터 특성'],
    ]);
    assert.deepEqual(result.existing, ['Shield']);
    globalThis.game.items = [];
    globalThis.game.actors = [{ type: 'npc', name: '도적', items: [doc('암습 (Sneak Attack)', { type: 'feat' })] }];
    const spy = await presets.resolvePreset(presets.findPreset('로그:첩자'), new Set());
    assert.deepEqual(spy.found.find((entry) => entry.name === 'Sneak Attack')?.from, '월드 · 도적');
    assert.deepEqual(result.missing, []);
    const data = presets.itemCreateData(result.found[0].document);
    assert.equal(data._id, undefined);
    assert.equal(data.folder, undefined);
    assert.equal(data._stats.compendiumSource, 'uuid-Spear');
  } finally {
    globalThis.game = previous;
  }
});

test('every preset follows the recommendation table shape', async () => {
  const { QUICK_CLONE_PRESETS, presetKey } = await import('../scripts/workbench/quick-clone-presets.mjs');
  assert.equal(QUICK_CLONE_PRESETS.length, 39);
  assert.equal(new Set(QUICK_CLONE_PRESETS.map(presetKey)).size, 39);
  for (const preset of QUICK_CLONE_PRESETS) assert.ok(preset.weapons.length >= 1, preset.name);
});
