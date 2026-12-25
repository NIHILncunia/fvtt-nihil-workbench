import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import {
  computeQuickClone,
  crRow,
  defaultQuickCloneRules,
  gradeHp,
  hitPointFormula,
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

const COMBAT_STANDARD_URL = new URL(
  '../../../nihil/NCOC/app/ncoc-rule-data/luxterra-guide/scripts/npc-growth/combat-standard.js',
  import.meta.url,
);

test('grades follow the monster class standard (CR 5: 94 / 146 / 203)', () => {
  const row = crRow(rules, 5);
  assert.deepEqual(['normal', 'elite', 'boss'].map((grade) => gradeHp(row.hp, rules, grade)), [94, 146, 203]);
  const at = (grade, extra = {}) => computeQuickClone({ cr: 5, grade, temperament: 'balanced', size: 'med', abilities: { con: 10 }, ...extra }, rules);
  assert.deepEqual(['normal', 'elite', 'boss'].map((grade) => [at(grade).damage, at(grade).hit, at(grade).dc, at(grade).legres]), [
    [37, 7, 15, 0],
    [56, 8, 16, 0],
    [65, 9, 17, 1],
  ]);
  // 전설 행동이 있는 보스만 자기 턴 몫을 1.25배로 줄인다.
  assert.equal(at('boss').turnDamage, 65);
  assert.ok(Math.abs(at('boss', { legendary: true }).turnDamage - 37 * 1.25) < 0.5);
  assert.equal(at('elite', { legendary: true }).turnDamage, 56);
  assert.equal(at('normal', { attacks: null }).damagePerAttack, 37 / 2);
  assert.equal(at('boss', { legendary: true, cr: 0.5 }).turnDamage, 18);
});

test('every CR matches the NCOC Rule Data class table', { skip: !existsSync(COMBAT_STANDARD_URL) }, async () => {
  const { COMBAT_STANDARD } = await import(COMBAT_STANDARD_URL);
  const entries = Object.entries(COMBAT_STANDARD.rows);
  assert.equal(entries.length, rules.table.length - 1);
  for (const [key, standard] of entries) {
    const cr = Number(key);
    const row = rules.table.find((entry) => entry.cr === cr);
    assert.deepEqual([row.hpMin, row.hpMax], standard.range, `CR ${key} 체력 범위`);
    for (const grade of ['normal', 'elite', 'boss']) {
      const computed = computeQuickClone({ cr, grade, temperament: 'balanced', size: 'med', abilities: { con: 10 } }, rules);
      assert.deepEqual(
        [computed.hp, computed.damage, computed.hit, computed.dc],
        [standard.hp[grade], standard.damage[grade], standard.attack[grade], standard.dc[grade]],
        `CR ${key} ${grade}`,
      );
      if (grade === 'boss' && cr >= 1) assert.equal(computed.legres, standard.legendaryResistance, `CR ${key} 전설 저항`);
    }
  }
});

test('HP formula is reverse-built from size hit die and Con modifier', () => {
  assert.deepEqual(hitPointFormula(93, 8, 1), { count: 17, die: 8, bonus: 17, average: 93, formula: '17d8 + 17' });
  assert.equal(hitPointFormula(7, 6, -1).formula, '3d6 - 3');
  assert.equal(hitPointFormula(1, 4, 0).formula, '1d4');
  const big = hitPointFormula(330, 20, 7);
  assert.ok(Math.abs(big.average - 330) <= 10, big.formula);
});

test('rerolled HP stays in the class range, then grade, temperament and direct adjustment apply', () => {
  const actor = {
    name: '고블린',
    _source: {
      name: '고블린',
      system: {
        details: { cr: 5, type: { value: 'humanoid', subtype: 'goblinoid' } },
        traits: { size: 'med' },
        abilities: { str: { value: 14 }, dex: { value: 16 }, con: { value: 12 }, int: { value: 10 }, wis: { value: 12 }, cha: { value: 8 } },
        attributes: { spellcasting: 'wis' },
      },
      prototypeToken: { name: '고블린', width: 1, height: 1 },
    },
  };
  const base = quickCloneStateFromActor(actor);
  assert.equal(base.cr, 5);
  assert.equal(base.type, 'humanoid');
  assert.equal(base.abilities.dex, 16);

  assert.equal(base.hpRoll, null);
  for (const value of [0, 0.5, 0.999]) {
    const rolled = rerollQuickClone(base, rules, { random: () => value });
    assert.ok(rolled.hpRoll >= 90 && rolled.hpRoll <= 111, String(rolled.hpRoll));
  }

  const state = rerollQuickClone({ ...base, grade: 'boss', temperament: 'tank' }, rules, { random: () => 0 });
  assert.equal(state.hpRoll, 90);
  const computed = computeQuickClone({ ...state, attacks: 2, adjust: { hp: 5, ac: -1, hit: 1, damage: 0, dc: 2 } }, rules);
  assert.equal(computed.hp, Math.round((90 * 2 + 15) * 1.15) + 5);
  assert.equal(computed.ac, 14);
  assert.equal(computed.proficiency, 3);
  assert.equal(computed.hit, 9 + 1);
  assert.equal(computed.dc, 17 + 2);

  const overrides = buildQuickCloneOverrides(actor, { ...state, name: '고블린 두목', adjust: { hp: 5, ac: -1, hit: 1, damage: 0, dc: 2 }, size: 'lg' }, computed);
  assert.equal(overrides.name, '고블린 두목');
  assert.equal(overrides.system.details.cr, 5);
  assert.deepEqual(overrides.system.details.type, { value: 'humanoid', subtype: 'goblinoid' });
  assert.deepEqual(overrides.system.attributes.hp, { value: computed.hp, max: computed.hp, formula: computed.hpFormula.formula });
  assert.deepEqual(overrides.system.attributes.ac, { calc: 'flat', flat: 14 });
  // 지혜 12(+1), 숙련 +3이면 주문 공격 +4·DC 12다. 기준 +10·DC 19까지 보너스로 채운다.
  assert.equal(overrides.system.bonuses.msak.attack, '+6');
  assert.equal(overrides.system.bonuses.spell.dc, '+7');
  assert.equal(overrides.system.bonuses.mwak, undefined);
  assert.deepEqual(overrides.system.resources, { legres: { max: 1 } });
  assert.equal(overrides.prototypeToken.name, '고블린 두목');
  assert.equal(overrides.flags['nihil-compendium-module'].quickClone.grade, 'boss');
});

test('attack and save activities take the standard hit and DC; equipment and spells stay', async () => {
  const { checkItemUpdates } = await import('../scripts/workbench/quick-clone-damage.mjs');
  const item = (id, type, activities) => ({ id, type, system: { activities } });
  const updates = checkItemUpdates({
    items: [
      item('sword', 'weapon', [{ id: 'a', type: 'attack' }]),
      item('breath', 'feat', [{ id: 's', type: 'save' }, { id: 'u', type: 'utility' }]),
      item('magic', 'feat', [
        { id: 'c', type: 'cast', spell: { challenge: { override: true } } },
        { id: 'd', type: 'cast', spell: { challenge: { override: false } } },
      ]),
      item('potion', 'consumable', [{ id: 'p', type: 'save' }]),
      item('bolt', 'spell', [{ id: 'f', type: 'attack' }]),
    ],
  }, { hit: 7, dc: 15 });
  assert.deepEqual(updates, [
    { _id: 'sword', 'system.activities.a.attack.flat': true, 'system.activities.a.attack.bonus': '7' },
    { _id: 'breath', 'system.activities.s.save.dc.calculation': '', 'system.activities.s.save.dc.formula': '15' },
    { _id: 'magic', 'system.activities.c.spell.challenge.attack': 7, 'system.activities.c.spell.challenge.save': 15 },
  ]);
});

test('actors without spellcasting keep their bonuses', () => {
  const actor = { name: 'A', _source: { name: 'A', system: { details: { cr: 1 }, bonuses: { mwak: { attack: '1' } } } } };
  const state = quickCloneStateFromActor(actor);
  const overrides = buildQuickCloneOverrides(actor, state, computeQuickClone(state, rules));
  assert.equal(overrides.system.bonuses, undefined);
  assert.equal(overrides.system.resources, undefined);
});

test('raising CR never lowers HP, AC, hit, DC or attack damage below the original', async () => {
  const { checkItemUpdates, planDamageScaling } = await import('../scripts/workbench/quick-clone-damage.mjs');
  const actor = {
    name: '강한 원본',
    system: { attributes: { ac: { value: 19 } } },
    _source: {
      name: '강한 원본',
      system: {
        details: { cr: 3 },
        abilities: { cha: { value: 20 } },
        attributes: { hp: { max: 150 }, spellcasting: 'cha' },
        bonuses: { rsak: { attack: '+2' }, spell: { dc: '3' } },
      },
    },
    items: [{
      id: 'sword',
      type: 'weapon',
      system: { activities: [
        { id: 'a', type: 'attack', labels: { toHit: '+ 11' } },
        { id: 's', type: 'save', save: { dc: { value: 18 } } },
      ] },
    }],
  };
  const base = quickCloneStateFromActor(actor);
  assert.deepEqual(base.original, { hp: 150, ac: 19 });
  const entry = { key: 'sword:base', average: 40, mod: 4, ability: 'str', main: { number: 8, denomination: 8, includesMod: true } };
  const run = (change) => {
    const state = { ...base, ...change };
    const computed = computeQuickClone(state, rules);
    const [update] = checkItemUpdates(actor, computed, actor);
    const [plan] = planDamageScaling([entry], { target: computed.damagePerAttack, raises: computed.raises, adjust: computed.damageAdjustPerAttack });
    const { bonuses } = buildQuickCloneOverrides(actor, state, computed).system;
    const natural = proficiencyForCr(state.cr) + 5;
    return {
      hp: computed.hp,
      ac: computed.ac,
      hit: Number(update['system.activities.a.attack.bonus']),
      dc: Number(update['system.activities.s.save.dc.formula']),
      dice: plan.number,
      spellHit: natural + Number(bonuses.rsak.attack),
      spellDc: 8 + natural + Number(bonuses.spell.dc),
    };
  };
  const original = { hp: 150, ac: 19, hit: 11, dc: 18, dice: 8, spellHit: 9, spellDc: 18 };
  for (const row of rules.table.filter(({ cr }) => cr > 3)) {
    for (const grade of ['normal', 'elite', 'boss']) {
      for (const temperament of ['power', 'balanced', 'tank']) {
        const result = run({ cr: row.cr, grade, temperament });
        for (const [key, value] of Object.entries(original)) assert.ok(result[key] >= value, `CR ${row.cr} ${grade} ${temperament} ${key}: ${result[key]}`);
      }
    }
  }
  assert.deepEqual(run({ cr: 4 }), original);
  assert.equal(run({ cr: 3, grade: 'elite' }).hp, 150);
  // 내리거나 같은 CR·일반 등급이면 기준값을 쓴다.
  assert.equal(run({ cr: 2 }).hp, 45);
  assert.equal(run({ cr: 3 }).ac, 14);
  // 직접 보정은 원본을 지킨 뒤에 더한다.
  const lowered = run({ cr: 4, adjust: { hp: -10, ac: -1, hit: -2, damage: 0, dc: -3 } });
  assert.deepEqual([lowered.hp, lowered.ac, lowered.hit, lowered.dc], [140, 18, 9, 15]);
});

test('CR helpers', () => {
  assert.equal(parseCr('1/4'), 0.25);
  assert.equal(parseCr('7'), 7);
  assert.equal(parseCr('x'), null);
  assert.equal(proficiencyForCr(0.25), 2);
  assert.equal(proficiencyForCr(17), 6);
});

test('stored settings override defaults and blank settings fall back to defaults', () => {
  assert.deepEqual(normalizeQuickCloneRules({}), rules);
  assert.deepEqual(normalizeQuickCloneRules(null), rules);
  // 이전 형식(등급 구간을 굴리던 표)으로 저장한 값은 쓰지 않는다.
  assert.deepEqual(normalizeQuickCloneRules({ table: [{ cr: 5, ac: 30 }], grades: { boss: { from: 90, to: 80 } } }), rules);
  const custom = normalizeQuickCloneRules({
    version: 2,
    table: [{ cr: 5, hpMin: 200, hpMax: 100, ac: 18 }],
    grades: { boss: { hpMul: 3 } },
    temperaments: { power: { hp: 0.5 } },
  });
  const row = crRow(custom, 5);
  assert.equal(row.hpMin, 100);
  assert.equal(row.hpMax, 200);
  assert.equal(row.ac, 18);
  assert.equal(row.damage, 37);
  assert.deepEqual(custom.grades.boss, { hpMul: 3, hpAdd: 15, damage: 1.75, turn: 1.25, hit: 2 });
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
  assert.equal(crRow(parsed, 20).hp, 333);
  assert.deepEqual(parsed.grades, rules.grades);
  assert.equal(parsed.version, 2);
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
