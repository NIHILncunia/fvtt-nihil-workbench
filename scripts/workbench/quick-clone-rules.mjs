// 몬스터 간이 복제(2026-12-09): CR별 기준표, 등급 배수, 성향 배수와 계산.
// 수치 정본(2026-12-25): NCOC Rule Data 몬스터 클래스의 전투 기준(COMBAT_STANDARD). 같은 CR·등급이면 클래스로 만든 몬스터와 수치가 같다.
// 모든 값은 기본값이며 월드 설정으로 바꾼다.

export const CR_VALUES = Object.freeze([
  0, 0.125, 0.25, 0.5,
  ...Array.from({ length: 30 }, (_, index) => index + 1),
]);

// [CR, 체력 최소, 체력 최대, 체력, AC, 공격 수, 피해/라운드, 명중, 전설 저항(보스)]. 모두 일반 등급 값이고 DC는 명중 + 8이다.
// CR 0은 몬스터 클래스에 없어 CR 1/8 아래로 이어 정한 값이다.
const DEFAULT_ROWS = [
  [0, 1, 4, 2, 12, 1, 2, 2, 0],
  [0.125, 7, 11, 8, 12, 1, 6, 4, 0],
  [0.25, 11, 15, 13, 12, 1, 8, 4, 0],
  [0.5, 16, 22, 19, 13, 1, 10, 4, 0],
  [1, 22, 33, 26, 13, 1, 13, 5, 0],
  [2, 38, 52, 45, 13, 1, 20, 5, 0],
  [3, 53, 68, 65, 14, 1, 25, 5, 0],
  [4, 63, 80, 71, 15, 2, 31, 5, 0],
  [5, 90, 111, 94, 15, 2, 37, 7, 1],
  [6, 97, 123, 110, 15, 2, 42, 7, 1],
  [7, 119, 134, 127, 16, 2, 47, 7, 1],
  [8, 131, 143, 136, 16, 2, 53, 7, 1],
  [9, 147, 164, 157, 18, 2, 57, 9, 1],
  [10, 148, 184, 162, 18, 2, 61, 9, 1],
  [11, 157, 201, 184, 17, 2, 68, 10, 2],
  [12, 187, 206, 192, 18, 3, 74, 10, 2],
  [13, 194, 226, 200, 18, 3, 80, 11, 2],
  [14, 195, 232, 205, 19, 3, 86, 11, 2],
  [15, 196, 239, 210, 18, 3, 92, 11, 2],
  [16, 209, 250, 243, 19, 3, 98, 12, 2],
  [17, 222, 293, 253, 19, 3, 106, 13, 3],
  [18, 246, 314, 280, 20, 3, 115, 13, 3],
  [19, 269, 343, 306, 19, 3, 124, 14, 3],
  [20, 293, 373, 333, 20, 4, 133, 14, 3],
  [21, 324, 412, 368, 21, 4, 142, 15, 3],
  [22, 354, 450, 402, 21, 4, 152, 16, 3],
  [23, 412, 524, 468, 22, 4, 162, 16, 3],
  [24, 450, 572, 511, 22, 4, 172, 17, 3],
  [25, 487, 619, 553, 23, 4, 183, 18, 3],
  [26, 512, 652, 582, 23, 4, 195, 18, 3],
  [27, 538, 684, 611, 24, 4, 208, 18, 3],
  [28, 562, 716, 639, 24, 4, 222, 18, 3],
  [29, 588, 748, 668, 25, 4, 236, 19, 3],
  [30, 613, 781, 697, 25, 4, 250, 19, 3],
];

// 저장된 설정의 표 형식. 2 이전(등급 구간을 굴리던 표)은 뜻이 달라 쓰지 않는다.
export const RULES_VERSION = 2;

export const TABLE_FIELDS = Object.freeze(['hpMin', 'hpMax', 'hp', 'ac', 'attacks', 'damage', 'hit', 'legres']);
export const GRADE_FIELDS = Object.freeze(['hpMul', 'hpAdd', 'damage', 'turn', 'hit']);

export const GRADES = Object.freeze([
  { key: 'normal', label: '일반' },
  { key: 'elite', label: '엘리트' },
  { key: 'boss', label: '보스' },
]);

export const TEMPERAMENTS = Object.freeze([
  { key: 'power', label: '파워형' },
  { key: 'balanced', label: '균형형' },
  { key: 'tank', label: '탱커형' },
]);

// 크기별 히트 다이스. dnd5e의 CONFIG.DND5E.actorSizes[size].hitDie가 있으면 그 값을 쓴다.
export const SIZE_HIT_DIE = Object.freeze({ tiny: 4, sm: 6, med: 8, lg: 10, huge: 12, grg: 20 });

export function defaultQuickCloneRules() {
  return {
    version: RULES_VERSION,
    table: DEFAULT_ROWS.map(([cr, hpMin, hpMax, hp, ac, attacks, damage, hit, legres]) => ({
      cr, hpMin, hpMax, hp, ac, attacks, damage, hit, legres,
    })),
    // 일반 값에 곱하고 더한다. turn은 전설 행동이 있는 몬스터가 자기 턴에 쓰는 몫이며 나머지는 전설 행동이 맡는다.
    grades: {
      normal: { hpMul: 1, hpAdd: 0, damage: 1, turn: 1, hit: 0 },
      elite: { hpMul: 1.5, hpAdd: 5, damage: 1.5, turn: 1.5, hit: 1 },
      boss: { hpMul: 2, hpAdd: 15, damage: 1.75, turn: 1.25, hit: 2 },
    },
    temperaments: {
      power: { hp: 0.85, damage: 1.15 },
      balanced: { hp: 1, damage: 1 },
      tank: { hp: 1.15, damage: 0.85 },
    },
  };
}

function finite(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

/** 저장된 설정(일부만 있어도 된다)을 기본값 위에 덮어 완전한 규칙으로 만든다. */
export function normalizeQuickCloneRules(stored) {
  const rules = defaultQuickCloneRules();
  if (!stored || typeof stored !== 'object' || stored.version !== RULES_VERSION) return rules;
  const storedRows = new Map((Array.isArray(stored.table) ? stored.table : [])
    .map((row) => [Number(row?.cr), row]));
  rules.table = rules.table.map((row) => {
    const source = storedRows.get(row.cr);
    if (!source) return row;
    const next = { cr: row.cr };
    for (const field of TABLE_FIELDS) next[field] = finite(source[field], row[field]);
    if (next.hpMax < next.hpMin) [next.hpMin, next.hpMax] = [next.hpMax, next.hpMin];
    next.attacks = Math.max(1, Math.round(next.attacks));
    return next;
  });
  for (const { key } of GRADES) {
    const source = stored.grades?.[key];
    if (!source) continue;
    rules.grades[key] = Object.fromEntries(GRADE_FIELDS.map((field) => [
      field,
      finite(source[field], rules.grades[key][field]),
    ]));
  }
  for (const { key } of TEMPERAMENTS) {
    const source = stored.temperaments?.[key];
    if (!source) continue;
    rules.temperaments[key] = {
      hp: Math.max(0, finite(source.hp, rules.temperaments[key].hp)),
      damage: Math.max(0, finite(source.damage, rules.temperaments[key].damage)),
    };
  }
  return rules;
}

export function crLabel(cr) {
  return { 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' }[cr] ?? String(cr);
}

export function parseCr(value) {
  const text = String(value ?? '').trim();
  const fraction = { '1/8': 0.125, '1/4': 0.25, '1/2': 0.5 }[text];
  const number = fraction ?? Number(text);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

/** 표에 없는 CR은 가장 가까운 CR 줄을 쓴다. */
export function crRow(rules, cr) {
  const target = finite(cr, 0);
  return rules.table.reduce((best, row) => (
    Math.abs(row.cr - target) < Math.abs(best.cr - target) ? row : best
  ));
}

export function proficiencyForCr(cr) {
  return Math.floor((Math.max(finite(cr, 0), 1) + 7) / 4);
}

export function abilityModifier(score) {
  return Math.floor((finite(score, 10) - 10) / 2);
}

/** 일반 등급 체력에 등급 배수를 적용한다. CR 5: 일반 94 → 엘리트 146, 보스 203. */
export function gradeHp(
  base,
  rules,
  grade,
) {
  const { hpMul, hpAdd } = rules.grades[grade] ?? rules.grades.normal;
  return Math.max(1, Math.round(base * hpMul + hpAdd));
}

export function rollInteger(
  min,
  max,
  random = Math.random,
) {
  return min + Math.floor(random() * (max - min + 1));
}

/**
 * 기준값에 성향 배수를 곱하고 직접 보정을 더한다.
 * 적용 순서: 기준표 → 등급·성향 → 직접 보정.
 */
export function finalValue(
  base,
  multiplier,
  adjust,
  minimum = 1,
) {
  return Math.max(minimum, Math.round(finite(base, 0) * finite(multiplier, 1)) + Math.round(finite(adjust, 0)));
}

export function hitDieForSize(size) {
  const configured = globalThis.CONFIG?.DND5E?.actorSizes?.[size]?.hitDie;
  return Number(configured) || SIZE_HIT_DIE[size] || 8;
}

function signed(number) {
  if (!number) return '';
  return number > 0 ? ` + ${number}` : ` - ${Math.abs(number)}`;
}

/**
 * 평균이 목표 체력에 가장 가까운 히트 다이스 공식을 찾는다.
 * 5e 평균은 floor(개수 × 주사위 평균) + 개수 × 건강 보정이다. 예: 93, d8, 건강 +1 → 17d8 + 17.
 */
export function hitPointFormula(
  target,
  die,
  conMod,
) {
  const goal = Math.max(1, Math.round(finite(target, 1)));
  const dieAverage = (die + 1) / 2;
  const average = (count) => Math.floor(count * dieAverage) + count * conMod;
  const perDie = dieAverage + conMod;
  const guess = perDie > 0 ? Math.max(1, Math.round(goal / perDie)) : 1;
  let best = null;
  for (let count = Math.max(1, guess - 3); count <= guess + 3; count += 1) {
    const value = average(count);
    if (value < 1) continue;
    const distance = Math.abs(value - goal);
    if (!best || distance < best.distance) best = { count, value, distance };
  }
  best ??= { count: 1, value: Math.max(1, average(1)) };
  const bonus = best.count * conMod;
  return {
    count: best.count,
    die,
    bonus,
    average: best.value,
    formula: `${best.count}d${die}${signed(bonus)}`,
  };
}

/** 굴림 공식의 평균. NdX와 상수만 센다(이미 숫자로 바뀐 공식을 받는다). */
export function averageFormula(formula) {
  const text = String(formula ?? '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, '');
  if (!text) return 0;
  let total = 0;
  const pattern = /([+-]?)(\d*)d(\d+)|([+-]?)(\d+(?:\.\d+)?)/g;
  let match;
  while ((match = pattern.exec(text))) {
    if (match[3]) {
      const sign = match[1] === '-' ? -1 : 1;
      const count = match[2] === '' ? 1 : Number(match[2]);
      total += sign * count * (Number(match[3]) + 1) / 2;
    } else if (match[5]) {
      total += (match[4] === '-' ? -1 : 1) * Number(match[5]);
    }
  }
  return total;
}

/**
 * 공격 1회 목표 피해에 맞춰 주사위 개수만 바꾼다. 주사위 종류(denomination)는 그대로 둔다.
 * otherAverage는 바꾸지 않는 나머지(능력 보정, 다른 피해 부분)의 평균이다.
 */
export function scaleDiceCount(
  { number, denomination },
  target,
  otherAverage,
) {
  const dieAverage = (finite(denomination, 0) + 1) / 2;
  if (!denomination || !number) return { number, average: otherAverage + (number || 0) * dieAverage };
  const count = Math.max(1, Math.round((finite(target, 0) - finite(otherAverage, 0)) / dieAverage));
  return { number: count, average: otherAverage + count * dieAverage };
}

/** 원본보다 강하게 만드는 복제인지 본다. CR을 올리거나, 같은 CR에서 등급을 올리면 그렇다. */
export function raisesQuickClone(state) {
  const { cr, originalCr } = state;
  if (!Number.isFinite(originalCr) || !Number.isFinite(cr)) return false;
  return cr > originalCr || (cr === originalCr && (state.grade ?? 'normal') !== 'normal');
}

/** 올리는 복제에서는 원본 값 아래로 내려가지 않게 하고, 직접 보정은 그 뒤에 더한다. */
export function floorAtOriginal(
  value,
  original,
  { raises, adjust = 0 },
) {
  if (!raises || !Number.isFinite(original)) return value;
  return Math.max(value, original + Math.round(finite(adjust, 0)));
}

/** 창의 입력 상태로 자동 값과 최종 값을 한 번에 계산한다(미리 보기와 적용이 같은 계산을 쓴다). */
export function computeQuickClone(
  state,
  rules,
) {
  const row = crRow(rules, state.cr);
  const grade = rules.grades[state.grade] ?? rules.grades.normal;
  const temperament = rules.temperaments[state.temperament] ?? rules.temperaments.balanced;
  const adjust = state.adjust ?? {};
  // hpRoll은 「다시 굴리기」로 일반 등급 범위에서 굴린 값이다. 굴리지 않았으면 기준 체력을 쓴다.
  const gradedHp = gradeHp(state.hpRoll ?? row.hp, rules, state.grade);
  const raises = raisesQuickClone(state);
  const standardHp = finalValue(gradedHp, temperament.hp, adjust.hp);
  const hp = Math.max(1, floorAtOriginal(standardHp, state.original?.hp, { raises, adjust: adjust.hp }));
  const standardAc = Math.max(1, row.ac + Math.round(finite(adjust.ac, 0)));
  const ac = Math.max(1, floorAtOriginal(standardAc, state.original?.ac, { raises, adjust: adjust.ac }));
  const gradedDamage = Math.round(row.damage * grade.damage);
  const damage = finalValue(gradedDamage, temperament.damage, adjust.damage);
  // 클래스와 같이 CR 1 이상 보스의 전설 행동 몫은 자기 턴 피해에서 뺀다. 전설 행동이 없는 몬스터는 전부 자기 턴에 쓴다.
  const usesLegendary = Boolean(state.legendary) && state.cr >= 1 && grade.turn < grade.damage;
  const turnShare = usesLegendary ? grade.turn / grade.damage : 1;
  const turnDamage = damage * turnShare;
  const conMod = abilityModifier(state.abilities?.con);
  const die = hitDieForSize(state.size);
  const attacks = Math.max(1, Math.round(finite(state.attacks ?? row.attacks, row.attacks)));
  const standardHit = Math.round(row.hit + grade.hit);
  return {
    row,
    raises,
    keepsHp: hp > standardHp,
    keepsAc: ac > standardAc,
    gradedHp,
    gradedDamage,
    hp,
    hpFormula: hitPointFormula(hp, die, conMod),
    ac,
    attacks,
    damage,
    turnDamage,
    usesLegendary,
    damagePerAttack: turnDamage / attacks,
    damageAdjustPerAttack: Math.round(finite(adjust.damage, 0)) * turnShare / attacks,
    proficiency: proficiencyForCr(state.cr),
    hit: standardHit + Math.round(finite(adjust.hit, 0)),
    hitAdjust: Math.round(finite(adjust.hit, 0)),
    dc: standardHit + 8 + Math.round(finite(adjust.dc, 0)),
    dcAdjust: Math.round(finite(adjust.dc, 0)),
    legres: state.grade === 'boss' && state.cr >= 1 ? row.legres : 0,
  };
}
