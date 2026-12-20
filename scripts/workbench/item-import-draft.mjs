import { damagePartFromFormula, formatDamagePartFormula } from './item-adapter.mjs';
import { prepareItemCopy } from '../shared/item-copy-adapter.mjs';
import { createPackDocument, requireModulePack } from './compendium-adapter.mjs';

export const draftActivities = source => Object.entries(source?.system?.activities ?? {});

export function draftDamageFormula(part) {
  return part?.custom?.enabled ? part.custom.formula ?? '' : formatDamagePartFormula(part);
}

export function damageRows(source, activityId) {
  const activity = source?.system?.activities?.[activityId];
  if (!activity?.damage) return [];
  const rows = (activity.damage.parts ?? []).map((part, index) => ({ part, index: String(index), label: index || activity.damage.includeBase ? '추가 피해' : '기본 피해' }));
  if (activity.damage.includeBase && source.system.damage?.base) {
    rows.unshift({ part: source.system.damage.base, index: 'base', label: '무기 기본 피해' });
  }
  return rows.map(({ part, ...row }) => ({ ...row, formula: draftDamageFormula(part), types: [...(part.types ?? [])] }));
}

export function changeDraftDamage(source, activityId, index, { formula, types }) {
  const activity = source.system.activities[activityId];
  const part = index === 'base' ? source.system.damage.base : activity.damage.parts[Number(index)];
  if (formula !== undefined) {
    const parsed = damagePartFromFormula(formula, part.types);
    Object.assign(part, parsed, { custom: { ...part.custom, ...parsed.custom } });
  }
  if (types !== undefined) part.types = types;
}

export function removeDraftEffect(source, id) {
  source.effects = (source.effects ?? []).filter(effect => effect._id !== id);
  for (const [, activity] of draftActivities(source)) {
    if (activity.effects) activity.effects = activity.effects.filter(reference => reference._id !== id);
  }
}

export function addDraftEffects(source, original, template, activityId) {
  const effects = template.toObject().effects ?? [];
  if (!effects.length) throw new Error('이 항목에는 복사할 활성 효과가 없습니다.');
  const activity = source.system?.activities?.[activityId];
  if (effects.some(effect => !effect.transfer) && !Array.isArray(activity?.effects)) throw new Error('활동 적용 효과를 연결할 액티비티를 선택하십시오.');
  if (activity?.type !== 'enchant' && effects.some(effect => effect.type === 'enchantment' || effect.flags?.dnd5e?.type === 'enchantment')) throw new Error('부여 마법 효과는 부여 마법 액티비티에서 구성하십시오.');
  source.effects ??= [];
  for (const raw of effects) {
    const effect = structuredClone(raw);
    effect._id = foundry.utils.randomID();
    effect.origin = original.uuid;
    source.effects.push(effect);
    if (!effect.transfer) (activity.effects ??= []).push({ _id: effect._id });
  }
}

export function draftPreview(actor, source, activityId) {
  const raw = source?.system?.activities?.[activityId];
  if (!raw) return { hit: '—', damage: '—' };
  try {
    const data = structuredClone(source);
    // A temporary document uses the target's roll data without creating an owned item.
    data._id = foundry.utils.randomID();
    const temporary = new CONFIG.Item.documentClass(data, { parent: actor });
    temporary.prepareData();
    temporary.prepareFinalAttributes?.();
    const activity = temporary.system.activities.get(activityId);
    const attack = activity.getAttackData?.();
    const hit = attack ? activity.labels?.toHit ?? new Roll(attack.parts.join(' + ') || '0', attack.data).formula : '—';
    let baseHit = '—';
    if (attack && activity.attack) {
      activity.attack.flat = false;
      activity.attack.bonus = '';
      const base = activity.getAttackData();
      const roll = new Roll(base.parts.join(' + ') || '0', base.data);
      const value = roll.isDeterministic ? Roll.safeEval(roll.formula) : roll.formula;
      baseHit = typeof value === 'number' && value >= 0 ? `+${value}` : String(value);
    }
    const rolls = activity.getDamageConfig?.()?.rolls ?? [];
    const damage = rolls.map(roll => {
      const formula = new Roll(roll.parts.join(' + '), roll.data).formula;
      const types = roll.options.types?.map(type => CONFIG.DND5E.damageTypes?.[type]?.label ?? type).join(', ');
      return types ? `${formula} ${types}` : formula;
    }).join(' / ');
    if (rolls.length || !raw.damage) return { hit, baseHit, damage: damage || '—' };
  } catch { /* incomplete formulas remain editable */ }
  return {
    hit: raw.attack?.flat ? raw.attack.bonus || '0' : raw.attack ? `자동 계산 ${raw.attack.bonus || ''}` : '—',
    damage: damageRows(source, activityId).map(row => row.formula).filter(Boolean).join(' / ') || '—',
  };
}

export function validateDraft(source) {
  if (!String(source.name ?? '').trim()) throw new Error('아이템 이름을 입력하십시오.');
  for (const [id, activity] of draftActivities(source)) {
    const formulas = damageRows(source, id).map(row => row.formula);
    if (activity.attack?.bonus) formulas.push(activity.attack.bonus);
    for (const formula of formulas.filter(Boolean)) {
      if (globalThis.Roll?.validate && !Roll.validate(formula)) throw new Error(`잘못된 굴림식: ${formula}`);
    }
  }
}

export async function saveDraftToLibrary(item, draft, { name, folder = null, pack = null, unlock = false }) {
  const source = await prepareItemCopy(item, { draft, pack });
  source.name = name.trim();
  source.folder = folder || null;
  validateDraft(source);
  const options = { keepId: true, keepEmbeddedIds: true };
  if (!pack) return globalThis.Item.create(source, options);
  const destination = requireModulePack(pack, 'Item', { write: true, allowLocked: unlock });
  const wasLocked = destination.locked;
  if (wasLocked) await destination.configure({ locked: false });
  try {
    return await createPackDocument(pack, 'Item', source, options);
  } finally {
    if (wasLocked) await destination.configure({ locked: true });
  }
}

export async function applyOwnedDraft(item, baseline, draft) {
  validateDraft(draft);
  if (item.isOwner === false || (item.parent?.items && item.parent.items.get(item.id) !== item)) throw new Error('원본 아이템이 삭제되었거나 수정 권한이 없습니다.');
  const current = item.toObject();
  // Do not overwrite someone else's concurrent edits to the selected document.
  if (JSON.stringify(current) !== JSON.stringify(baseline)) throw new Error('원본 아이템이 변경되었습니다. 다시 선택하여 최신 데이터를 불러오십시오.');
  const patch = foundry.utils.diffObject(baseline, draft);
  if (!Object.keys(patch).length) return item;
  const previousIds = new Set((baseline.effects ?? []).map(effect => effect._id));
  const nextIds = new Set((draft.effects ?? []).map(effect => effect._id));
  const removed = [...previousIds].filter(id => !nextIds.has(id));
  const added = [...nextIds].filter(id => !previousIds.has(id));
  const previousEffects = new Map((baseline.effects ?? []).map(effect => [effect._id, effect]));
  const effectChanges = (draft.effects ?? []).some(effect => JSON.stringify(effect) !== JSON.stringify(previousEffects.get(effect._id)));
  const needsUpdate = effectChanges || Object.keys(patch).some(key => key !== 'effects');
  try {
    // Foundry merges embedded effects from Item.update; omitted IDs are not deleted.
    if (needsUpdate) {
      const updated = await item.update(patch, { keepEmbeddedIds: true });
      if (!updated) throw new Error('아이템 수정이 취소되었습니다.');
    }
    if (removed.length) await item.deleteEmbeddedDocuments('ActiveEffect', removed);
    if (removed.some(id => item.effects.has(id)) || added.some(id => !item.effects.has(id))) {
      throw new Error('활성 효과 수정 결과가 입력과 일치하지 않습니다.');
    }
    return item;
  } catch (error) {
    const rollback = foundry.utils.diffObject(draft, baseline);
    if (patch.effects) rollback.effects = baseline.effects;
    try {
      await item.update(rollback, { keepEmbeddedIds: true });
      const remaining = added.filter(id => item.effects.has(id));
      if (remaining.length) await item.deleteEmbeddedDocuments('ActiveEffect', remaining);
    } catch (rollbackError) {
      throw new Error(`${error.message} 복구 실패: ${rollbackError.message}`);
    }
    throw error;
  }
}
