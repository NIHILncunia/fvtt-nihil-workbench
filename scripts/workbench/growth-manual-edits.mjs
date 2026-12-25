const MODULE = 'ncoc-rule-data';
const SCOPE = 'luxterraNpcGrowth';
const EDITABLE = new Set(['feature', 'srd-spell', 'weapon']);

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function appendDiff(changes, path, before, after) {
  if (same(before, after)) return;
  if (before && after && typeof before === 'object' && typeof after === 'object'
    && !Array.isArray(before) && !Array.isArray(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (key === 'spent' || key === '_stats') continue;
      appendDiff(changes, `${path}.${key}`, before[key], after[key]);
    }
    return;
  }
  changes.push(after === undefined ? { path, remove: true } : { path, value: structuredClone(after) });
}

function splitDescription(html) {
  const value = String(html ?? '');
  const match = value.match(/^\s*<p[^>]*>\s*<em[^>]*>[\s\S]*?<\/em>\s*<\/p>/i);
  return { flavor: match?.[0] ?? '', rules: match ? value.slice(match[0].length) : value };
}

export function growthItemEditSnapshot(item) {
  const source = item?.toObject?.();
  if (!EDITABLE.has(source?.flags?.[MODULE]?.[SCOPE]?.type)) return null;
  return source;
}

// Store only deliberately changed fields. Generated CR-dependent values outside
// those fields will continue to be calculated by NCOC when the creature grows.
export function growthManualEditUpdate(item, before) {
  if (!before) return {};
  const after = growthItemEditSnapshot(item);
  if (!after) return {};
  const changes = [];
  for (const key of ['name', 'img']) appendDiff(changes, key, before[key], after[key]);
  const oldDescription = splitDescription(before.system?.description?.value);
  const newDescription = splitDescription(after.system?.description?.value);
  for (const key of ['flavor', 'rules']) appendDiff(changes, `description.${key}`, oldDescription[key], newDescription[key]);
  for (const key of ['activities', 'damage', 'type']) {
    appendDiff(changes, `system.${key}`, before.system?.[key], after.system?.[key]);
  }
  for (const key of ['max', 'recovery']) appendDiff(changes, `system.uses.${key}`, before.system?.uses?.[key], after.system?.uses?.[key]);
  const oldEffects = Object.fromEntries((before.effects ?? []).map(e => [e._id, e]));
  const newEffects = Object.fromEntries((after.effects ?? []).map(e => [e._id, e]));
  appendDiff(changes, 'effects', oldEffects, newEffects);
  if (!changes.length) return {};
  // 성장 자료는 룰 데이터 모듈의 여러 컴펜디움(클래스 피쳐·주문·아이템 등)에 나뉘어 있다.
  const flag = item.pack?.startsWith(`${MODULE}.`) && !item.actor ? 'workbenchEdits' : 'workbenchLocalEdits';
  const prior = after.flags?.[MODULE]?.[flag] ?? [];
  const next = [...prior];
  for (const change of changes) {
    // An edit to a whole map/array supersedes children that were previously
    // edited, but a leaf change must remain after a prior parent replacement.
    for (let index = next.length - 1; index >= 0; index--) {
      if (next[index].path === change.path || next[index].path.startsWith(`${change.path}.`)) next.splice(index, 1);
    }
    next.push(change);
  }
  return { [`flags.${MODULE}.${flag}`]: next };
}

export async function rememberGrowthManualEdit(item, before) {
  const update = growthManualEditUpdate(item, before);
  if (!Object.keys(update).length) return;
  const saved = await item.update(update);
  if (!saved) throw new Error('성장 편집 설정을 저장하지 못했습니다.');
}
