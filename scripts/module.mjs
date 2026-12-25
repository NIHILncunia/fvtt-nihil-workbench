import { directoryContextOption, usesLegacyModule } from './shared/compat.mjs';
import { LEGACY_MODULE_ID } from './resources/constants.mjs';
import { openImageGallery, openIconGallery } from './gallery/image-gallery-app.mjs';
import { registerFilePickerIconHooks } from './gallery/file-picker-icons.mjs';
import { registerGallerySettings } from './gallery/archive-images.mjs';
import { isWorkbenchUser } from './shared/workbench-access.mjs';
import { installFolderCreateDialog } from './workbench/folder-workbench.mjs';
import { openStatblockImporter } from './statblock-importer/importer.mjs';
import { bindTokenHudConfig } from './workbench/token-target.mjs';
import {
  canOpenTokenWorkbench,
  openActorWorkbench,
  openTokenWorkbench,
  refreshActorWorkbench,
  refreshTokenWorkbenches,
  syncDeletedActor,
  syncDeletedActorFolder,
  syncUpdatedActor,
} from './workbench/actor-workbench-app.mjs';
import {
  openWorkbench,
  refreshWorkbench,
  syncDeletedFolder,
  syncUpdatedItem,
  syncUpdatedItemEffect,
} from './workbench/workbench-app.mjs';
import { groupSettingsWorkbenchButtons, injectSettingsWorkbenchButton, openWorkbenchLauncher } from './workbench/launcher-app.mjs';
import { installAutoAnimationsWorldEffectGuard } from './workbench/autoanimations-compat.mjs';
import { openCompendiumWorkbench, refreshCompendiumWorkbench } from './workbench/compendium-workbench-app.mjs';
import { content } from './content/index.mjs';
import { canUseSceneWorkbench, openSceneWorkbench, refreshSceneWorkbench } from './workbench/scene-workbench-app.mjs';
import { examples } from './content/examples/ranged-fire.mjs';
import { injectSettingsResourceButton, openResourceManager, registerResourceManager } from './resources/index.mjs';
import { registerSecretHp } from './secret-hp/secret-hp.mjs';
import { registerResolve } from './resolve/index.mjs';
import { registerNarration } from './narration/narration.mjs';
import { registerTokenPortraitDefault } from './shared/token-portrait-default.mjs';
import { injectSettingsChatLogButton, openChatLogExport } from './chat-log/app.mjs';
import { exportChatLog } from './chat-log/export.mjs';
import { registerSceneRecorder } from './chat-log/scene-shots.mjs';
import { getCombatRecordStatus, registerCombatRecorder, registerCombatRecorderSettings } from './chat-log/combat-recorder.mjs';
import { openQuickClone } from './workbench/quick-clone-app.mjs';
import { openQuickCloneRulesConfig, registerQuickCloneSettings } from './workbench/quick-clone-settings.mjs';
import { applyResultMessage, syncModulePackFolders, takeApplyResult } from './workbench/module-apply.mjs';

const MODULE_ID = 'nihil-compendium-module';
const PRIVILEGED_USER_IDS = new Set(['rDepyiOStMqbIYMg', 'rXB1GcSui4mDsgAn']);
let contextHookRegistered = false;
let itemDirectoryRenderHookRegistered = false;
let documentSyncHooksRegistered = false;
let actorContextHookRegistered = false;
let actorDirectoryRenderHookRegistered = false;
let settingsRenderHookRegistered = false;
const deletedFolderParents = new Map();
const deletedActorFolderParents = new Map();
const ITEM_DIRECTORY_PATCH = Symbol.for(`${MODULE_ID}.item-directory-context`);
const ACTOR_DIRECTORY_PATCH = Symbol.for(`${MODULE_ID}.actor-directory-context`);

function registerApi() {
  const module = globalThis.game?.modules?.get(MODULE_ID);
  if (!module) return false;
  const legacyResources = usesLegacyModule(LEGACY_MODULE_ID);

  module.api = {
    ...(module.api ?? {}),
    openStatblockImporter,
    openActorWorkbench,
    openTokenWorkbench,
    openWorkbench,
    openWorkbenchLauncher,
    openCompendiumWorkbench,
    openImageGallery,
    openIconGallery,
    openSceneWorkbench,
    ...(!legacyResources ? { openResourceManager } : {}),
    openChatLogExport,
    exportChatLog,
    openQuickClone,
    openQuickCloneRulesConfig,
    getCombatRecordStatus,
    content,
    examples,
  };
  if (legacyResources) delete module.api.openResourceManager;
  return true;
}


function canUseWorkbenchLauncher() {
  return PRIVILEGED_USER_IDS.has(globalThis.game?.user?.id) || isWorkbenchUser();
}

function injectItemDirectoryWorkbenchButton(html) {
  if (!canUseWorkbenchLauncher()) return false;
  const root = html?.querySelector ? html : html?.[0];
  const footer = root?.querySelector?.('.directory-footer');
  if (!footer || footer.querySelector('.ncm-open-workbench')) return false;

  const referenceButton = footer.querySelector('button');
  const button = root.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = `${referenceButton?.className ?? ''} ncm-open-workbench`.trim();
  button.innerHTML = '<i class="fa-solid fa-hammer"></i><span>Nihil Workbench</span>';
  button.addEventListener('click', () => openWorkbench());
  footer.append(button);
  return true;
}

function injectActorDirectoryWorkbenchButton(html) {
  if (!canUseWorkbenchLauncher()) return false;
  const root = html?.querySelector ? html : html?.[0];
  const footer = root?.querySelector?.('.directory-footer');
  if (!footer || footer.querySelector('.ncm-open-actor-workbench')) return false;

  const referenceButton = footer.querySelector('button');
  const button = root.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = `${referenceButton?.className ?? ''} ncm-open-actor-workbench`.trim();
  button.innerHTML = '<i class="fa-solid fa-hammer"></i><span>Nihil Workbench</span>';
  button.addEventListener('click', () => openActorWorkbench());
  footer.append(button);
  return true;
}

function registerWorkbenchDocumentSyncHooks() {
  if (documentSyncHooksRegistered || !globalThis.Hooks?.on) return false;
  globalThis.Hooks.on('createFolder', (folder) => {
    if (folder.pack) return refreshCompendiumWorkbench();
    if (folder?.type === 'Item') refreshWorkbench();
  });
  globalThis.Hooks.on('updateFolder', (folder) => {
    if (folder.pack) return refreshCompendiumWorkbench();
    if (folder?.type === 'Item') refreshWorkbench();
  });
  globalThis.Hooks.on('preDeleteFolder', (folder) => {
    if (folder.pack) return;
    if (folder?.type !== 'Item') return;
    deletedFolderParents.set(folder.id, folder.folder?.id ?? folder._source?.folder ?? null);
  });
  globalThis.Hooks.on('deleteFolder', (folder) => {
    if (folder.pack) return refreshCompendiumWorkbench();
    if (folder?.type !== 'Item') return;
    const parentFolderId = deletedFolderParents.get(folder.id) ?? folder.folder?.id ?? folder._source?.folder ?? null;
    deletedFolderParents.delete(folder.id);
    syncDeletedFolder(folder.id, parentFolderId);
  });
  globalThis.Hooks.on(
    'createItem',
    (item) => {
    refreshWorkbench();
    if (item?.parent?.documentName === 'Actor') refreshActorWorkbench();
  }
  );
  globalThis.Hooks.on('updateItem', (item) => {
    syncUpdatedItem(item);
    if (item?.parent?.documentName === 'Actor') refreshActorWorkbench();
  });
  for (const hook of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) {
    globalThis.Hooks.on(
      hook,
      (effect) => {
        const parent = effect?.parent;
        if (parent?.documentName === 'Item') {
          syncUpdatedItemEffect(parent);
          if (parent.parent?.documentName === 'Actor') refreshActorWorkbench();
        } else if (parent?.documentName === 'Actor') {
          refreshActorWorkbench();
        }
      },
    );
  }
  globalThis.Hooks.on(
    'deleteItem',
    (item) => {
    refreshWorkbench();
    if (item?.parent?.documentName === 'Actor') refreshActorWorkbench();
  }
  );
  globalThis.Hooks.on('createActor', () => {
    refreshActorWorkbench();
  });
  globalThis.Hooks.on('updateActor', (actor) => {
    syncUpdatedActor(actor);
  });
  globalThis.Hooks.on('deleteActor', (actor) => {
    syncDeletedActor(
      actor.id,
      actor.folder?.id ?? null,
      actor.pack,
    );
  });
  globalThis.Hooks.on('createFolder', (folder) => {
    if (folder.pack) return refreshCompendiumWorkbench();
    if (folder?.type === 'Actor') refreshActorWorkbench();
  });
  globalThis.Hooks.on('updateFolder', (folder) => {
    if (folder.pack) return refreshCompendiumWorkbench();
    if (folder?.type === 'Actor') refreshActorWorkbench();
  });
  globalThis.Hooks.on('preDeleteFolder', (folder) => {
    if (folder.pack) return;
    if (folder?.type !== 'Actor') return;
    deletedActorFolderParents.set(folder.id, folder.folder?.id ?? folder._source?.folder ?? null);
  });
  globalThis.Hooks.on('deleteFolder', (folder) => {
    if (folder.pack) return refreshCompendiumWorkbench();
    if (folder?.type !== 'Actor') return;
    const parentFolderId = deletedActorFolderParents.get(folder.id) ?? folder.folder?.id ?? folder._source?.folder ?? null;
    deletedActorFolderParents.delete(folder.id);
    syncDeletedActorFolder(folder.id, parentFolderId);
  });
  documentSyncHooksRegistered = true;
  return true;
}

let tokenWorkbenchHooksRegistered = false;

function registerTokenWorkbenchHooks() {
  if (tokenWorkbenchHooksRegistered || !globalThis.Hooks?.on) return false;
  // 토큰의 톱니: 마스터가 누르면 토큰 편집기, 다른 사람이 누르면 Foundry 기본 창(2026-12-25).
  globalThis.Hooks.on(
    'renderTokenHUD',
    (
      hud,
      html,
    ) => bindTokenHudConfig({
      hud,
      html,
      allowed: canOpenTokenWorkbench,
      open: openTokenWorkbench,
    }),
  );
  for (const hook of [
    'updateToken',
    'deleteToken',
    'updateActor',
    'deleteActor',
    'updateActorDelta',
    'deleteActorDelta',
    'createItem',
    'updateItem',
    'deleteItem',
    'createActiveEffect',
    'updateActiveEffect',
    'deleteActiveEffect',
    'deleteScene',
  ]) globalThis.Hooks.on(
    hook,
    () => refreshTokenWorkbenches(),
  );
  tokenWorkbenchHooksRegistered = true;
  return true;
}

function registerItemDirectoryRenderHook() {
  if (itemDirectoryRenderHookRegistered || !globalThis.Hooks?.on) return false;
  globalThis.Hooks.on('renderItemDirectory', (_app, html) => {
    injectItemDirectoryWorkbenchButton(html);
  });
  itemDirectoryRenderHookRegistered = true;
  return true;
}

// 씬 워크벤치(2026-11-21): 씬 목록 하단 단추와 우클릭 메뉴.
let sceneHooksRegistered = false;
const SCENE_DIRECTORY_PATCH = Symbol.for(`${MODULE_ID}.scene-directory-context`);

function injectSceneDirectoryWorkbenchButton(html) {
  if (!canUseSceneWorkbench()) return false;
  const root = html?.querySelector ? html : html?.[0];
  const footer = root?.querySelector?.('.directory-footer');
  if (!footer || footer.querySelector('.ncm-open-scene-workbench')) return false;
  const referenceButton = footer.querySelector('button');
  const button = root.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = `${referenceButton?.className ?? ''} ncm-open-scene-workbench`.trim();
  button.innerHTML = '<i class="fa-solid fa-map"></i><span>Nihil Workbench</span>';
  button.addEventListener('click', () => openSceneWorkbench());
  footer.append(button);
  return true;
}

function sceneWorkbenchContextOption() {
  return directoryContextOption({
    label: 'Nihil Workbench에서 편집',
    icon: '<i class="fa-solid fa-map"></i>',
    visible: (entry) => {
      if (!canUseSceneWorkbench()) return false;
      const sceneId = contextDocumentId(entry);
      return Boolean(sceneId && globalThis.game?.scenes?.get?.(sceneId));
    },
    onClick: (_event, entry) => {
      const sceneId = contextDocumentId(entry);
      if (sceneId) openSceneWorkbench({ sceneId });
    },
  });
}

function registerSceneHooks() {
  if (sceneHooksRegistered || !globalThis.Hooks?.on) return false;
  globalThis.Hooks.on('renderSceneDirectory', (_app, html) => {
    injectSceneDirectoryWorkbenchButton(html);
  });
  globalThis.Hooks.on('getSceneContextOptions', (_application, contextOptions) => {
    if (!Array.isArray(contextOptions)) return;
    if (contextOptions.some(option => (option?.label ?? option?.name) === 'Nihil Workbench에서 편집')) return;
    contextOptions.push(sceneWorkbenchContextOption());
  });
  for (const hook of ['createScene', 'deleteScene']) globalThis.Hooks.on(hook, () => refreshSceneWorkbench());
  globalThis.Hooks.on('updateScene', (_scene, changed) => {
    if (['name', 'folder', 'thumb', 'active'].some((key) => key in changed)) refreshSceneWorkbench();
  });
  for (const hook of ['createFolder', 'updateFolder', 'deleteFolder']) {
    globalThis.Hooks.on(hook, (folder) => {
      if (!folder.pack && folder.type === 'Scene') refreshSceneWorkbench();
    });
  }
  sceneHooksRegistered = true;
  return true;
}

function patchSceneDirectoryContextMenu() {
  const prototype = globalThis.CONFIG?.ui?.scenes?.prototype;
  const directory = globalThis.ui?.scenes;
  const prototypePatched = patchContextOptionTarget(prototype, SCENE_DIRECTORY_PATCH, sceneWorkbenchContextOption);
  const directoryPatched = patchContextOptionTarget(directory, SCENE_DIRECTORY_PATCH, sceneWorkbenchContextOption);
  return prototypePatched || directoryPatched;
}

function registerActorDirectoryRenderHook() {
  if (actorDirectoryRenderHookRegistered || !globalThis.Hooks?.on) return false;
  globalThis.Hooks.on('renderActorDirectory', (_app, html) => {
    injectActorDirectoryWorkbenchButton(html);
  });
  actorDirectoryRenderHookRegistered = true;
  return true;
}

function registerSettingsRenderHook() {
  if (settingsRenderHookRegistered || !globalThis.Hooks?.on) return false;
  globalThis.Hooks.on(
    'renderSettings',
    (
      _app,
      html
    ) => {
    injectSettingsWorkbenchButton(html);
    injectSettingsResourceButton(html);
    injectSettingsChatLogButton(html);
    // The resource manager may insert its button later in the same hook dispatch.
    queueMicrotask(() => {
      injectSettingsWorkbenchButton(html);
      groupSettingsWorkbenchButtons(html);
    });
  }
  );
  settingsRenderHookRegistered = true;
  return true;
}

function contextDocumentId(entry) {
  if (typeof entry?.data === 'function') {
    return entry.data('documentId') ?? entry.data('entryId') ?? null;
  }
  const element = entry?.[0] ?? entry;
  return element?.dataset?.documentId ?? element?.dataset?.entryId ?? null;
}

function workbenchContextOption() {
  return directoryContextOption({
    label: 'Nihil Workbench에서 편집',
    icon: '<i class="fa-solid fa-hammer"></i>',
    visible: (entry) => {
      const itemId = contextDocumentId(entry);
      const item = itemId ? globalThis.game?.items?.get?.(itemId) : null;
      return Boolean(item && (item.isOwner ?? globalThis.game?.user?.isGM));
    },
    onClick: (_event, entry) => {
      const itemId = contextDocumentId(entry);
      if (itemId) openWorkbench(itemId);
    },
  });
}

function actorWorkbenchContextOption() {
  return directoryContextOption({
    label: 'Nihil Workbench에서 편집',
    icon: '<i class="fa-solid fa-hammer"></i>',
    visible: (entry) => {
      if (!canUseWorkbenchLauncher()) return false;
      const actorId = contextDocumentId(entry);
      const actor = actorId ? globalThis.game?.actors?.get?.(actorId) : null;
      return Boolean(
        actor
        && ['character', 'npc'].includes(actor.type)
        && (actor.isOwner ?? globalThis.game?.user?.isGM),
      );
    },
    onClick: (_event, entry) => {
      const actorId = contextDocumentId(entry);
      if (actorId) openActorWorkbench({ actorId });
    },
  });
}

const QUICK_CLONE_LABEL = '간이 복제';

function quickCloneContextOption() {
  return directoryContextOption({
    label: QUICK_CLONE_LABEL,
    icon: '<i class="fa-solid fa-clone"></i>',
    visible: (entry) => {
      if (!canUseWorkbenchLauncher()) return false;
      const actorId = contextDocumentId(entry);
      const actor = actorId ? globalThis.game?.actors?.get?.(actorId) : null;
      return Boolean(actor && actor.type === 'npc' && (actor.isOwner ?? globalThis.game?.user?.isGM));
    },
    onClick: (_event, entry) => {
      const actorId = contextDocumentId(entry);
      if (actorId) openQuickClone(actorId);
    },
  });
}

function addActorContextOptions(options) {
  if (!options.some(option => (option?.label ?? option?.name) === 'Nihil Workbench에서 편집')) {
    options.push(actorWorkbenchContextOption());
  }
  if (!options.some(option => (option?.label ?? option?.name) === QUICK_CLONE_LABEL)) {
    options.push(quickCloneContextOption());
  }
  return options;
}

function registerContextHook() {
  if (contextHookRegistered || !globalThis.Hooks?.on) return false;
  for (const hook of ['getItemDirectoryEntryContext', 'getItemContextOptions']) {
    globalThis.Hooks.on(hook, (_application, contextOptions) => {
      if (!Array.isArray(contextOptions)) return;
      if (contextOptions.some(option => (option?.label ?? option?.name) === 'Nihil Workbench에서 편집')) return;
      contextOptions.push(workbenchContextOption());
    });
  }
  contextHookRegistered = true;
  return true;
}

function registerActorContextHook() {
  if (actorContextHookRegistered || !globalThis.Hooks?.on) return false;
  for (const hook of ['getActorDirectoryEntryContext', 'getActorContextOptions']) {
    globalThis.Hooks.on(hook, (_application, contextOptions) => {
      if (!Array.isArray(contextOptions)) return;
      addActorContextOptions(contextOptions);
    });
  }
  actorContextHookRegistered = true;
  return true;
}

function patchContextOptionTarget(
  target,
  patchMarker = ITEM_DIRECTORY_PATCH,
  contextOption = workbenchContextOption,
  addOptions = null,
) {
  if (!target || typeof target._getEntryContextOptions !== 'function') return false;
  if (target[patchMarker]) return true;

  const original = target._getEntryContextOptions;
  target._getEntryContextOptions = function(...args) {
    const options = original.apply(this, args) ?? [];
    if (addOptions) return addOptions(options);
    if (!options.some(option => (option?.label ?? option?.name) === 'Nihil Workbench에서 편집')) {
      options.push(contextOption());
    }
    return options;
  };
  Object.defineProperty(target, patchMarker, { value: true, configurable: true });
  return true;
}

function patchItemDirectoryContextMenu() {
  const prototype = globalThis.CONFIG?.ui?.items?.prototype;
  const directory = globalThis.ui?.items;
  const prototypePatched = patchContextOptionTarget(prototype);
  const directoryPatched = patchContextOptionTarget(directory);
  return prototypePatched || directoryPatched;
}

function patchActorDirectoryContextMenu() {
  const prototype = globalThis.CONFIG?.ui?.actors?.prototype;
  const directory = globalThis.ui?.actors;
  const prototypePatched = patchContextOptionTarget(
    prototype,
    ACTOR_DIRECTORY_PATCH,
    actorWorkbenchContextOption,
    addActorContextOptions,
  );
  const directoryPatched = patchContextOptionTarget(
    directory,
    ACTOR_DIRECTORY_PATCH,
    actorWorkbenchContextOption,
    addActorContextOptions,
  );
  return prototypePatched || directoryPatched;
}

registerApi();
registerFilePickerIconHooks();
registerContextHook();
registerActorContextHook();
registerItemDirectoryRenderHook();
registerActorDirectoryRenderHook();
registerSettingsRenderHook();
registerWorkbenchDocumentSyncHooks();
patchItemDirectoryContextMenu();
patchActorDirectoryContextMenu();
globalThis.Hooks?.once?.('init', () => {
  registerFilePickerIconHooks();
  registerGallerySettings();
  registerSecretHp();
  registerTokenPortraitDefault();
  registerResourceManager();
  registerResolve();
  registerNarration();
  registerCombatRecorderSettings();
  registerQuickCloneSettings();
  registerSceneRecorder();
  registerCombatRecorder();
  registerSceneHooks();
  registerTokenWorkbenchHooks();
  registerApi();
  registerContextHook();
  registerActorContextHook();
  registerItemDirectoryRenderHook();
  registerActorDirectoryRenderHook();
  registerSettingsRenderHook();
  registerWorkbenchDocumentSyncHooks();
});
// Reports a module change applied before the world restart and mirrors its pack folders into the world.
async function finishModuleApply() {
  const result = takeApplyResult();
  const message = applyResultMessage(result);
  if (message) globalThis.ui?.notifications?.info?.(
    message,
    { permanent: true },
  );
  if (!globalThis.game?.user?.isGM) return;
  for (const entry of result?.results ?? []) {
    if (!entry.ok || entry.action === 'delete') continue;
    try {
      await syncModulePackFolders(entry.id);
    } catch (error) {
      globalThis.ui?.notifications?.error?.(
        `${entry.id} 팩 폴더 배치를 맞추지 못했습니다: ${error.message}`,
        { permanent: true },
      );
    }
  }
}

globalThis.Hooks?.once?.('ready', () => {
  installFolderCreateDialog();
  registerFilePickerIconHooks();
  registerApi();
  patchSceneDirectoryContextMenu();
  patchItemDirectoryContextMenu();
  patchActorDirectoryContextMenu();
  queueMicrotask(installAutoAnimationsWorldEffectGuard);
  void finishModuleApply();
});
globalThis.Hooks?.on?.(
  'aa.initialize',
  installAutoAnimationsWorldEffectGuard,
);
globalThis.Hooks?.on?.(
  'updateCompendium',
  refreshCompendiumWorkbench,
);
globalThis.Hooks?.on?.(
  'updateSetting',
  (setting) => {
    if (setting.key === 'core.compendiumConfiguration') refreshCompendiumWorkbench();
  },
);
