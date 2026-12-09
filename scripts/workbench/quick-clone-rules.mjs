// 몬스터 간이 복제(2026-12-09): CR별 기준표, 등급 구간, 성향 배수와 계산.
// 수치 정본: 데이터센터 「몬스터 간이 복제 워크벤치 수치 기준 (5.5)」. 모든 값은 기본값이며 월드 설정으로 바꾼다.

export const CR_VALUES = Object.freeze([
  0, 0.125, 0.25, 0.5,
  ...Array.from({ length: 30 }, (_, index) => index + 1),
]);

// [CR, 체력 최소, 체력 최대, AC, 공격 수, 피해 최소, 피해 최대, 명중(참고), DC(참고)]
const DEFAULT_ROWS = [
  [0, 1, 4, 12, 1, 1, 2, 2, 12],
  [0.125, 5, 10, 12, 1, 4, 5, 4, 11],
  [0.25, 11, 15, 12, 1, 5, 7, 4, 12],
  [0.5, 17, 22, 12, 1, 6, 10, 4, 12],
  [1, 22, 31, 13, 1, 8, 14, 5, 12],
  [2, 36, 52, 13, 1, 10, 18, 5, 12],
  [3, 52, 66, 14, 2, 18, 26, 5, 13],
  [4, 65, 82, 15, 2, 19, 33, 6, 13],
  [5, 84, 105, 15, 2, 22, 39, 7, 15],
  [6, 90, 115, 15, 2, 30, 45, 7, 15],
  [7, 104, 131, 16, 2, 32, 51, 7, 15],
  [8, 112, 138, 16, 2, 37, 60, 7, 15],
  [9, 130, 157, 16, 2, 38, 60, 9, 16],
  [10, 145, 178, 16, 3, 42, 67, 9, 16],
  [11, 161, 200, 17, 3, 45, 78, 9, 17],
  [12, 170, 212, 17, 3, 50, 79, 9, 17],
  [13, 180, 218, 17, 3, 52, 80, 11, 18],
  [14, 190, 230, 17, 3, 54, 82, 10, 18],
  [15, 198, 238, 17, 3, 56, 90, 10, 18],
  [16, 205, 250, 18, 3, 58, 96, 12, 20],
  [17, 215, 262, 19, 3, 60, 96, 13, 20],
  [18, 230, 280, 19, 3, 62, 98, 11, 19],
  [19, 245, 300, 19, 3, 64, 100, 14, 21],
  [20, 290, 336, 20, 3, 66, 108, 14, 21],
  [21, 300, 346, 20, 3, 68, 110, 15, 22],
  [22, 350, 430, 20, 3, 80, 110, 15, 22],
  [23, 370, 450, 20, 3, 82, 112, 15, 23],
  [24, 400, 500, 21, 3, 84, 115, 16, 24],
  [25, 430, 520, 22, 3, 90, 130, 18, 24],
  [26, 460, 550, 22, 3, 95, 135, 17, 23],
  [27, 490, 590, 22, 3, 100, 140, 17, 24],
  [28, 520, 630, 23, 3, 105, 145, 17, 25],
  [29, 560, 680, 23, 3, 110, 150, 18, 25],
  [30, 600, 720, 24, 3, 115, 155, 19, 25],
];

export const TABLE_FIELDS = Object.freeze(['hpMin', 'hpMax', 'ac', 'attacks', 'dmgMin', 'dmgMax', 'hit', 'dc']);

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
    table: DEFAULT_ROWS.map(([cr, hpMin, hpMax, ac, attacks, dmgMin, dmgMax, hit, dc]) => ({
      cr, hpMin, hpMax, ac, attacks, dmgMin, dmgMax, hit, dc,
    })),
    // 범위 안의 위치(%). 일반 아래 1/3, 엘리트 가운데, 보스 위 1/3.
    grades: {
      normal: { from: 0, to: 100 / 3 },
      elite: { from: 100 / 3, to: 200 / 3 },
      boss: { from: 200 / 3, to: 100 },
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
  if (!stored || typeof stored !== 'object') return rules;
  const storedRows = new Map((Array.isArray(stored.table) ? stored.table : [])
    .map((row) => [Number(row?.cr), row]));
  rules.table = rules.table.map((row) => {
    const source = storedRows.get(row.cr);
    if (!source) return row;
    const next = { cr: row.cr };
    for (const field of TABLE_FIELDS) next[field] = finite(source[field], row[field]);
    if (next.hpMax < next.hpMin) [next.hpMin, next.hpMax] = [next.hpMax, next.hpMin];
    if (next.dmgMax < next.dmgMin) [next.dmgMin, next.dmgMax] = [next.dmgMax, next.dmgMin];
    next.attacks = Math.max(1, Math.round(next.attacks));
    return next;
  });
  for (const { key } of GRADES) {
    const source = stored.grades?.[key];
    if (!source) continue;
    const from = Math.min(100, Math.max(0, finite(source.from, rules.grades[key].from)));
    const to = Math.min(100, Math.max(0, finite(source.to, rules.grades[key].to)));
    rules.grades[key] = from <= to ? { from, to } : { from: to, to: from };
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

/** 보스는 원래 CR보다 1 높은 CR을 기본으로 제안한다. */
export function nextCr(cr) {
  const index = CR_VALUES.findIndex((value) => value >= finite(cr, 0));
  if (index < 0) return CR_VALUES.at(-1);
  if (CR_VALUES[index] > cr) return CR_VALUES[index];
  return CR_VALUES[Math.min(index + 1, CR_VALUES.length - 1)];
}

export function proficiencyForCr(cr) {
  return Math.floor((Math.max(finite(cr, 0), 1) + 7) / 4);
}

export function abilityModifier(score) {
  return Math.floor((finite(score, 10) - 10) / 2);
}

/** 등급 구간의 정수 범위. CR 5 체력 84–105 → 일반 84–91, 엘리트 91–98, 보스 98–105. */
export function gradeBand(
  min,
  max,
  rules,
  grade,
) {
  const band = rules.grades[grade] ?? rules.grades.normal;
  const span = max - min;
  const low = Math.round(min + (span * band.from) / 100);
  const high = Math.round(min + (span * band.to) / 100);
  return { min: low, max: Math.max(low, high) };
}

export function rollInteger(
  min,
  max,
  random = Math.random,
) {
  return min + Math.floor(random() * (max - min + 1));
}

/**
 * 등급 구간에서 굴린 값(roll)에 성향 배수를 곱하고 직접 보정을 더한다.
 * 적용 순서: 자동 값 → 등급·성향 → 직접 보정.
 */
export function finalValue(
  roll,
  multiplier,
  adjust,
  minimum = 1,
) {
  return Math.max(minimum, Math.round(finite(roll, 0) * finite(multiplier, 1)) + Math.round(finite(adjust, 0)));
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

/** 창의 입력 상태로 자동 값과 최종 값을 한 번에 계산한다(미리 보기와 적용이 같은 계산을 쓴다). */
export function computeQuickClone(
  state,
  rules,
) {
  const row = crRow(rules, state.cr);
  const temperament = rules.temperaments[state.temperament] ?? rules.temperaments.balanced;
  const hpBand = gradeBand(row.hpMin, row.hpMax, rules, state.grade);
  const damageBand = gradeBand(row.dmgMin, row.dmgMax, rules, state.grade);
  const adjust = state.adjust ?? {};
  const hp = finalValue(state.hpRoll, temperament.hp, adjust.hp);
  const damage = finalValue(state.damageRoll, temperament.damage, adjust.damage);
  const conMod = abilityModifier(state.abilities?.con);
  const die = hitDieForSize(state.size);
  const proficiency = proficiencyForCr(state.cr);
  const mods = Object.fromEntries(Object.entries(state.abilities ?? {}).map(([key, score]) => [key, abilityModifier(score)]));
  const physical = Math.max(mods.str ?? 0, mods.dex ?? 0);
  const mental = Math.max(mods.int ?? 0, mods.wis ?? 0, mods.cha ?? 0);
  const attacks = Math.max(1, Math.round(finite(state.attacks, row.attacks)));
  return {
    row,
    hpBand,
    damageBand,
    hp,
    hpFormula: hitPointFormula(hp, die, conMod),
    ac: Math.max(1, row.ac + Math.round(finite(adjust.ac, 0))),
    attacks,
    damage,
    damagePerAttack: damage / attacks,
    proficiency,
    hit: proficiency + physical + Math.round(finite(adjust.hit, 0)),
    dc: 8 + proficiency + mental + Math.round(finite(adjust.dc, 0)),
  };
}
