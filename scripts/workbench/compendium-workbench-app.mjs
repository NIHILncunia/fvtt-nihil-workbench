import {
  bindWorkbenchLayout,
  refreshWorkbenchInBackground,
  WorkbenchLayoutMixin,
} from './workbench-layout.mjs';
import { isWorkbenchUser } from '../shared/workbench-access.mjs';
import {
  createPackDocument,
  deletePackDocument,
  duplicatePackDocument,
  modulePackChoices,
  packEditAllowed,
  requireModulePack,
  workbenchModuleIds,
} from './compendium-adapter.mjs';
import {
  openPackActorWorkbench,
  refreshPackActorWorkbenches,
} from './actor-workbench-app.mjs';
import {
  openPackItemWorkbench,
  refreshPackItemWorkbenches,
} from './workbench-app.mjs';
import { createFolderInWorkbench, itemTypeChoices } from './item-library.mjs';
import {
  moduleNavigationNode,
  packFolderNavigation,
  resolveNavigation,
  scopedPackEntries,
} from './compendium-navigation.mjs';
import { lockWorkbenchControls } from './save-state.mjs';
import {
  addFolderRow,
  addPackRow,
  canEditModuleManifest,
  describeModuleChange,
  folderDepth,
  folderPathLabel,
  manifestFromDraft,
  MAX_FOLDER_DEPTH,
  moduleDraftFromSource,
  newModuleDraft,
  PACK_TYPES,
  packTypeLabel,
  removeFolderRow,
  removePackRow,
  slugifyModuleId,
  validateModuleDraft,
  WORKBENCH_MODULE_ID,
} from './module-manifest.mjs';
import {
  applyModuleChanges,
  nextModuleConfiguration,
  openApplyOverlay,
  rememberAdminPassword,
  rememberedAdminPassword,
  removeDeletedModuleFolders,
  storeApplyResult,
  withoutModulePackConfig,
} from './module-apply.mjs';

let WorkbenchClass;
let workbench;
const AUTHORS = new Set(['rDepyiOStMqbIYMg', 'rXB1GcSui4mDsgAn']);
const NEW_MODULE = '__new__';

export function compendiumCreationTypes(documentName) {
  return documentName === 'Actor'
    ? { character: 'PC', npc: 'NPC' }
    : itemTypeChoices();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function moduleObject(id) {
  return globalThis.game?.modules?.get?.(id) ?? null;
}

function moduleSourceOf(id) {
  const module = moduleObject(id);
  if (!module) return null;
  return typeof module.toObject === 'function' ? module.toObject() : structuredClone(module);
}

function systemDefaults() {
  const game = globalThis.game ?? {};
  return {
    systemId: game.system?.id ?? '',
    systemVersion: game.system?.version ?? '',
    coreGeneration: String(game.release?.generation ?? '13'),
    author: game.user?.name ?? '',
  };
}

export function getCompendiumWorkbenchClass() {
  if (WorkbenchClass) return WorkbenchClass;
  const { ApplicationV2, HandlebarsApplicationMixin } =
    globalThis.foundry.applications.api;
  WorkbenchClass = class CompendiumWorkbench extends (
    WorkbenchLayoutMixin(HandlebarsApplicationMixin(ApplicationV2))
  ) {
    static DEFAULT_OPTIONS = {
      id: 'ncm-compendium-workbench',
      classes: ['ncm-workbench', 'ncm-compendium-workbench'],
      tag: 'form',
      window: { title: 'Nihil Workbench · 컴펜디움 워크벤치', resizable: true },
      position: { width: 1100, height: 760 },
      actions: {
        choose: this._choose,
        navigate: this._navigate,
        refresh: this._refresh,
        toggleLock: this._toggleLock,
        create: this._create,
        createPackFolder: this._createPackFolder,
        edit: this._edit,
        duplicateEntry: this._duplicateEntry,
        deleteEntry: this._deleteEntry,
        page: this._page,
        switchTab: this._tab,
        newModule: this._newModule,
        addFolder: this._addFolder,
        removeFolder: this._removeFolder,
        addPack: this._addPack,
        removePack: this._removePack,
        stageModule: this._stageModule,
        resetModule: this._resetModule,
        discardNewModule: this._discardNewModule,
        deleteModule: this._deleteModule,
        unstage: this._unstage,
        applyModules: this._applyModules,
      },
      form: {
        handler: this._choose,
        closeOnSubmit: false,
        submitOnChange: false,
      },
    };
    static PARTS = {
      main: {
        template:
          'modules/nihil-compendium-module/templates/workbench/compendium-workbench.hbs',
      },
    };
    moduleId = '';
    packId = '';
    folderId = null;
    navigationPath = [];
    query = '';
    page = 0;
    tab = 'entry';
    busy = false;
    drafts = new Map();
    moduleDrafts = new Map();
    changes = new Map();
    editingId = '';
    moduleErrors = [];
    error = '';

    get draftKey() {
      return this.folderId ? `${this.packId}:${this.folderId}` : this.packId;
    }

    selectModule(id) {
      this.navigationPath = id ? [`module:${id}`] : [];
      this.moduleId = id;
      this.editingId = id;
      this.packId = '';
      this.folderId = null;
      this.query = '';
      this.page = 0;
    }

    captureDraft() {
      if (this.busy || !this.element?.querySelector) return;
      this.captureModuleDraft();
      const password = this.element.querySelector('[name=adminPassword]');
      if (password) this.adminPassword = password.value;
      const remember = this.element.querySelector('[name=rememberPassword]');
      if (remember) this.rememberPassword = Boolean(remember.checked);
      if (!this.packId) return;
      const name = this.element.querySelector('[name=packEntryName]');
      if (!name) return;
      this.drafts.set(
        this.draftKey,
        {
          name: name.value,
          type: this.element.querySelector('[name=packEntryType]')?.value,
          img: this.element.querySelector('[name=packEntryImg]')?.value ?? '',
        },
      );
    }

    // Reads the module definition inputs back into the draft being edited.
    captureModuleDraft() {
      const root = this.element?.querySelector?.('[data-module-editor]');
      if (!root) return;
      const draft = this.moduleDrafts.get(root.dataset.moduleEditor);
      if (!draft) return;
      const value = (name) => root.querySelector(`[name="${name}"]`);
      const text = (
        name,
        fallback,
      ) => value(name)?.value ?? fallback;
      if (draft.isNew) draft.id = slugifyModuleId(text('mod.id', draft.id)) || text('mod.id', draft.id);
      draft.title = text('mod.title', draft.title);
      draft.description = text('mod.description', draft.description);
      draft.version = text('mod.version', draft.version);
      draft.authors = text('mod.authors', draft.authors);
      for (const key of ['minimum', 'verified', 'maximum'])
        draft.compatibility[key] = text(`mod.compat.${key}`, draft.compatibility[key]);
      const systemToggle = value('mod.system.enabled');
      if (systemToggle) draft.system.enabled = Boolean(systemToggle.checked);
      draft.system.id = text('mod.system.id', draft.system.id);
      draft.system.minimum = text('mod.system.minimum', draft.system.minimum);
      draft.system.verified = text('mod.system.verified', draft.system.verified);
      draft.requires = text('mod.requires', draft.requires);
      for (const row of draft.folders) {
        row.name = text(`folder.${row.key}.name`, row.name);
        row.parentKey = text(`folder.${row.key}.parent`, row.parentKey);
        const color = text(`folder.${row.key}.color`, row.color);
        row.color = color === '#000000' ? '' : color;
      }
      for (const pack of draft.packs) {
        if (!pack.existing) {
          pack.name = text(`pack.${pack.key}.name`, pack.name).trim();
          pack.type = text(`pack.${pack.key}.type`, pack.type);
        }
        pack.label = text(`pack.${pack.key}.label`, pack.label);
        pack.folderKey = text(`pack.${pack.key}.folder`, pack.folderKey);
      }
    }

    async render(options = {}) {
      if (this.busy) return this;
      this.captureDraft();
      return super.render(options);
    }

    async close(options = {}) {
      if (this.busy) return this;
      this.captureDraft();
      const unsaved = Array.from(this.drafts.values()).some(
        (draft) => draft.name.trim() || draft.img.trim(),
      );
      const pending = this.changes.size > 0;
      if (
        (unsaved || pending) &&
        !(await globalThis.foundry.applications.api.DialogV2.confirm({
          window: { title: '컴펜디움 워크벤치 닫기' },
          content: pending
            ? '<p>적용하지 않은 모듈 변경이 있습니다. 버리고 닫으시겠습니까?</p>'
            : '<p>아직 등록하지 않은 입력을 버리고 닫으시겠습니까?</p>',
        }))
      )
        return this;
      return super.close(options);
    }

    get canManageModules() {
      return Boolean(globalThis.game?.user?.isGM);
    }

    // 워크벤치 자신은 지우면 이 창도 사라지므로 제외한다.
    canDeleteModule(id) {
      return this.canManageModules && id !== WORKBENCH_MODULE_ID && workbenchModuleIds().includes(id);
    }

    moduleOptions() {
      const options = workbenchModuleIds().map((id) => {
        const module = moduleObject(id);
        const change = this.changes.get(id);
        return {
          value: id,
          label: `${module?.title ?? id}${module?.active === false ? ' · 비활성' : ''}${change ? ' · 수정 대기' : ''}`,
        };
      });
      for (const change of this.changes.values()) {
        if (change.action === 'create')
          options.push({ value: change.id, label: `${change.manifest.title} · 새 모듈(적용 대기)` });
      }
      if (this.moduleDrafts.has(NEW_MODULE))
        options.push({ value: NEW_MODULE, label: '새 모듈 (작성 중)' });
      return options;
    }

    // Returns the draft for the module being edited, creating it from the installed manifest.
    moduleDraft(id = this.editingId) {
      if (this.moduleDrafts.has(id)) return this.moduleDrafts.get(id);
      const source = moduleSourceOf(id);
      if (!source) return null;
      const draft = moduleDraftFromSource(
        source,
        { systemId: globalThis.game?.system?.id },
      );
      this.moduleDrafts.set(
        id,
        draft,
      );
      return draft;
    }

    moduleContext() {
      const id = this.editingId;
      if (!id) return { editable: false, reason: '왼쪽 목록에서 관리할 모듈을 선택하십시오.' };
      const pendingCreate = this.changes.get(id)?.action === 'create';
      const source = pendingCreate ? this.changes.get(id).manifest : moduleSourceOf(id);
      const isNew = id === NEW_MODULE || pendingCreate;
      const editable = this.canManageModules && (isNew || canEditModuleManifest(source));
      const draft = editable ? this.moduleDraft(id) : null;
      const reason = !this.canManageModules
        ? '모듈 정의는 GM만 바꿀 수 있습니다.'
        : id === WORKBENCH_MODULE_ID
          ? '워크벤치 모듈은 저장소에서 관리하므로 정의는 여기서 바꾸지 않습니다. 항목 등록·편집만 할 수 있습니다.'
          : '이 모듈은 워크벤치가 만든 모듈이 아니어서 정의를 바꾸지 않습니다.';
      if (!draft)
        return { editable: false, reason, title: source?.title ?? id, id };
      const folderOptions = (exclude) => [
        { value: '', label: '(최상위)' },
        ...draft.folders
          .filter((row) => !exclude || (row.key !== exclude && !this.isDescendant(draft, row.key, exclude)))
          .map((row) => ({ value: row.key, label: folderPathLabel(draft.folders, row.key) })),
      ];
      return {
        editable: true,
        key: id,
        id: draft.id,
        isNew: draft.isNew,
        draft,
        staged: this.changes.has(id) || (draft.isNew && this.changes.has(draft.id)),
        folders: draft.folders.map((row) => ({
          ...row,
          depth: folderDepth(draft.folders, row.key),
          canAddChild: folderDepth(draft.folders, row.key) < MAX_FOLDER_DEPTH,
          parents: folderOptions(row.key).map((option) => ({ ...option, selected: option.value === (row.parentKey || '') })),
        })),
        packs: draft.packs.map((pack) => ({
          ...pack,
          typeLabel: packTypeLabel(pack.type),
          types: PACK_TYPES.map((type) => ({ ...type, selected: type.value === pack.type })),
          folders: folderOptions(null).map((option) => ({ ...option, selected: option.value === (pack.folderKey || '') })),
        })),
        errors: this.moduleErrors,
      };
    }

    isDescendant(
      draft,
      key,
      ancestor,
    ) {
      const byKey = new Map(draft.folders.map((row) => [row.key, row]));
      let current = byKey.get(key);
      const seen = new Set();
      while (current?.parentKey && !seen.has(current.key)) {
        seen.add(current.key);
        if (current.parentKey === ancestor) return true;
        current = byKey.get(current.parentKey);
      }
      return false;
    }

    async _prepareContext() {
      const moduleIds = workbenchModuleIds();
      const roots = this.moduleOptions().map(option => moduleNavigationNode(
        option,
        moduleObject(option.value) ?? this.changes.get(option.value)?.manifest,
        moduleIds.includes(option.value) ? modulePackChoices(option.value, { allTypes: true }) : [],
      ));
      let navigation = resolveNavigation(roots, this.navigationPath);
      const choice = navigation.trail.find(node => node.kind === 'pack')?.choice;
      const pack = choice
        ? requireModulePack(
          choice.id,
          choice.documentName,
          { allTypes: true },
        )
        : null;
      const index = pack
        ? await pack.getIndex({ fields: ['type', 'img', 'folder'] })
        : new Map();
      const folders = packFolderNavigation(pack?.folders);
      if (pack) {
        navigation.trail.find(node => node.kind === 'pack').children = folders.children;
        navigation = resolveNavigation(roots, this.navigationPath);
      }
      const previousModule = this.moduleId;
      this.navigationPath = navigation.trail.map(node => node.key);
      this.moduleId = navigation.trail[0]?.id ?? '';
      this.packId = choice?.id ?? '';
      this.folderId = navigation.trail.at(-1)?.kind === 'folder' ? navigation.trail.at(-1).id : null;
      if (this.moduleId !== previousModule) {
        this.editingId = this.moduleId;
        this.moduleErrors = [];
      }
      const knownModule = moduleIds.includes(this.moduleId);
      const nativePack = Boolean(pack && !['Actor', 'Item'].includes(pack.documentName));
      const matches = pack ? scopedPackEntries(index, folders, this.folderId, this.query) : [];
      const pages = Math.max(
        1,
        Math.ceil(matches.length / 100),
      );
      this.page = Math.min(
        this.page,
        pages - 1,
      );
      const types = pack && !nativePack ? compendiumCreationTypes(pack.documentName) : {};
      const draft = this.drafts.get(this.draftKey) ?? {
        name: '',
        img: '',
        type: Object.keys(types)[0],
      };
      const canWrite = Boolean(
        pack && packEditAllowed(
          pack.collection,
          pack.documentName,
          { allTypes: true },
        ),
      );
      if (!this.canManageModules && this.tab !== 'entry') this.tab = 'entry';
      const changes = Array.from(this.changes.values()).map((change) => ({
        id: change.id,
        lines: describeModuleChange(change),
      }));
      if (this.adminPassword === undefined) this.adminPassword = rememberedAdminPassword();
      if (this.rememberPassword === undefined) this.rememberPassword = true;
      return {
        pendingModule: Boolean(this.moduleId && !knownModule),
        moduleId: this.moduleId,
        breadcrumbs: [{ name: '내 모듈', depth: 0 }, ...navigation.trail.map((node, index) => ({
          name: node.name, depth: index + 1,
        }))],
        currentName: navigation.trail.at(-1)?.name ?? '내 모듈',
        hasParent: navigation.trail.length > 0,
        parentDepth: Math.max(0, navigation.trail.length - 1),
        navigationEntries: navigation.children.map((node) => ({
          ...node,
          canDelete: node.kind === 'module' && this.canDeleteModule(node.id),
        })),
        canDeleteModule: this.canDeleteModule(this.moduleId),
        pack: choice,
        nativePack,
        query: this.query,
        entries: matches
          .slice(
            this.page * 100,
            (this.page + 1) * 100,
          )
          .map((entry) => ({
            id: entry._id ?? entry.id,
            name: entry.name,
            img: entry.img,
            type: types[entry.type] ?? entry.type ?? choice.typeLabel,
            folderPath: entry.folderPath,
            canWrite: canWrite && !nativePack,
          })),
        types: Object.entries(types).map(([value, label]) => ({
          value,
          label,
          selected: value === draft.type,
        })),
        draft,
        canWrite,
        canToggleLock: Boolean(pack && globalThis.game.user.isGM),
        canManageModules: this.canManageModules,
        tabs: [
          { id: 'entry', label: '항목 등록' },
          ...(this.canManageModules
            ? [
              { id: 'module', label: '모듈·팩·폴더' },
              { id: 'apply', label: `적용 대기${this.changes.size ? ` (${this.changes.size})` : ''}` },
            ]
            : []),
        ].map((tab) => ({ ...tab, active: tab.id === this.tab })),
        tab: this.tab,
        isEntryTab: this.tab === 'entry',
        isModuleTab: this.tab === 'module',
        isApplyTab: this.tab === 'apply',
        module: this.tab === 'module' ? this.moduleContext() : null,
        changes,
        adminPassword: this.adminPassword,
        rememberPassword: this.rememberPassword,
        error: this.error,
        total: matches.length,
        pageLabel: `${this.page + 1} / ${pages}`,
        hasPrevious: this.page > 0,
        hasNext: this.page < pages - 1,
      };
    }

    _onRender(
      context,
      options,
    ) {
      super._onRender(
        context,
        options,
      );
      bindWorkbenchLayout(this);
      for (const control of this.element.querySelectorAll('[data-rerender]')) {
        control.addEventListener(
          'change',
          () => this.render({ force: true }),
        );
      }
    }

    static async _choose(event) {
      event.preventDefault();
      if (this.busy) return;
      this.captureDraft();
      this.query = this.element.querySelector('[name=packSearch]')?.value ?? '';
      this.page = 0;
      this.error = '';
      await this.renderNavigation();
    }

    static async _navigate(event, target) {
      event.preventDefault();
      if (this.busy) return;
      this.captureDraft();
      const { navKey, navDepth } = target.dataset;
      this.navigationPath = navKey
        ? [...this.navigationPath, navKey]
        : this.navigationPath.slice(0, Number(navDepth));
      this.query = '';
      this.page = 0;
      this.error = '';
      if (navKey?.startsWith('pack:') || navKey?.startsWith('folder:')) this.tab = 'entry';
      await this.renderNavigation();
    }

    async renderNavigation() {
      // The old DOM belongs to the previous location; skip recapturing its inputs.
      const list = this.element?.querySelector?.('[data-workbench-scroll="list"]');
      if (list) list.scrollTop = 0;
      this.busy = true;
      const unlock = lockWorkbenchControls(this);
      try {
        await super.render({ force: true });
      } catch (error) {
        this.error = error.message;
        globalThis.ui?.notifications?.error?.(error.message);
      } finally {
        unlock();
        this.busy = false;
      }
    }

    static async _refresh(event) {
      event.preventDefault();
      await this.render({ force: true });
      refreshPackActorWorkbenches();
      refreshPackItemWorkbenches();
    }

    static async _tab(
      event,
      target,
    ) {
      event.preventDefault();
      if (this.busy) return;
      this.tab = target.dataset.tab;
      await this.render({ force: true });
    }

    static async _toggleLock(event) {
      event.preventDefault();
      if (this.busy || !globalThis.game.user.isGM) return;
      const choice = modulePackChoices(this.moduleId, { allTypes: true }).find(
        (entry) => entry.id === this.packId,
      );
      if (!choice) return;
      this.captureDraft();
      const pack = requireModulePack(
        this.packId,
        choice.documentName,
        { allTypes: true },
      );
      this.busy = true;
      const unlock = lockWorkbenchControls(this);
      try {
        await pack.configure({ locked: !pack.locked });
      } catch (error) {
        this.error = error.message;
      } finally {
        unlock();
        this.busy = false;
      }
      await this.render({ force: true });
      refreshPackActorWorkbenches();
      refreshPackItemWorkbenches();
    }

    currentChoice() {
      const choice = modulePackChoices(this.moduleId, { allTypes: true }).find(
        (entry) => entry.id === this.packId,
      );
      if (!choice) throw new Error('컴펜디움을 다시 선택하십시오.');
      return choice;
    }

    async editEntry(id) {
      const choice = this.currentChoice();
      const pack = requireModulePack(
        this.packId,
        choice.documentName,
        { allTypes: true },
      );
      const document = await pack.getDocument(id);
      if (!document)
        throw new Error('항목이 삭제되었습니다. 목록을 다시 확인하십시오.');
      if (!['Actor', 'Item'].includes(choice.documentName)) return document.sheet?.render(true);
      return choice.documentName === 'Actor'
        ? openPackActorWorkbench(
          this.packId,
          id,
        )
        : openPackItemWorkbench(
          this.packId,
          id,
        );
    }

    static async _edit(
      event,
      target,
    ) {
      event.preventDefault();
      if (this.busy) return;
      try {
        await this.editEntry(target.dataset.entryId);
      } catch (error) {
        this.error = error.message;
        await this.render({ force: true });
      }
    }

    async runBusy(task) {
      this.captureDraft();
      this.busy = true;
      const unlock = lockWorkbenchControls(this);
      try {
        return await task();
      } catch (error) {
        this.error = error.message;
        return null;
      } finally {
        unlock();
        this.busy = false;
      }
    }

    static async _duplicateEntry(
      event,
      target,
    ) {
      event.preventDefault();
      if (this.busy) return;
      const id = target.dataset.entryId;
      const created = await this.runBusy(async () => {
        const choice = this.currentChoice();
        const copy = await duplicatePackDocument(
          this.packId,
          choice.documentName,
          id,
        );
        this.error = '';
        return copy;
      });
      await this.render({ force: true });
      if (created) globalThis.ui?.notifications?.info?.(`${created.name}을 만들었습니다.`);
    }

    static async _deleteEntry(
      event,
      target,
    ) {
      event.preventDefault();
      if (this.busy) return;
      const id = target.dataset.entryId;
      const name = target.dataset.entryName ?? id;
      const confirmed = await globalThis.foundry.applications.api.DialogV2.confirm({
        window: { title: '컴펜디움 항목 삭제' },
        content: `<p><strong>${escapeHtml(name)}</strong>을 컴펜디움에서 지웁니다. 되돌릴 수 없습니다.</p>`,
      });
      if (!confirmed) return;
      const deleted = await this.runBusy(async () => {
        const choice = this.currentChoice();
        const document = await deletePackDocument(
          this.packId,
          choice.documentName,
          id,
        );
        this.error = '';
        return document;
      });
      await this.render({ force: true });
      refreshPackActorWorkbenches();
      refreshPackItemWorkbenches();
      if (deleted) globalThis.ui?.notifications?.info?.(`${deleted.name}을 지웠습니다.`);
    }

    static async _create(event) {
      event.preventDefault();
      if (this.busy) return;
      this.captureDraft();
      const packId = this.packId;
      const choice = modulePackChoices(this.moduleId, { allTypes: true }).find(entry => entry.id === packId);
      if (!choice) return;
      const folderId = this.folderId;
      const draftKey = this.draftKey;
      if (!['Actor', 'Item'].includes(choice.documentName)) {
        try {
          const pack = requireModulePack(packId, choice.documentName, { write: true, allTypes: true });
          const created = await pack.documentClass.createDialog({ folder: folderId }, { pack: packId });
          if (created) await this.render({ force: true });
        } catch (error) {
          globalThis.ui?.notifications?.error?.(error.message);
        }
        return;
      }
      const draft = this.drafts.get(draftKey);
      this.busy = true;
      const unlock = lockWorkbenchControls(this);
      let created;
      try {
        if (
          !draft ||
          !(draft.type in compendiumCreationTypes(choice.documentName))
        )
          throw new Error('등록할 문서 유형을 선택하십시오.');
        created = await createPackDocument(
          packId,
          choice.documentName,
          {
            ...draft,
            folder: folderId,
          },
        );
        this.drafts.delete(draftKey);
        this.error = '';
      } catch (error) {
        this.error = error.message;
      } finally {
        unlock();
        this.busy = false;
      }
      // A successful registration clears only that pack's creation inputs.
      if (created) await super.prototype.render.call(
        this,
        { force: true },
      );
      else await this.render({ force: true });
      if (created) {
        globalThis.ui?.notifications?.info?.(
          `${created.name} · ${choice.name}에 등록했습니다.`,
        );
        try {
          await this.editEntry(created.id);
        } catch (error) {
          this.error = `등록은 완료했습니다. 목록에서 편집을 다시 여십시오. ${error.message}`;
          await this.render({ force: true });
        }
      }
    }

    static async _createPackFolder(event) {
      event.preventDefault();
      if (this.busy || !this.packId) return;
      try {
        const choice = this.currentChoice();
        const pack = requireModulePack(this.packId, choice.documentName, { write: true, allTypes: true });
        const parent = this.folderId;
        if (['Actor', 'Item'].includes(choice.documentName)) {
          return createFolderInWorkbench({
            type: choice.documentName, parent, pack: pack.collection,
            afterCreate: () => this.render({ force: true }),
          });
        }
        const FolderClass = globalThis.CONFIG?.Folder?.documentClass;
        const created = await FolderClass.createDialog(
          { type: choice.documentName, folder: parent },
          { pack: pack.collection },
        );
        if (created) await this.render({ force: true });
      } catch (error) {
        globalThis.ui?.notifications?.error?.(error.message);
      }
    }

    static async _page(
      event,
      target,
    ) {
      event.preventDefault();
      if (this.busy) return;
      this.page = Math.max(
        0,
        this.page + Number(target.dataset.direction),
      );
      await this.render({ force: true });
    }

    // Module definition editing. Nothing reaches the server until the apply step.
    static async _newModule(event) {
      event.preventDefault();
      if (this.busy || !this.canManageModules) return;
      this.captureDraft();
      if (!this.moduleDrafts.has(NEW_MODULE))
        this.moduleDrafts.set(
          NEW_MODULE,
          newModuleDraft(systemDefaults()),
        );
      this.selectModule(NEW_MODULE);
      this.tab = 'module';
      this.moduleErrors = [];
      await super.prototype.render.call(
        this,
        { force: true },
      );
    }

    editingDraft() {
      this.captureDraft();
      return this.moduleDrafts.get(this.editingId) ?? null;
    }

    async rerender() {
      await super.render({ force: true });
    }

    static async _addFolder(
      event,
      target,
    ) {
      event.preventDefault();
      const draft = this.editingDraft();
      if (!draft) return;
      addFolderRow(
        draft,
        target.dataset.parent ?? '',
      );
      await this.rerender();
    }

    static async _removeFolder(
      event,
      target,
    ) {
      event.preventDefault();
      const draft = this.editingDraft();
      if (!draft) return;
      removeFolderRow(
        draft,
        target.dataset.key,
      );
      await this.rerender();
    }

    static async _addPack(event) {
      event.preventDefault();
      const draft = this.editingDraft();
      if (!draft) return;
      addPackRow(draft);
      await this.rerender();
    }

    static async _removePack(
      event,
      target,
    ) {
      event.preventDefault();
      const draft = this.editingDraft();
      if (!draft) return;
      const pack = draft.packs.find((entry) => entry.key === target.dataset.key);
      if (
        pack?.existing &&
        !(await globalThis.foundry.applications.api.DialogV2.confirm({
          window: { title: '팩 제거' },
          content: `<p><strong>${escapeHtml(pack.label)}</strong> 팩을 모듈 정의에서 뺍니다. 적용하면 목록에서 사라지고, 팩 데이터 폴더는 모듈 폴더 안에 남습니다.</p>`,
        }))
      )
        return;
      removePackRow(
        draft,
        target.dataset.key,
      );
      await this.rerender();
    }

    static async _resetModule(event) {
      event.preventDefault();
      if (this.busy) return;
      const key = this.editingId;
      this.moduleDrafts.delete(key);
      if (key !== NEW_MODULE && this.changes.get(key)?.action !== 'create') this.changes.delete(key);
      this.moduleErrors = [];
      if (key === NEW_MODULE) {
        this.selectModule('');
      }
      await super.prototype.render.call(
        this,
        { force: true },
      );
    }

    static async _stageModule(event) {
      event.preventDefault();
      if (this.busy || !this.canManageModules) return;
      const draft = this.editingDraft();
      if (!draft) return;
      const key = this.editingId;
      const existingIds = [
        ...Array.from(globalThis.game?.modules?.keys?.() ?? []),
        ...Array.from(this.changes.values())
          .filter((change) => change.action === 'create' && change.id !== key)
          .map((change) => change.id),
      ];
      this.moduleErrors = validateModuleDraft(
        draft,
        { existingIds },
      );
      if (!this.moduleErrors.length) {
        if (draft.isNew) {
          if (key !== draft.id) this.changes.delete(key);
          const manifest = manifestFromDraft(draft);
          this.changes.set(
            draft.id,
            { action: 'create', id: draft.id, title: manifest.title, manifest },
          );
          this.moduleDrafts.delete(key);
          this.moduleDrafts.set(
            draft.id,
            draft,
          );
          this.selectModule(draft.id);
        } else {
          const before = moduleSourceOf(draft.id);
          const change = {
            action: 'update',
            id: draft.id,
            title: draft.title,
            before,
            manifest: manifestFromDraft(
              draft,
              before,
            ),
          };
          if (!describeModuleChange(change).length) {
            this.changes.delete(draft.id);
            this.moduleErrors = ['바뀐 내용이 없습니다.'];
          } else this.changes.set(
            draft.id,
            change,
          );
        }
        if (!this.moduleErrors.length)
          globalThis.ui?.notifications?.info?.('적용 대기에 담았습니다. 「적용 대기」 탭에서 한꺼번에 적용합니다.');
      }
      await this.rerender();
    }

    static async _discardNewModule(event) {
      event.preventDefault();
      if (this.busy) return;
      this.captureDraft();
      this.moduleDrafts.delete(this.editingId);
      this.changes.delete(this.editingId);
      this.selectModule('');
      await this.rerender();
    }

    // 모듈 폴더를 서버 PC에서 완전히 지운다. 내용을 보여 주고 묻고, 모듈 ID를 직접 입력해야 진행한다.
    static async _deleteModule(
      event,
      target,
    ) {
      event.preventDefault();
      const id = target?.dataset?.moduleId || this.moduleId;
      if (this.busy || !this.canDeleteModule(id)) return;
      this.captureDraft();
      const { DialogV2 } = globalThis.foundry.applications.api;
      const title = moduleObject(id)?.title ?? id;
      const packs = Array.from(globalThis.game.packs ?? []).filter((pack) => pack.collection?.startsWith(`${id}.`));
      const packList = packs
        .map((pack) => `<li>${pack.folder ? `${escapeHtml(pack.folder.name)} / ` : ''}${escapeHtml(pack.title ?? pack.metadata?.label ?? pack.collection)} · ${pack.index?.size ?? 0}개</li>`)
        .join('');
      const dependents = Array.from(globalThis.game.modules?.values?.() ?? [])
        .filter((module) => module.active && Array.from(module.relationships?.requires ?? []).some((entry) => entry.id === id))
        .map((module) => module.title ?? module.id);
      const others = Array.from(this.changes.keys()).filter((key) => key !== id).length;
      const agreed = await DialogV2.confirm({
        window: { title: '모듈 완전 삭제' },
        content: `<p><strong>${escapeHtml(title)}</strong> (${escapeHtml(id)}) 모듈을 서버 PC에서 완전히 지웁니다. 되돌릴 수 없습니다.</p>
          ${packList ? `<p>함께 지워지는 컴펜디움</p><ul>${packList}</ul>` : '<p>이 모듈에는 컴펜디움이 없습니다.</p>'}
          ${dependents.length ? `<p><strong>이 모듈이 필요한 다른 모듈:</strong> ${escapeHtml(dependents.join(', '))}</p>` : ''}
          ${others ? `<p>적용 대기 중인 다른 변경 ${others}건은 적용되지 않고 사라집니다.</p>` : ''}
          <p>월드를 잠시 내렸다가 다시 올리므로 접속한 모든 사용자의 연결이 끊깁니다.</p>`,
        yes: { label: '계속' },
        no: { label: '취소', default: true },
        rejectClose: false,
      });
      if (!agreed) return;
      const answer = await DialogV2.prompt({
        window: { title: '정말 삭제하시겠습니까?' },
        content: `<p>삭제하려면 모듈 ID <strong>${escapeHtml(id)}</strong>를 그대로 입력하십시오.</p>
          <label>모듈 ID<input type="text" name="confirmModuleId" autocomplete="off" autofocus></label>
          <label>서버 관리자 비밀번호<input type="password" name="adminPassword" value="${escapeHtml(this.adminPassword ?? '')}" autocomplete="current-password"></label>`,
        ok: {
          label: '완전히 삭제',
          icon: 'fa-solid fa-trash',
          callback: (_event, button) => ({
            id: button.form.elements.confirmModuleId.value.trim(),
            password: button.form.elements.adminPassword.value,
          }),
        },
        rejectClose: false,
      });
      if (!answer) return;
      const problem = answer.id !== id
        ? '모듈 ID가 달라서 삭제하지 않았습니다.'
        : !answer.password ? '서버 관리자 비밀번호가 없어 삭제하지 않았습니다.' : '';
      if (problem) {
        globalThis.ui?.notifications?.warn?.(problem);
        return;
      }
      await this.applyChanges(
        [{ action: 'delete', id, title }],
        answer.password,
      );
    }

    static async _unstage(
      event,
      target,
    ) {
      event.preventDefault();
      if (this.busy) return;
      const id = target.dataset.moduleId;
      const change = this.changes.get(id);
      this.changes.delete(id);
      if (change?.action === 'create') this.moduleDrafts.set(
        NEW_MODULE,
        this.moduleDrafts.get(id) ?? this.moduleDrafts.get(NEW_MODULE),
      );
      if (change?.action === 'create') this.moduleDrafts.delete(id);
      await this.rerender();
    }

    static async _applyModules(event) {
      event.preventDefault();
      if (this.busy || !this.canManageModules || !this.changes.size) return;
      this.captureDraft();
      const password = this.adminPassword ?? '';
      if (!password) {
        this.error = '서버 관리자 비밀번호를 입력하십시오.';
        await this.rerender();
        return;
      }
      const changes = Array.from(this.changes.values());
      const list = changes
        .flatMap((change) => describeModuleChange(change))
        .map((line) => `<li>${escapeHtml(line.trim())}</li>`)
        .join('');
      const confirmed = await globalThis.foundry.applications.api.DialogV2.confirm({
        window: { title: '모듈 변경 적용' },
        content: `<p>아래 변경을 적용하려면 월드를 잠시 내렸다가 다시 올립니다. 접속한 모든 사용자의 연결이 끊기고, 다시 접속해야 합니다.</p><ul>${list}</ul>`,
      });
      if (!confirmed) return;
      await this.applyChanges(changes, password);
    }

    async applyChanges(
      changes,
      password,
    ) {
      rememberAdminPassword(this.rememberPassword ? password : '');
      const game = globalThis.game;
      this.busy = true;
      const unlock = lockWorkbenchControls(this);
      const overlay = openApplyOverlay();
      try {
        overlay.step('월드 모듈 설정을 저장하는 중입니다.');
        await game.settings.set(
          'core',
          'moduleConfiguration',
          nextModuleConfiguration(
            game.settings.get('core', 'moduleConfiguration'),
            changes,
          ),
        );
        for (const change of changes) {
          if (change.action !== 'delete') continue;
          try {
            await removeDeletedModuleFolders(change.id);
            await game.settings.set(
              'core',
              'compendiumConfiguration',
              withoutModulePackConfig(
                game.settings.get('core', 'compendiumConfiguration'),
                change.id,
              ),
            );
          } catch (error) {
            overlay.step(`${change.id} 컴펜디움 폴더 정리 실패: ${error.message}`);
          }
        }
        // Foundry sends every client back to the start page on shutdown; this page must keep running.
        game.socket?.off?.('shutdown');
        const result = await applyModuleChanges(
          changes,
          {
            password,
            worldId: game.world.id,
            onStep: (text) => overlay.step(text),
            askPassword: (message) => overlay.askPassword(message),
          },
        );
        if (result.password && this.rememberPassword) rememberAdminPassword(result.password);
        storeApplyResult(result);
        if (result.launched) {
          overlay.step('월드가 올라왔습니다. 접속 화면으로 이동합니다.');
          globalThis.location.href = globalThis.foundry.utils.getRoute('join');
          return;
        }
        overlay.step(result.error ?? '월드를 다시 올리지 못했습니다. Foundry 설정 화면에서 월드를 실행하십시오.');
        overlay.step('잠시 후 설정 화면으로 이동합니다.');
        setTimeout(
          () => {
            globalThis.location.href = globalThis.foundry.utils.getRoute('setup');
          },
          5000,
        );
      } catch (error) {
        overlay.step(`오류: ${error.message}`);
        setTimeout(
          () => {
            overlay.remove();
            unlock();
            this.busy = false;
          },
          4000,
        );
      }
    }
  };
  return WorkbenchClass;
}

export function openCompendiumWorkbench() {
  if (!AUTHORS.has(globalThis.game?.user?.id) && !isWorkbenchUser()) return null;
  const Class = getCompendiumWorkbenchClass();
  if (!workbench || workbench.state === Class.RENDER_STATES?.CLOSED)
    workbench = new Class();
  Promise.resolve(workbench.render({ force: true })).then(() => {
    if (workbench.rendered) workbench.bringToFront?.();
  });
  return workbench;
}

export function refreshCompendiumWorkbench() {
  if (workbench?.rendered) refreshWorkbenchInBackground(workbench);
  refreshPackActorWorkbenches();
  refreshPackItemWorkbenches();
}
