// Module manifest drafts for the compendium workbench.
// Pure helpers: no Foundry globals except where a caller passes them in.

export const WORKBENCH_MODULE_ID = 'nihil-compendium-module';
export const MAX_FOLDER_DEPTH = 3;

export const PACK_TYPES = [
  { value: 'Actor', label: '액터' },
  { value: 'Item', label: '아이템' },
  { value: 'JournalEntry', label: '저널' },
  { value: 'RollTable', label: '굴림표' },
  { value: 'Macro', label: '매크로' },
  { value: 'Scene', label: '장면' },
  { value: 'Playlist', label: '재생목록' },
  { value: 'Cards', label: '카드' },
  { value: 'Adventure', label: '어드벤처' },
];

const PACK_TYPE_SET = new Set(PACK_TYPES.map((type) => type.value));
const SYSTEM_PACK_TYPES = new Set(['Actor', 'Item', 'Adventure']);
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

export function packTypeLabel(type) {
  return PACK_TYPES.find((entry) => entry.value === type)?.label ?? type;
}

export function isManagedModuleSource(source) {
  const flags = source?.flags ?? {};
  return flags[WORKBENCH_MODULE_ID]?.managed === true || flags.canUpload === true;
}

// The workbench module itself is built from the repository, so only its entries are editable here.
export function canEditModuleManifest(source) {
  return Boolean(source) && source.id !== WORKBENCH_MODULE_ID && isManagedModuleSource(source);
}

export function slugifyModuleId(text) {
  return String(text ?? '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

let keySeed = 0;
function nextKey(prefix) {
  keySeed += 1;
  return `${prefix}${keySeed.toString(36)}`;
}

export function folderRowsFromTree(packFolders) {
  const rows = [];
  const packFolder = new Map();
  const visit = (
    folders,
    parentKey,
  ) => {
    for (const folder of folders ?? []) {
      const key = nextKey('f');
      rows.push({
        key,
        name: String(folder.name ?? ''),
        parentKey,
        color: folder.color ?? '',
        sorting: folder.sorting === 'm' ? 'm' : 'a',
      });
      for (const name of folder.packs ?? []) {
        if (!packFolder.has(name)) packFolder.set(
          name,
          key,
        );
      }
      visit(
        folder.folders,
        key,
      );
    }
  };
  visit(
    packFolders,
    '',
  );
  return { rows, packFolder };
}

export function folderDepth(
  rows,
  key,
) {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  let depth = 0;
  const seen = new Set();
  let current = byKey.get(key);
  while (current) {
    if (seen.has(current.key)) return Infinity;
    seen.add(current.key);
    depth += 1;
    current = current.parentKey ? byKey.get(current.parentKey) : null;
  }
  return depth;
}

export function folderPathLabel(
  rows,
  key,
) {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const names = [];
  const seen = new Set();
  let current = byKey.get(key);
  while (current && !seen.has(current.key)) {
    seen.add(current.key);
    names.unshift(current.name || '(이름 없음)');
    current = current.parentKey ? byKey.get(current.parentKey) : null;
  }
  return names.join(' / ');
}

export function folderTreeFromRows(
  rows,
  packs,
) {
  const build = (parentKey) =>
    rows
      .filter((row) => (row.parentKey || '') === parentKey)
      .map((row) => {
        const folder = {
          name: row.name.trim(),
          sorting: row.sorting === 'm' ? 'm' : 'a',
          packs: packs
            .filter((pack) => pack.folderKey === row.key)
            .map((pack) => pack.name),
          folders: build(row.key),
        };
        if (row.color) folder.color = row.color;
        return folder;
      });
  return build('');
}

function authorNames(authors) {
  return (authors ?? [])
    .map((author) => (typeof author === 'string' ? author : author?.name))
    .filter(Boolean);
}

function relationshipList(list) {
  return Array.from(list ?? []);
}

export function moduleDraftFromSource(
  source,
  { systemId = 'dnd5e' } = {},
) {
  const { rows, packFolder } = folderRowsFromTree(source.packFolders);
  const systems = relationshipList(source.relationships?.systems);
  const system = systems[0];
  return {
    id: source.id,
    isNew: false,
    title: source.title ?? '',
    description: source.description ?? '',
    version: source.version ?? '',
    authors: authorNames(source.authors).join(', '),
    compatibility: {
      minimum: String(source.compatibility?.minimum ?? ''),
      verified: String(source.compatibility?.verified ?? ''),
      maximum: String(source.compatibility?.maximum ?? ''),
    },
    system: {
      enabled: Boolean(system),
      id: system?.id ?? systemId,
      minimum: String(system?.compatibility?.minimum ?? ''),
      verified: String(system?.compatibility?.verified ?? ''),
    },
    requires: relationshipList(source.relationships?.requires)
      .map((entry) => entry.id)
      .filter(Boolean)
      .join(', '),
    folders: rows,
    packs: relationshipList(source.packs).map((pack) => ({
      key: nextKey('p'),
      name: pack.name,
      label: pack.label ?? pack.name,
      type: pack.type,
      folderKey: packFolder.get(pack.name) ?? '',
      existing: true,
    })),
  };
}

export function newModuleDraft({
  systemId = 'dnd5e',
  systemVersion = '',
  coreGeneration = '13',
  author = '',
} = {}) {
  return {
    id: '',
    isNew: true,
    title: '',
    description: '',
    version: '1.0.0',
    authors: author,
    compatibility: {
      minimum: String(coreGeneration),
      verified: String(coreGeneration),
      maximum: '',
    },
    system: {
      enabled: Boolean(systemId),
      id: systemId,
      minimum: systemVersion,
      verified: systemVersion,
    },
    requires: '',
    folders: [],
    packs: [],
  };
}

export function addFolderRow(
  draft,
  parentKey = '',
) {
  const row = { key: nextKey('f'), name: '새 폴더', parentKey, color: '', sorting: 'a' };
  draft.folders.push(row);
  return row;
}

export function removeFolderRow(
  draft,
  key,
) {
  const removed = new Set([key]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const row of draft.folders) {
      if (!removed.has(row.key) && removed.has(row.parentKey)) {
        removed.add(row.key);
        grew = true;
      }
    }
  }
  draft.folders = draft.folders.filter((row) => !removed.has(row.key));
  for (const pack of draft.packs) if (removed.has(pack.folderKey)) pack.folderKey = '';
}

export function addPackRow(
  draft,
  type = 'Actor',
) {
  const used = new Set(draft.packs.map((pack) => pack.name));
  let index = draft.packs.length + 1;
  while (used.has(`pack-${index}`)) index += 1;
  const row = {
    key: nextKey('p'),
    name: `pack-${index}`,
    label: '새 컴펜디움',
    type,
    folderKey: '',
    existing: false,
  };
  draft.packs.push(row);
  return row;
}

export function removePackRow(
  draft,
  key,
) {
  draft.packs = draft.packs.filter((pack) => pack.key !== key);
}

export function validateModuleDraft(
  draft,
  { existingIds = [] } = {},
) {
  const errors = [];
  if (!ID_PATTERN.test(draft.id ?? ''))
    errors.push('모듈 ID는 영문 소문자·숫자·하이픈(-)만 쓸 수 있습니다.');
  else if (draft.isNew && existingIds.includes(draft.id))
    errors.push(`이미 있는 모듈 ID입니다: ${draft.id}`);
  else if (draft.id === WORKBENCH_MODULE_ID)
    errors.push('워크벤치 모듈 자체는 여기서 바꿀 수 없습니다.');
  if (!String(draft.title ?? '').trim()) errors.push('모듈 제목을 입력하십시오.');
  if (!String(draft.version ?? '').trim()) errors.push('버전을 입력하십시오.');
  const names = new Set();
  for (const pack of draft.packs) {
    if (!NAME_PATTERN.test(pack.name ?? ''))
      errors.push(`팩 이름 「${pack.name}」은 영문 소문자·숫자·하이픈·밑줄만 쓸 수 있습니다.`);
    else if (names.has(pack.name)) errors.push(`팩 이름이 겹칩니다: ${pack.name}`);
    names.add(pack.name);
    if (!String(pack.label ?? '').trim()) errors.push(`팩 「${pack.name}」의 표시 이름을 입력하십시오.`);
    if (!PACK_TYPE_SET.has(pack.type)) errors.push(`팩 「${pack.name}」의 문서 종류가 올바르지 않습니다.`);
  }
  const keys = new Set(draft.folders.map((row) => row.key));
  for (const row of draft.folders) {
    if (!String(row.name ?? '').trim()) errors.push('이름이 빈 폴더가 있습니다.');
    if (row.parentKey && !keys.has(row.parentKey)) errors.push(`폴더 「${row.name}」의 상위 폴더가 없습니다.`);
    const depth = folderDepth(
      draft.folders,
      row.key,
    );
    if (depth === Infinity) errors.push(`폴더 「${row.name}」이 자기 자신 아래에 들어가 있습니다.`);
    else if (depth > MAX_FOLDER_DEPTH)
      errors.push(`폴더 「${folderPathLabel(
        draft.folders,
        row.key,
      )}」이 ${MAX_FOLDER_DEPTH}단계보다 깊습니다.`);
  }
  for (const pack of draft.packs)
    if (pack.folderKey && !keys.has(pack.folderKey)) pack.folderKey = '';
  const requires = splitList(draft.requires);
  if (requires.includes(draft.id)) errors.push('모듈이 자기 자신을 필수 모듈로 둘 수 없습니다.');
  return [...new Set(errors)];
}

export function splitList(text) {
  return [
    ...new Set(
      String(text ?? '')
        .split(/[,\n]/)
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

function compatibilityObject(values) {
  const result = {};
  for (const key of ['minimum', 'verified', 'maximum']) {
    const value = String(values?.[key] ?? '').trim();
    if (value) result[key] = value;
  }
  return result;
}

export function manifestFromDraft(
  draft,
  base = null,
) {
  const source = base ? structuredClone(base) : {};
  const basePacks = new Map((source.packs ?? []).map((pack) => [pack.name, pack]));
  source.id = draft.id;
  source.title = draft.title.trim();
  source.description = String(draft.description ?? '').trim();
  source.version = String(draft.version).trim();
  source.authors = splitList(draft.authors).map((name) => {
    const previous = (base?.authors ?? []).find((author) => author?.name === name);
    return previous ? { ...previous } : { name };
  });
  source.compatibility = compatibilityObject(draft.compatibility);
  const relationships = { ...(source.relationships ?? {}) };
  relationships.systems = draft.system?.enabled && draft.system.id
    ? [
      {
        id: draft.system.id,
        type: 'system',
        compatibility: compatibilityObject(draft.system),
      },
    ]
    : [];
  const previousRequires = new Map(
    relationshipList(base?.relationships?.requires).map((entry) => [entry.id, entry]),
  );
  relationships.requires = splitList(draft.requires).map(
    (id) => previousRequires.get(id) ?? { id, type: 'module' },
  );
  source.relationships = relationships;
  source.packs = draft.packs.map((row) => {
    const previous = basePacks.get(row.name);
    if (previous) return { ...previous, label: row.label.trim() };
    const pack = {
      name: row.name,
      label: row.label.trim(),
      path: `packs/${row.name}`,
      type: row.type,
      ownership: { PLAYER: 'OBSERVER', ASSISTANT: 'OWNER' },
    };
    if (SYSTEM_PACK_TYPES.has(row.type) && draft.system?.enabled && draft.system.id)
      pack.system = draft.system.id;
    return pack;
  });
  source.packFolders = folderTreeFromRows(
    draft.folders,
    draft.packs,
  );
  if (!base) {
    source.flags = { [WORKBENCH_MODULE_ID]: { managed: true } };
  }
  return source;
}

function folderSignature(folders) {
  const { rows, packFolder } = folderRowsFromTree(folders);
  const keys = new Map(rows.map((row, index) => [row.key, index]));
  return JSON.stringify({
    rows: rows.map((row) => [row.name, keys.get(row.parentKey) ?? -1, row.color || '', row.sorting]),
    packs: [...packFolder].map(([name, key]) => [name, keys.get(key)]).sort(),
  });
}

function relationshipSignature(list) {
  return JSON.stringify(
    relationshipList(list).map((entry) => [entry.id, compatibilityObject(entry.compatibility)]),
  );
}

export function describeModuleChange(change) {
  if (change.action === 'delete')
    return [`모듈 삭제: ${change.title ?? change.id} (${change.id}) — 모듈 폴더와 팩 데이터가 모두 지워집니다.`];
  const after = change.manifest;
  if (change.action === 'create') {
    const lines = [`새 모듈: ${after.title} (${after.id})`];
    for (const pack of after.packs ?? []) lines.push(`  팩 추가: ${pack.label} · ${packTypeLabel(pack.type)} (${pack.name})`);
    if ((after.packFolders ?? []).length) lines.push('  팩 폴더 구성');
    return lines;
  }
  const before = change.before ?? {};
  const lines = [`모듈 수정: ${after.title} (${after.id})`];
  for (const key of ['title', 'description', 'version'])
    if ((before[key] ?? '') !== (after[key] ?? '')) lines.push(`  ${{ title: '제목', description: '설명', version: '버전' }[key]} 변경`);
  if (JSON.stringify(authorNames(before.authors)) !== JSON.stringify(authorNames(after.authors))) lines.push('  작성자 변경');
  if (JSON.stringify(compatibilityObject(before.compatibility)) !== JSON.stringify(compatibilityObject(after.compatibility))) lines.push('  Foundry 호환 버전 변경');
  if (relationshipSignature(before.relationships?.systems) !== relationshipSignature(after.relationships?.systems)) lines.push('  시스템 관계 변경');
  if (relationshipSignature(before.relationships?.requires) !== relationshipSignature(after.relationships?.requires)) lines.push('  필수 모듈 변경');
  const beforePacks = new Map((before.packs ?? []).map((pack) => [pack.name, pack]));
  const afterPacks = new Map((after.packs ?? []).map((pack) => [pack.name, pack]));
  for (const [name, pack] of afterPacks) {
    const previous = beforePacks.get(name);
    if (!previous) lines.push(`  팩 추가: ${pack.label} · ${packTypeLabel(pack.type)} (${name})`);
    else if (previous.label !== pack.label) lines.push(`  팩 이름 변경: ${previous.label} → ${pack.label}`);
  }
  for (const [name, pack] of beforePacks)
    if (!afterPacks.has(name)) lines.push(`  팩 제거: ${pack.label} (${name}) — 목록에서만 빠지고 팩 데이터 폴더는 남습니다.`);
  if (folderSignature(before.packFolders) !== folderSignature(after.packFolders)) lines.push('  팩 폴더 구성 변경');
  return lines.length > 1 ? lines : [];
}
