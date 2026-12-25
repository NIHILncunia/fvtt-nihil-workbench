// 몬스터 간이 복제 · 피해 맞춤(2026-12-09): 공격 1회 목표 피해에 맞춰 무기 주사위 개수만 바꾼다.
// 주사위 종류는 그대로 둔다. 목표 = 피해/라운드 ÷ 공격 수.
import { abilityModifier, averageFormula, floorAtOriginal, scaleDiceCount } from './quick-clone-rules.mjs';

function values(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return collection;
  if (typeof collection.values === 'function') return Array.from(collection.values());
  return Object.values(collection);
}

function labelAverage(activity) {
  const labels = activity?.labels?.damage ?? activity?.labels?.damages ?? [];
  const formulas = (Array.isArray(labels) ? labels : []).map((label) => label?.formula ?? '').filter(Boolean);
  return { formula: formulas.join(' + '), average: formulas.reduce((sum, formula) => sum + averageFormula(formula), 0) };
}

/** 바꿀 피해 부분: 무기 기본 피해(base) 또는 활동의 첫 피해 부분. 직접 입력 공식이면 바꾸지 않는다. */
function mainDamagePart(
  item,
  activity,
) {
  const itemSource = item?._source?.system ?? item?.system ?? {};
  const base = itemSource.damage?.base;
  const usesBase = activity?.damage?.includeBase !== false
    && (item?.system?.offersBaseDamage ?? Boolean(base))
    && Boolean(base?.denomination && base?.number);
  if (usesBase) {
    if (base.custom?.enabled) return null;
    return {
      where: 'base',
      index: 0,
      number: Number(base.number),
      denomination: Number(base.denomination),
      includesMod: item?.type === 'weapon',
    };
  }
  const activitySource = itemSource.activities?.[activity?.id] ?? activity?._source ?? activity ?? {};
  const part = (activitySource.damage?.parts ?? [])[0];
  if (!part || part.custom?.enabled || !part.number || !part.denomination) return null;
  return {
    where: 'part',
    index: 0,
    number: Number(part.number),
    denomination: Number(part.denomination),
    includesMod: /@mod\b/.test(String(part.bonus ?? '')),
  };
}

/** 액터의 공격 활동 중 피해 주사위를 맞출 수 있는 것. 같은 무기 기본 피해를 쓰는 활동은 하나로 센다. */
export function attackDamageEntries(actor) {
  const entries = [];
  const seen = new Set();
  for (const item of values(actor?.items)) {
    // 주문 아이템은 주문 레벨·소마법 성장으로 피해가 정해지므로 맞추지 않는다. 무기와 몬스터 공격 특성만 맞춘다.
    if (item?.type === 'spell') continue;
    for (const activity of values(item?.system?.activities)) {
      if (activity?.type !== 'attack') continue;
      const main = mainDamagePart(item, activity);
      if (!main) continue;
      const key = main.where === 'base' ? `${item.id}:base` : `${item.id}:${activity.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const { formula, average } = labelAverage(activity);
      if (!formula) continue;
      const ability = activity.ability ?? null;
      entries.push({
        key,
        itemId: item.id,
        activityId: activity.id,
        name: main.where === 'base' || !activity.name || item.name === activity.name ? item.name : `${item.name} · ${activity.name}`,
        ability,
        mod: ability ? Number(actor?.system?.abilities?.[ability]?.mod ?? 0) : 0,
        formula,
        average,
        main,
      });
    }
  }
  return entries;
}

/**
 * 새 능력치로 바뀌는 보정까지 넣어 공격 1회 목표에 맞춘 주사위 개수를 구한다.
 * raises면 keepKeys에 든 원본 공격(없으면 전부)은 원래 피해보다 낮추지 않는다. adjust는 공격 1회 몫의 직접 보정이다.
 */
export function planDamageScaling(
  entries,
  { abilities = null, target, raises = false, adjust = 0, keepKeys = null },
) {
  return entries.map((entry) => {
    const newMod = entry.ability && abilities?.[entry.ability] !== undefined
      ? abilityModifier(abilities[entry.ability])
      : entry.mod;
    const current = entry.average + (entry.main.includesMod ? newMod - entry.mod : 0);
    const dieAverage = (entry.main.denomination + 1) / 2;
    const other = current - entry.main.number * dieAverage;
    const keeps = raises && (!keepKeys || keepKeys.has(entry.key)) && current + adjust > target;
    const scaled = scaleDiceCount(entry.main, keeps ? current + adjust : target, other);
    return {
      ...entry,
      current,
      keeps,
      number: scaled.number,
      projected: scaled.average,
      dice: `${scaled.number}d${entry.main.denomination}`,
      fromDice: `${entry.main.number}d${entry.main.denomination}`,
    };
  });
}

/** 복제본 아이템에 넣을 갱신 자료. 아이템마다 하나로 묶는다. */
export function damageItemUpdates(
  actor,
  plans,
) {
  const updates = new Map();
  for (const plan of plans) {
    const item = actor?.items?.get?.(plan.itemId);
    if (!item || plan.number === plan.main.number) continue;
    const update = updates.get(item.id) ?? { _id: item.id };
    if (plan.main.where === 'base') {
      update['system.damage.base.number'] = plan.number;
    } else {
      const source = item._source?.system?.activities?.[plan.activityId]?.damage?.parts ?? [];
      const parts = source.map((part) => ({ ...part }));
      if (!parts[plan.main.index]) continue;
      parts[plan.main.index].number = plan.number;
      update[`system.activities.${plan.activityId}.damage.parts`] = parts;
    }
    updates.set(item.id, update);
  }
  return Array.from(updates.values());
}

/**
 * 만든 복제본의 공격 피해를 맞춘다. 복제본은 새 능력치로 준비돼 있으므로 다시 읽어 계산한다.
 * enabledKeys에 든 공격만 바꾼다.
 */
export async function applyDamageScaling(
  clone,
  { target, enabledKeys, raises = false, adjust = 0, keepKeys = null },
) {
  const entries = attackDamageEntries(clone).filter((entry) => enabledKeys.has(entry.key));
  const plans = planDamageScaling(entries, { target, raises, adjust, keepKeys });
  const updates = damageItemUpdates(clone, plans);
  if (updates.length) await clone.updateEmbeddedDocuments('Item', updates);
  return plans;
}

/** 원본 활동의 명중과 DC. 읽을 수 없으면 null이다. */
function originalChecks(
  original,
  itemId,
  activityId,
) {
  const item = values(original?.items).find((entry) => entry.id === itemId);
  const activity = values(item?.system?.activities).find((entry) => entry.id === activityId);
  const number = (value) => {
    const parsed = Number.parseInt(String(value ?? '').replace(/\s+/g, ''), 10);
    return Number.isFinite(parsed) ? parsed : null;
  };
  if (activity?.type === 'cast') {
    return { hit: number(activity.spell?.challenge?.attack), dc: number(activity.spell?.challenge?.save) };
  }
  return { hit: number(activity?.labels?.toHit), dc: number(activity?.save?.dc?.value) };
}

/** 원본 명중·DC가 기준보다 높아 그대로 두는 활동 수(미리 보기용). */
export function countKeptChecks(
  actor,
  computed,
) {
  if (!computed.raises) return 0;
  let count = 0;
  for (const item of values(actor?.items)) {
    if (!['weapon', 'feat'].includes(item?.type)) continue;
    for (const activity of values(item?.system?.activities)) {
      const kept = originalChecks(actor, item.id, activity.id);
      const checksHit = activity.type === 'attack' || (activity.type === 'cast' && activity.spell?.challenge?.override);
      const checksDc = activity.type === 'save' || (activity.type === 'cast' && activity.spell?.challenge?.override);
      if ((checksHit && kept.hit !== null && kept.hit + computed.hitAdjust > computed.hit)
        || (checksDc && kept.dc !== null && kept.dc + computed.dcAdjust > computed.dc)) count += 1;
    }
  }
  return count;
}

/**
 * 명중과 내성 DC를 기준값으로 고정한다. 몬스터 클래스와 같이 활동에 고정 수치를 넣는다.
 * 올리는 복제(raises)에서는 활동마다 원본(original) 값보다 낮추지 않는다.
 * 무기와 몬스터 특성만 바꾼다. 주문은 액터의 주문 보너스로 맞추고, 물약 같은 장비의 DC는 그대로 둔다.
 */
export function checkItemUpdates(
  actor,
  { hit: standardHit, dc: standardDc, raises = false, hitAdjust = 0, dcAdjust = 0 },
  original = null,
) {
  const updates = [];
  for (const item of values(actor?.items)) {
    if (!['weapon', 'feat'].includes(item?.type)) continue;
    const update = {};
    for (const activity of values(item?.system?.activities)) {
      const path = `system.activities.${activity.id}`;
      const kept = raises ? originalChecks(original, item.id, activity.id) : {};
      const hit = floorAtOriginal(standardHit, kept.hit, { raises, adjust: hitAdjust });
      const dc = floorAtOriginal(standardDc, kept.dc, { raises, adjust: dcAdjust });
      if (activity.type === 'attack') {
        update[`${path}.attack.flat`] = true;
        update[`${path}.attack.bonus`] = String(hit);
      } else if (activity.type === 'save') {
        update[`${path}.save.dc.calculation`] = '';
        update[`${path}.save.dc.formula`] = String(dc);
      } else if (activity.type === 'cast' && activity.spell?.challenge?.override) {
        update[`${path}.spell.challenge.attack`] = hit;
        update[`${path}.spell.challenge.save`] = dc;
      }
    }
    if (Object.keys(update).length) updates.push({ _id: item.id, ...update });
  }
  return updates;
}
