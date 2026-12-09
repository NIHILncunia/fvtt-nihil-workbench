// Applies module manifest changes by briefly taking the world down.
// Foundry only lets an administrator create, edit or uninstall modules while no world is running.

const PASSWORD_PREFIX = 'nihil-workbench.adminPassword.';
const RESULT_KEY = 'nihil-workbench.moduleApplyResult';

function storage(kind) {
  try {
    return globalThis[kind] ?? null;
  } catch {
    return null;
  }
}

export function rememberedAdminPassword(host = globalThis.location?.host ?? '') {
  return storage('localStorage')?.getItem(PASSWORD_PREFIX + host) ?? '';
}

export function rememberAdminPassword(
  password,
  host = globalThis.location?.host ?? '',
) {
  const store = storage('localStorage');
  if (!store) return;
  if (password) store.setItem(
    PASSWORD_PREFIX + host,
    password,
  );
  else store.removeItem(PASSWORD_PREFIX + host);
}

export function nextModuleConfiguration(
  current,
  changes,
) {
  const next = { ...(current ?? {}) };
  for (const change of changes) {
    if (change.action === 'create') next[change.id] = true;
    if (change.action === 'delete') delete next[change.id];
  }
  return next;
}

export function requestForChange(change) {
  if (change.action === 'delete') return { action: 'uninstallPackage', type: 'module', id: change.id };
  return { ...structuredClone(change.manifest), action: 'manageModule' };
}

function defaultRoute(name) {
  const getRoute = globalThis.foundry?.utils?.getRoute;
  if (getRoute) return getRoute(name);
  return `/${name}`;
}

const wait = (ms) => new Promise((resolve) => setTimeout(
  resolve,
  ms,
));

export async function applyModuleChanges(
  changes,
  {
    password,
    worldId,
    fetchImpl = globalThis.fetch?.bind(globalThis),
    route = defaultRoute,
    sleep = wait,
    onStep = () => {},
    askPassword = async () => null,
    pollLimit = 120,
  },
) {
  const postJson = async (
    name,
    body,
  ) => {
    const response = await fetchImpl(
      route(name),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(body),
      },
    );
    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }
    return { response, data };
  };
  const status = async () => {
    try {
      const response = await fetchImpl(
        route('api/status'),
        { credentials: 'same-origin', cache: 'no-store' },
      );
      return await response.json();
    } catch {
      return null;
    }
  };
  const results = [];

  onStep('월드를 내리는 중입니다.');
  const shutdown = await fetchImpl(
    route('setup'),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ shutdown: true }),
    },
  );
  if (shutdown.status >= 400) throw new Error(`월드를 내리지 못했습니다(${shutdown.status}). 아무것도 바꾸지 않았습니다.`);
  for (let tries = 0; tries < pollLimit; tries++) {
    const state = await status();
    if (state && !state.active) break;
    await sleep(1000);
  }

  onStep('관리자 인증 중입니다.');
  let secret = password;
  for (;;) {
    const response = await fetchImpl(
      route('auth'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        credentials: 'same-origin',
        body: new URLSearchParams({ adminPassword: secret ?? '' }).toString(),
      },
    );
    const url = String(response.url ?? '');
    if (response.ok && /\/setup\/?$/.test(new URL(url, 'http://local').pathname)) break;
    secret = await askPassword('관리자 비밀번호가 맞지 않습니다. 다시 입력하십시오.');
    if (!secret) {
      onStep('인증을 취소했습니다. 월드를 다시 올릴 수 없으니 Foundry 설정 화면에서 월드를 직접 실행하십시오.');
      return { results, launched: false, cancelled: true, password: null };
    }
  }

  for (const change of changes) {
    onStep(change.action === 'delete'
      ? `모듈 삭제 중: ${change.id}`
      : `모듈 ${change.action === 'create' ? '생성' : '수정'} 중: ${change.id}`);
    try {
      const { response, data } = await postJson(
        'setup',
        requestForChange(change),
      );
      if (!response.ok || data.error)
        results.push({ id: change.id, action: change.action, ok: false, error: data.error ?? `HTTP ${response.status}` });
      else results.push({ id: change.id, action: change.action, ok: true });
    } catch (error) {
      results.push({ id: change.id, action: change.action, ok: false, error: error.message });
    }
  }

  onStep('월드를 다시 올리는 중입니다.');
  const launch = await postJson(
    'setup',
    { action: 'launchWorld', world: worldId },
  );
  if (!launch.response.ok || launch.data.error) {
    return { results, launched: false, error: launch.data.error ?? `HTTP ${launch.response.status}`, password: secret };
  }
  for (let tries = 0; tries < pollLimit; tries++) {
    const state = await status();
    if (state?.active && state.world === worldId) return { results, launched: true, password: secret };
    await sleep(1000);
  }
  return { results, launched: false, error: '월드가 제시간에 올라오지 않았습니다.', password: secret };
}

export function storeApplyResult(result) {
  storage('sessionStorage')?.setItem(
    RESULT_KEY,
    JSON.stringify({ results: result.results, error: result.error ?? '' }),
  );
}

export function takeApplyResult() {
  const store = storage('sessionStorage');
  const raw = store?.getItem(RESULT_KEY);
  if (!raw) return null;
  store.removeItem(RESULT_KEY);
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function applyResultMessage(result) {
  if (!result) return '';
  const failed = (result.results ?? []).filter((entry) => !entry.ok);
  const done = (result.results ?? []).filter((entry) => entry.ok);
  const parts = [];
  if (done.length) parts.push(`모듈 변경 ${done.length}건을 적용했습니다.`);
  for (const entry of failed) parts.push(`${entry.id} 실패: ${entry.error}`);
  if (result.error) parts.push(result.error);
  return parts.join(' ');
}

// Full-screen progress panel. The page keeps running while the world is down.
export function openApplyOverlay() {
  const overlay = document.createElement('div');
  overlay.className = 'ncm-module-apply';
  overlay.innerHTML = `<div class="ncm-module-apply__panel" role="dialog" aria-live="polite">
    <h2>모듈 변경 적용</h2>
    <ol class="ncm-module-apply__steps"></ol>
    <form class="ncm-module-apply__password" hidden>
      <p></p>
      <input type="password" autocomplete="current-password" aria-label="관리자 비밀번호">
      <div><button type="submit">다시 시도</button><button type="button" data-cancel>취소</button></div>
    </form>
  </div>`;
  document.body.append(overlay);
  const steps = overlay.querySelector('.ncm-module-apply__steps');
  const form = overlay.querySelector('form');
  return {
    step(text) {
      const item = document.createElement('li');
      item.textContent = text;
      steps.append(item);
    },
    askPassword(message) {
      form.hidden = false;
      form.querySelector('p').textContent = message;
      const input = form.querySelector('input');
      input.value = '';
      input.focus();
      return new Promise((resolve) => {
        const finish = (value) => {
          form.hidden = true;
          form.onsubmit = null;
          form.querySelector('[data-cancel]').onclick = null;
          resolve(value);
        };
        form.onsubmit = (event) => {
          event.preventDefault();
          finish(input.value);
        };
        form.querySelector('[data-cancel]').onclick = () => finish(null);
      });
    },
    remove() {
      overlay.remove();
    },
  };
}

// Foundry places module packs into world compendium folders only once, so later
// packFolders edits must be mirrored into the world after the module changes.
export async function syncModulePackFolders(
  moduleId,
  {
    game = globalThis.game,
    FolderClass = globalThis.foundry?.documents?.Folder ?? globalThis.Folder,
  } = {},
) {
  const module = game?.modules?.get?.(moduleId);
  if (!module?.active) return { moved: 0, created: 0, removed: 0 };
  const compendiumFolders = () => Array.from(game.folders ?? []).filter((folder) => folder.type === 'Compendium');
  const packs = Array.from(game.packs ?? []).filter((pack) => pack.collection?.startsWith(`${moduleId}.`));
  const previous = new Set(packs.map((pack) => pack.folder?.id).filter(Boolean));
  const desired = new Map();
  let created = 0;
  const visit = async (
    folders,
    parent,
  ) => {
    for (const entry of Array.from(folders ?? [])) {
      let folder = compendiumFolders().find(
        (candidate) => candidate.name === entry.name && (candidate.folder?.id ?? null) === (parent?.id ?? null),
      );
      if (!folder) {
        folder = await FolderClass.create({
          name: entry.name,
          type: 'Compendium',
          sorting: entry.sorting ?? 'a',
          color: entry.color ?? null,
          folder: parent?.id ?? null,
        });
        created += 1;
      }
      for (const name of Array.from(entry.packs ?? [])) if (!desired.has(name)) desired.set(
        name,
        folder,
      );
      await visit(
        entry.folders,
        folder,
      );
    }
  };
  await visit(
    module.packFolders,
    null,
  );
  let moved = 0;
  for (const pack of packs) {
    const name = pack.metadata?.name ?? pack.collection.slice(moduleId.length + 1);
    const target = desired.get(name) ?? null;
    if ((pack.folder?.id ?? null) === (target?.id ?? null)) continue;
    await pack.setFolder(target);
    moved += 1;
  }
  const removed = await removeEmptyPackFolders(
    previous,
    { game },
  );
  return { moved, created, removed };
}

// Deletes compendium folders that hold no packs and no subfolders, walking up to their parents.
// Packs whose collection starts with ignorePrefix count as already gone.
export async function removeEmptyPackFolders(
  folderIds,
  {
    game = globalThis.game,
    ignorePrefix = null,
  } = {},
) {
  let removed = 0;
  const queue = [...folderIds];
  const seen = new Set();
  const compendiumFolders = () => Array.from(game.folders ?? []).filter((folder) => folder.type === 'Compendium');
  while (queue.length) {
    const id = queue.shift();
    if (seen.has(id)) continue;
    seen.add(id);
    const folder = game.folders.get(id);
    if (!folder || folder.type !== 'Compendium') continue;
    const used = Array.from(game.packs ?? []).some(
      (pack) => pack.folder?.id === id && !(ignorePrefix && pack.collection?.startsWith(ignorePrefix)),
    );
    const hasChildren = compendiumFolders().some((child) => child.folder?.id === id);
    if (used || hasChildren) continue;
    const parent = folder.folder?.id;
    await folder.delete();
    removed += 1;
    if (parent) queue.push(parent);
  }
  return removed;
}

export async function removeDeletedModuleFolders(
  moduleId,
  { game = globalThis.game } = {},
) {
  const prefix = `${moduleId}.`;
  const ids = Array.from(game.packs ?? [])
    .filter((pack) => pack.collection?.startsWith(prefix))
    .map((pack) => pack.folder?.id)
    .filter(Boolean);
  return removeEmptyPackFolders(
    ids,
    { game, ignorePrefix: prefix },
  );
}

export function withoutModulePackConfig(
  configuration,
  moduleId,
) {
  const prefix = `${moduleId}.`;
  return Object.fromEntries(
    Object.entries(configuration ?? {}).filter(([key]) => !key.startsWith(prefix)),
  );
}
