import { isWorkbenchUser } from '../shared/workbench-access.mjs';
import {
  isManagedModuleSource,
  packTypeLabel,
  WORKBENCH_MODULE_ID,
} from './module-manifest.mjs';
const MODULE_ID = WORKBENCH_MODULE_ID;
const EDITOR_TYPES = new Set(['Actor', 'Item']);
const AUTHORS = new Set(['rDepyiOStMqbIYMg', 'rXB1GcSui4mDsgAn']);

function moduleSource(module) {
  if (!module) return null;
  return typeof module.toObject === 'function' ? module.toObject() : module;
}

// The workbench module plus modules this workbench (or Foundry's module maker) created.
export function workbenchModuleIds() {
  const ids = [];
  for (const module of globalThis.game?.modules?.values?.() ?? []) {
    const source = moduleSource(module);
    const id = module.id ?? source?.id;
    if (id === MODULE_ID || id === 'ncoc-rule-data' || isManagedModuleSource(source)) ids.push(id);
  }
  if (globalThis.game?.modules?.get?.(MODULE_ID) && !ids.includes(MODULE_ID)) ids.unshift(MODULE_ID);
  return ids.sort((left, right) => (left === MODULE_ID ? -1 : right === MODULE_ID ? 1 : left.localeCompare(right)));
}

export function modulePackChoices(moduleId = MODULE_ID, { allTypes = false } = {}) {
  const concepts = new Map();
  const visit = (
    folders,
    parents = [],
  ) => {
    for (const folder of folders ?? []) {
      const names = [...parents, folder.name];
      for (const name of folder.packs ?? [])
        concepts.set(
          `${moduleId}.${name}`,
          names.join(' / '),
        );
      visit(
        folder.folders,
        names,
      );
    }
  };
  const module = globalThis.game?.modules?.get?.(moduleId);
  visit(module?.packFolders);
  const fallback = moduleId === MODULE_ID ? 'NCM' : '(폴더 없음)';
  return Array.from(globalThis.game?.packs?.values?.() ?? [])
    .filter(
      (pack) =>
        pack.collection?.startsWith(`${moduleId}.`) &&
        (allTypes || EDITOR_TYPES.has(pack.documentName)) &&
        pack.visible !== false &&
        (!pack.metadata?.system ||
          pack.metadata.system === globalThis.game?.system?.id),
    )
    .map((pack) => ({
      id: pack.collection,
      name: pack.title ?? pack.metadata?.label ?? pack.collection,
      concept: concepts.get(pack.collection) ?? fallback,
      documentName: pack.documentName,
      typeLabel: packTypeLabel(pack.documentName),
      locked: pack.locked,
    }));
}

function packModuleId(packId) {
  const id = String(packId ?? '').split('.')[0];
  return workbenchModuleIds().includes(id) ? id : null;
}

export function requireModulePack(
  packId,
  documentName,
  { write = false, allowLocked = false, allTypes = false } = {},
) {
  const pack = globalThis.game?.packs?.get?.(packId);
  if (
    !pack ||
    !packModuleId(packId) ||
    !modulePackChoices(packModuleId(packId), { allTypes }).some((choice) => choice.id === packId) ||
    pack.documentName !== documentName
  ) {
    throw new Error('이 모듈의 지원되는 컴펜디움을 다시 선택하십시오.');
  }
  if (
    write &&
    (!(AUTHORS.has(globalThis.game?.user?.id) || isWorkbenchUser()) ||
      pack.testUserPermission?.(
        globalThis.game.user,
        'OWNER',
      ) === false)
  )
    throw new Error('컴펜디움을 편집할 권한이 없습니다. 입력을 보존했습니다.');
  if (write && pack.locked && !allowLocked)
    throw new Error(
      '컴펜디움이 잠겨 있습니다. 편집 잠금을 풀고 다시 저장하십시오. 입력을 보존했습니다.',
    );
  return pack;
}

export function rootDocument(document) {
  let root = document;
  while (root?.parent) root = root.parent;
  return root;
}

export function requirePackDocument(document) {
  const root = rootDocument(document);
  const folder = root?.documentName === 'Folder';
  const type = folder
    ? globalThis.game?.packs?.get?.(root.pack)?.documentName
    : root.documentName;
  const pack = requireModulePack(
    root.pack,
    type,
    { write: true },
  );
  if ((folder ? pack.folders : pack).get?.(root.id) !== root)
    throw new Error(
      '컴펜디움 문서가 삭제되었거나 바뀌었습니다. 다시 열어 최신 값을 확인하십시오. 입력을 보존했습니다.',
    );
  if (
    document !== root &&
    root.items?.get?.(document.id) !== document &&
    root.effects?.get?.(document.id) !== document
  ) {
    throw new Error(
      '소유 문서가 삭제되었거나 바뀌었습니다. 입력을 보존했습니다.',
    );
  }
  return pack;
}

export function packEditAllowed(
  packId,
  documentName,
  options = {},
) {
  try {
    requireModulePack(
      packId,
      documentName,
      { ...options, write: true },
    );
    return true;
  } catch {
    return false;
  }
}

export async function loadPackDocuments(pack) {
  const index = await pack.getIndex();
  const ids = Array.from(index.values()).map((entry) => entry._id ?? entry.id);
  const missing = ids.filter((id) => !pack.get(id));
  if (missing.length) await pack.getDocuments({ _id__in: missing });
  return ids.map((id) => pack.get(id)).filter(Boolean);
}

export async function createPackDocument(
  packId,
  documentName,
  source,
  options = {},
) {
  const pack = requireModulePack(
    packId,
    documentName,
    { write: true },
  );
  if (!String(source.name ?? '').trim())
    throw new Error('이름을 입력하십시오.');
  const created = await pack.documentClass.create(
    { ...source, name: source.name.trim() },
    { ...options, pack: pack.collection },
  );
  if (!created)
    throw new Error('컴펜디움 등록이 취소되었습니다. 입력을 보존했습니다.');
  if (created.pack !== pack.collection)
    throw new Error('등록 결과의 컴펜디움이 일치하지 않습니다.');
  return created;
}

export async function deletePackDocument(
  packId,
  documentName,
  id,
) {
  const pack = requireModulePack(
    packId,
    documentName,
    { write: true },
  );
  const document = await pack.getDocument(id);
  if (!document) throw new Error('항목이 이미 삭제되었습니다. 목록을 다시 확인하십시오.');
  await pack.documentClass.deleteDocuments(
    [id],
    { pack: pack.collection },
  );
  return document;
}

export function copyName(
  name,
  existingNames,
) {
  const base = `${String(name ?? '').trim()} (사본)`;
  const used = new Set(existingNames);
  if (!used.has(base)) return base;
  let index = 2;
  while (used.has(`${base} ${index}`)) index += 1;
  return `${base} ${index}`;
}

export async function duplicatePackDocument(
  packId,
  documentName,
  id,
) {
  const pack = requireModulePack(
    packId,
    documentName,
    { write: true },
  );
  const document = await pack.getDocument(id);
  if (!document) throw new Error('항목이 삭제되었습니다. 목록을 다시 확인하십시오.');
  const index = await pack.getIndex();
  const source = document.toObject();
  delete source._id;
  delete source._stats;
  source.name = copyName(
    source.name,
    Array.from(index.values()).map((entry) => entry.name),
  );
  return createPackDocument(
    packId,
    documentName,
    source,
  );
}
