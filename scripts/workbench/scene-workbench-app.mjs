import {
  bindWorkbenchLayout,
  focusWorkbenchPath,
  refreshWorkbenchInBackground,
  WorkbenchLayoutMixin,
  showWorkbenchForm,
  workbenchFolderPath,
} from './workbench-layout.mjs';
import { openImageGallery } from '../gallery/image-gallery-app.mjs';
import { saveSceneLevelBackground, sceneBackgroundBeforeSave } from '../shared/compat.mjs';
import { isWorkbenchUser } from '../shared/workbench-access.mjs';
import { editDocument } from './document-workbench-app.mjs';
import { createFolderInWorkbench } from './item-library.mjs';
import { requireWriteResult } from './write-result.mjs';
import {
  MODULE_ID,
  SCENE_BACKGROUND_COLOR,
  emptySceneState,
  gridFromColumns,
  readSceneState,
  refreshSceneThumbnail,
  sceneCreateData,
  sceneLevelUpdate,
  sceneNameFromEntry,
  sceneUpdateData,
} from './scene-fields.mjs';

const LEGACY_IDS = new Set(['rDepyiOStMqbIYMg', 'rXB1GcSui4mDsgAn']);
const COMMON_GRID_SIZE = 50;

export function canUseSceneWorkbench() {
  return LEGACY_IDS.has(globalThis.game?.user?.id) || isWorkbenchUser();
}

// 그림 원본 크기를 잰다(목록에 크기가 없을 때). 캔버스에 그리지 않으므로 CORS가 필요 없다.
function measureImage(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function galleryOpener(options) {
  return (globalThis.__ncmImageGalleryOpener ?? openImageGallery)(options);
}

function byName(left, right) {
  return String(left.name ?? '').localeCompare(String(right.name ?? ''), 'ko');
}

// 현재 폴더에 바로 들어 있는 하위 폴더와 씬만 보여 준다(액터·아이템 워크벤치와 같다).
export function buildSceneBrowserModel({ scenes = [], folders = [], folderId = null, selectedId = null } = {}) {
  const isHere = (document) => (document.folder?.id ?? null) === folderId;
  return {
    folders: Array.from(folders)
      .filter((folder) => folder.type === 'Scene' && isHere(folder))
      .sort(byName)
      .map((folder) => ({ id: folder.id, name: folder.name })),
    scenes: Array.from(scenes)
      .filter(isHere)
      .sort(byName)
      .map((scene) => ({
        id: scene.id,
        name: scene.name,
        active: scene.active,
        selected: scene.id === selectedId,
        thumb: scene.thumb ?? readSceneState(scene).src,
      })),
  };
}

let SceneWorkbenchClass;
let sceneWorkbench;

export function getSceneWorkbenchClass() {
  if (SceneWorkbenchClass) return SceneWorkbenchClass;
  const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = globalThis.foundry.applications.api;
  class NihilSceneWorkbench extends WorkbenchLayoutMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: 'ncm-scene-workbench',
      classes: ['ncm-workbench', 'ncm-scene-workbench'],
      tag: 'form',
      window: { title: 'Nihil Workbench · 씬 편집기', resizable: true, icon: 'fa-solid fa-map' },
      position: { width: 1040, height: 760 },
      form: { closeOnSubmit: false, handler: NihilSceneWorkbench._save },
      actions: {
        selectScene: NihilSceneWorkbench._selectScene,
        newScene: NihilSceneWorkbench._newScene,
        pickBackground: NihilSceneWorkbench._pickBackground,
        viewScene: NihilSceneWorkbench._viewScene,
        duplicateScene: NihilSceneWorkbench._duplicateScene,
        deleteScene: NihilSceneWorkbench._deleteScene,
        openSceneFolder: NihilSceneWorkbench._openSceneFolder,
        goSceneParentFolder: NihilSceneWorkbench._goSceneParentFolder,
        createSceneFolder: NihilSceneWorkbench._createSceneFolder,
        editSceneFolder: NihilSceneWorkbench._editSceneFolder,
        deleteSceneFolder: NihilSceneWorkbench._deleteSceneFolder,
      },
    };

    static PARTS = {
      main: { template: `modules/${MODULE_ID}/templates/workbench/scene-workbench.hbs` },
    };

    constructor({ sceneId = null } = {}) {
      super();
      this.folderId = null;
      this.folderTrail = [];
      this.renderedDraft = null;
      this.movingScene = false;
      this.selectSceneById(sceneId);
      this.search = '';
      this.saving = false;
    }

    selectSceneById(sceneId) {
      const scene = sceneId ? globalThis.game?.scenes?.get?.(sceneId) : null;
      this.sceneId = scene?.id ?? null;
      this.draft = scene ? readSceneState(scene) : emptySceneState();
      if (scene) this.folderId = scene.folder?.id ?? null;
    }

    get folder() {
      const folder = this.folderId ? globalThis.game?.folders?.get?.(this.folderId) : null;
      return folder?.type === 'Scene' ? folder : null;
    }

    setFolder(folderId) {
      this.folderId = folderId || null;
      this.search = '';
      focusWorkbenchPath(this);
    }

    // 다른 곳에서 폴더나 씬이 지워졌으면 남아 있는 상위 폴더로 옮기고, 입력하던 값은 새 씬으로 남긴다.
    syncDeletedDocuments() {
      while (this.folderId && !this.folder) this.folderId = this.folderTrail.pop() ?? null;
      this.folderTrail = workbenchFolderPath(this.folder).ancestors.map(({ id }) => id);
      if (this.sceneId && !this.scene) this.sceneId = null;
    }

    async render(options = {}) {
      // 다른 씬을 고른 뒤에는 화면에 남은 이전 씬의 입력값을 옮기지 않는다.
      if (this.renderedDraft === this.draft) this.capture();
      return super.render(options);
    }

    get scene() {
      return this.sceneId ? globalThis.game.scenes.get(this.sceneId) ?? null : null;
    }

    // 화면의 입력값을 상태에 옮긴다(다시 그리기 전에).
    capture() {
      const form = this.element;
      if (!form?.querySelector) return;
      const value = (name) => form.querySelector(`[name="${name}"]`);
      if (value('sceneName')) this.draft.name = value('sceneName').value;
      if (value('sceneSrc')) this.draft.src = value('sceneSrc').value.trim();
      if (value('sceneColumns')) this.draft.columns = Number(value('sceneColumns').value);
      if (value('sceneLuminosity')) this.draft.luminosity = Number(value('sceneLuminosity').value);
      if (value('sceneDarkness')) this.draft.darkness = Number(value('sceneDarkness').value);
      if (value('sceneGlobalLight')) this.draft.globalLight = value('sceneGlobalLight').checked;
    }

    gridPreview() {
      try {
        const grid = gridFromColumns(this.draft.width, this.draft.height, this.draft.columns);
        return { ok: true, text: `한 칸 ${grid.size}px · 세로 약 ${grid.rows}칸${grid.exact ? '' : ' (끝 칸이 조금 잘림)'}` };
      } catch (error) {
        return { ok: false, text: error.message };
      }
    }

    async _prepareContext() {
      this.syncDeletedDocuments();
      const { folder } = this;
      const browser = buildSceneBrowserModel({
        scenes: globalThis.game?.scenes ?? [],
        folders: globalThis.game?.folders ?? [],
        folderId: this.folderId,
        selectedId: this.sceneId,
      });
      const level = this.scene ? readSceneState(this.scene) : null;
      return {
        canEdit: canUseSceneWorkbench(),
        isNew: !this.sceneId,
        state: this.draft,
        ...browser,
        currentFolderId: this.folderId,
        currentFolderName: folder?.name ?? '루트',
        parentFolderId: folder?.folder?.id ?? '',
        path: workbenchFolderPath(folder),
        search: this.search,
        grid: this.gridPreview(),
        sizeText: this.draft.width && this.draft.height ? `${this.draft.width}×${this.draft.height}px` : '크기 미확인',
        luminosityText: Number(this.draft.luminosity ?? 0).toFixed(2),
        darknessText: Number(this.draft.darkness ?? 0).toFixed(2),
        backgroundColor: SCENE_BACKGROUND_COLOR,
        colorFixedNote: level && level.backgroundColor && level.backgroundColor !== SCENE_BACKGROUND_COLOR
          ? `지금 배경색 ${level.backgroundColor} → 저장하면 검은색으로 바뀝니다.` : null,
      };
    }

    _onRender(context, options) {
      super._onRender?.(context, options);
      const root = this.element;
      this.renderedDraft = this.draft;
      bindWorkbenchLayout(this);
      this.bindSceneDragDrop();
      const refreshGrid = () => {
        this.capture();
        const preview = this.gridPreview();
        const out = root.querySelector('[data-grid-preview]');
        if (out) {
          out.textContent = preview.text;
          out.classList.toggle('is-error', !preview.ok);
        }
      };
      root.querySelector('[name="sceneColumns"]')?.addEventListener('input', refreshGrid);
      for (const [name, target] of [['sceneLuminosity', '[data-luminosity-value]'], ['sceneDarkness', '[data-darkness-value]']]) {
        const input = root.querySelector(`[name="${name}"]`);
        input?.addEventListener('input', () => {
          const out = root.querySelector(target);
          if (out) out.textContent = Number(input.value).toFixed(2);
        });
      }
      const search = root.querySelector('[name="sceneSearch"]');
      search?.addEventListener('input', () => {
        this.search = search.value;
        const words = this.search.toLowerCase().split(/\s+/).filter(Boolean);
        for (const row of root.querySelectorAll('[data-scene-browser-row]')) row.hidden = !words.every((word) => row.dataset.name.toLowerCase().includes(word));
      });
      search?.dispatchEvent(new Event('input'));
      root.querySelector('[name="sceneSrc"]')?.addEventListener('change', async (event) => {
        await this.applyBackground(event.target.value.trim(), null);
      });
    }

    async applyBackground(src, entry) {
      this.capture();
      this.draft.src = src;
      let size = entry?.width && entry?.height ? { width: entry.width, height: entry.height } : null;
      if (!size && src) size = await measureImage(src);
      this.draft.width = size?.width ?? null;
      this.draft.height = size?.height ?? null;
      this.renderedDraft = null;
      if (!this.draft.name && entry) this.draft.name = sceneNameFromEntry(entry);
      // 새로 고른 그림이면 기존 씬에서 가장 흔한 50px 격자를 기준으로 칸 수를 먼저 채운다.
      if (size && (!this.draft.columns || !this.sceneId)) this.draft.columns = Math.max(1, Math.round(size.width / COMMON_GRID_SIZE));
      await this.render({ force: true });
    }

    clearSceneDropHighlights() {
      for (const target of this.element.querySelectorAll('[data-scene-drop-folder]')) target.classList.remove('is-drop-target');
    }

    bindSceneDragDrop() {
      if (!canUseSceneWorkbench()) return;
      for (const row of this.element.querySelectorAll('[data-scene-id][draggable="true"]')) {
        row.addEventListener('dragstart', (event) => {
          const scene = globalThis.game.scenes.get(row.dataset.sceneId);
          if (!scene) {
            event.preventDefault();
            return;
          }
          event.dataTransfer.setData('text/plain', JSON.stringify(scene.toDragData()));
          event.dataTransfer.effectAllowed = 'copyMove';
        });
        row.addEventListener('dragend', () => this.clearSceneDropHighlights());
      }
      for (const target of this.element.querySelectorAll('[data-scene-drop-folder]')) {
        target.addEventListener('dragover', (event) => {
          if (!Array.from(event.dataTransfer?.types ?? []).includes('text/plain')) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'move';
          this.clearSceneDropHighlights();
          target.classList.add('is-drop-target');
        });
        target.addEventListener('dragleave', (event) => {
          if (!target.contains(event.relatedTarget)) target.classList.remove('is-drop-target');
        });
        target.addEventListener('drop', (event) => this.onSceneDrop(event));
      }
    }

    async onSceneDrop(event) {
      event.preventDefault();
      event.stopPropagation();
      this.clearSceneDropHighlights();
      const destination = event.currentTarget?.dataset?.sceneDropFolder;
      if (destination === undefined || this.movingScene || !canUseSceneWorkbench()) return false;
      let scene;
      try {
        const data = JSON.parse(event.dataTransfer?.getData('text/plain') ?? '');
        if (data?.type !== 'Scene') return false;
        scene = globalThis.game.scenes.get(/^Scene\.([^.]+)$/.exec(data.uuid ?? '')?.[1]);
      } catch {
        return false;
      }
      if (!scene) return false;
      const folderId = destination || null;
      const folder = folderId ? globalThis.game.folders.get(folderId) : null;
      if (folderId && folder?.type !== 'Scene') {
        globalThis.ui?.notifications?.warn?.('이동할 씬 폴더를 찾을 수 없습니다.');
        return false;
      }
      if ((scene.folder?.id ?? null) === folderId) return false;
      this.movingScene = true;
      try {
        requireWriteResult(await scene.update({ folder: folderId }), '씬 폴더 이동');
        globalThis.ui?.notifications?.info?.(`「${scene.name}」 씬을 ${folder?.name ?? '최상위'}로 이동했습니다.`);
        await this.render({ force: true });
        return true;
      } catch (error) {
        globalThis.ui?.notifications?.error?.(`씬 이동에 실패했습니다: ${error.message}`);
        return false;
      } finally {
        this.movingScene = false;
      }
    }

    static async _openSceneFolder(event, target) {
      event.preventDefault();
      this.setFolder(target.dataset.folderId);
      await this.render({ force: true });
    }

    static async _goSceneParentFolder(event) {
      event.preventDefault();
      this.setFolder(this.folder?.folder?.id);
      await this.render({ force: true });
    }

    static async _createSceneFolder(event) {
      event.preventDefault();
      if (!canUseSceneWorkbench()) return;
      createFolderInWorkbench({
        type: 'Scene',
        parent: this.folderId,
        afterCreate: () => this.render({ force: true }),
      });
    }

    static async _editSceneFolder(event) {
      event.preventDefault();
      if (!canUseSceneWorkbench() || !this.folder) return;
      editDocument(
        this.folder,
        { roots: ['name', 'color', 'folder', 'sorting', 'flags'], afterSave: () => this.render({ force: true }) },
      );
    }

    static async _deleteSceneFolder(event) {
      event.preventDefault();
      const { folder } = this;
      if (!folder || !canUseSceneWorkbench()) return;
      const ok = await DialogV2.confirm({
        window: { title: '폴더 삭제' },
        content: '<p>폴더를 삭제하고 내용은 상위 폴더로 옮기시겠습니까?</p>',
        rejectClose: false,
      });
      if (!ok) return;
      await folder.delete({ deleteSubfolders: false, deleteContents: false });
      await this.render({ force: true });
    }

    static async _duplicateScene(event) {
      event.preventDefault();
      const { scene } = this;
      if (!scene || !canUseSceneWorkbench()) return;
      try {
        const copy = requireWriteResult(
          await scene.clone({ name: `${scene.name} (복사본)`, active: false }, { save: true }),
          '씬 복제',
        );
        this.selectSceneById(copy.id);
        globalThis.ui?.notifications?.info?.(`「${copy.name}」 씬을 만들었습니다.`);
        await this.render({ force: true });
      } catch (error) {
        globalThis.ui?.notifications?.error?.(`씬 복제에 실패했습니다: ${error.message}`);
      }
    }

    static async _selectScene(event, target) {
      event.preventDefault();
      this.selectSceneById(target.dataset.sceneId);
      showWorkbenchForm(this);
      await this.render({ force: true });
    }

    static async _newScene(event) {
      event.preventDefault();
      this.selectSceneById(null);
      showWorkbenchForm(this);
      await this.render({ force: true });
    }

    static async _pickBackground(event) {
      event.preventDefault();
      if (!canUseSceneWorkbench()) return;
      this.capture();
      galleryOpener({
        kind: 'map',
        current: this.draft.src,
        targetLabel: `${this.draft.name || '새 씬'} · 배경 이미지`,
        onSelect: (url, entry) => this.applyBackground(url, entry),
        onPickLocal: async () => {
          const FilePicker = globalThis.CONFIG?.ux?.FilePicker ?? globalThis.foundry?.applications?.apps?.FilePicker;
          if (!FilePicker) return;
          await new FilePicker({ type: 'image', current: this.draft.src, callback: (path) => this.applyBackground(path, null) }).browse();
        },
      });
    }

    static async _viewScene(event) {
      event.preventDefault();
      await this.scene?.view?.();
    }

    static async _deleteScene(event) {
      event.preventDefault();
      const scene = this.scene;
      if (!scene || !canUseSceneWorkbench()) return;
      const ok = await DialogV2.confirm({
        window: { title: '씬 삭제' },
        content: `<p>「${foundry.utils.escapeHTML?.(scene.name) ?? scene.name}」 씬을 삭제하시겠습니까? 씬 안의 토큰·벽·조명도 함께 지워집니다.</p>`,
      });
      if (!ok) return;
      await scene.delete();
      this.selectSceneById(null);
      globalThis.ui?.notifications?.info?.('씬을 삭제했습니다.');
      await this.render({ force: true });
    }

    static async _save(event) {
      event.preventDefault();
      if (this.saving || !canUseSceneWorkbench()) return;
      this.capture();
      this.saving = true;
      try {
        let scene = this.scene;
        const oldSrc = sceneBackgroundBeforeSave(scene);
        if (!scene) {
          scene = await globalThis.CONFIG.Scene.documentClass.create({ ...sceneCreateData(this.draft), folder: this.folder?.id ?? null });
          if (!scene) throw new Error('씬을 만들지 못했습니다.');
        } else {
          await scene.update(sceneUpdateData(this.draft));
        }
        const { levelId, previousSrc } = await saveSceneLevelBackground(
          scene,
          sceneLevelUpdate(this.draft.src),
          oldSrc,
        );
        const thumbResult = await refreshSceneThumbnail(
          scene,
          { levelId, previousSrc, nextSrc: this.draft.src },
        );
        this.selectSceneById(scene.id);
        globalThis.ui?.notifications?.info?.(`「${scene.name}」 씬을 저장했습니다.`);
        if (thumbResult.reason) globalThis.ui?.notifications?.warn?.(`목록 썸네일을 만들지 못했습니다: ${thumbResult.reason}`);
        await this.render({ force: true });
      } catch (error) {
        globalThis.ui?.notifications?.error?.(error.message);
      } finally {
        this.saving = false;
      }
    }

    async close(options = {}) {
      if (sceneWorkbench === this) sceneWorkbench = null;
      return super.close(options);
    }
  }
  SceneWorkbenchClass = NihilSceneWorkbench;
  return SceneWorkbenchClass;
}

export function openSceneWorkbench({ sceneId = null } = {}) {
  if (!canUseSceneWorkbench()) return null;
  const Class = getSceneWorkbenchClass();
  if (sceneWorkbench?.rendered) {
    if (sceneId) sceneWorkbench.selectSceneById(sceneId);
    sceneWorkbench.render({ force: true });
    sceneWorkbench.bringToFront?.();
    return sceneWorkbench;
  }
  sceneWorkbench = new Class({ sceneId });
  sceneWorkbench.render({ force: true });
  return sceneWorkbench;
}

// 저장·이동 중에는 끝난 뒤 직접 다시 그리므로 건너뛴다.
export function refreshSceneWorkbench() {
  if (!sceneWorkbench?.rendered || sceneWorkbench.saving || sceneWorkbench.movingScene) return false;
  refreshWorkbenchInBackground(sceneWorkbench);
  return true;
}

export function isSceneWorkbenchOpen() {
  return Boolean(sceneWorkbench?.rendered);
}

export async function toggleSceneWorkbench() {
  if (isSceneWorkbenchOpen()) return sceneWorkbench.close();
  return openSceneWorkbench();
}
