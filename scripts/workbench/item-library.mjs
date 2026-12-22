import { openWorkbenchFolder } from './folder-workbench.mjs';
import { openDocumentWorkbench } from './document-workbench-app.mjs';
import { prepareActorItemCopy } from './item-copy-adapter.mjs';
import { createPackDocument, packEditAllowed, workbenchModuleIds, modulePackChoices } from './compendium-adapter.mjs';
import { addDraftEffects, applyOwnedDraft, changeDraftDamage, damageRows, draftActivities, draftPreview, removeDraftEffect, saveDraftToLibrary, validateDraft } from './item-import-draft.mjs';
import { activityTypeLabel } from './purpose-activity-adapter.mjs';
import { enhanceDiceFormulaInput } from './dice-formula-input.mjs';

export function createFolderInWorkbench({ type, parent = null, pack = null, afterCreate }) {
  return openWorkbenchFolder({
    data: { type, folder: parent, name: '새 폴더', color: '#665d49', sorting: 'a' },
    createOptions: { pack },
    canCreate: () => !pack || packEditAllowed(
      pack,
      type,
    ),
    afterCreate,
  });
}

export function itemTypeChoices() {
  const declared = globalThis.game?.system?.documentTypes?.Item ?? {};
  const types = [
    ...new Set([
      ...(Array.isArray(declared) ? declared : Object.keys(declared)),
      ...Object.keys(globalThis.CONFIG?.Item?.dataModels ?? {}),
      ...Object.keys(globalThis.CONFIG?.DND5E?.itemTypes ?? {}),
    ]),
  ];
  const labels = {
    base: '기본',
    weapon: '무기',
    equipment: '장비',
    consumable: '소모품',
    tool: '도구',
    loot: '전리품',
    race: '종족',
    background: '배경',
    class: '클래스',
    subclass: '서브클래스',
    spell: '주문',
    feat: '피트',
    container: '보관용품',
    backpack: '배낭',
    facility: '시설',
  };
  return Object.fromEntries(
    types.map((type) => [
      type,
      labels[type] ??
        globalThis.game?.i18n?.localize?.(
          globalThis.CONFIG?.Item?.typeLabels?.[type] ?? type,
        ) ??
        type,
    ]),
  );
}

export async function copyItemToActor(
  actor,
  item,
  draft,
) {
  if (actor.isOwner === false) throw new Error('액터 수정 권한이 없습니다.');
  if (item?.documentName !== 'Item') throw new Error('아이템을 선택하십시오.');
  const source = await prepareActorItemCopy(
    actor,
    item,
    draft,
  );
  if (actor.isOwner === false) throw new Error('액터 수정 권한이 없습니다.');
  const [created] = await actor.createEmbeddedDocuments(
    'Item',
    [source],
    { keepId: true, keepEmbeddedIds: true }
  );
  if (!created) throw new Error('아이템이 추가되지 않았습니다. 액터의 유형·중복 제한과 시스템 알림을 확인하십시오.');
  return created;
}

export function createItemInWorkbench({ actor = null, folder = null, pack = null, afterCreate }) {
  const choices = itemTypeChoices();
  const source = {
    name: '새 아이템',
    itemType: 'feat' in choices ? 'feat' : Object.keys(choices)[0],
  };
  return openDocumentWorkbench({
    title: actor ? `${actor.name} · 소유 아이템 생성` : pack ? '컴펜디움 아이템 등록' : '월드 아이템 생성',
    alwaysSave: true,
    submitLabel: '아이템 생성',
    help: '유형을 선택해 생성하면 아이템 워크벤치에서 바로 편집합니다.',
    read: () => source,
    schema: { itemType: { choices } },
    roots: ['name', 'itemType'],
    canEdit: () => actor?.isOwner !== false && (!(pack ?? actor?.pack) || packEditAllowed(
      pack ?? actor.pack,
      actor ? 'Actor' : 'Item',
    )),
    save: async (patch) => {
      const values = { ...source, ...patch };
      if (!(values.itemType in choices))
        throw new Error('설치된 시스템의 아이템 유형을 선택하십시오.');
      const data = { name: values.name, type: values.itemType };
      const created = actor
        ? (await actor.createEmbeddedDocuments(
          'Item',
          [data]
        ))[0]
        : pack ? await createPackDocument(
          pack,
          'Item',
          { ...data, folder },
        ) : await globalThis.Item.create({ ...data, folder });
      if (!created) throw new Error('아이템이 생성되지 않았습니다.');
      await afterCreate(created);
    },
  });
}

let LibraryClass;
export function openItemLibrary({ actor, type = '', initialItem = null, mode = 'import', beforeCopy, afterCopy }) {
  if (!LibraryClass) {
    const { ApplicationV2, HandlebarsApplicationMixin } = globalThis.foundry.applications.api;
    LibraryClass = class ItemLibrary extends HandlebarsApplicationMixin(ApplicationV2) {
      static DEFAULT_OPTIONS = {
        classes: ['ncm-workbench', 'ncm-item-library'],
        tag: 'form',
        window: { title: 'Nihil Workbench · 아이템 가져오기 및 수정', resizable: true },
        position: { width: 1180, height: 760 },
        actions: {
          search: this._search, select: this._select, page: this._page, mode: this._mode,
          draftTab: this._tab, reset: this._reset, addDamage: this._addDamage,
          removeDamage: this._removeDamage, addEffect: this._addEffect,
          removeEffect: this._removeEffect, effectSearch: this._effectSearch,
          save: this._save, cancelSave: this._cancelSave, confirmSave: this._confirmSave,
        },
        form: { handler: this._search, closeOnSubmit: false, submitOnChange: false },
      };
      static PARTS = {
        main: { template: 'modules/nihil-compendium-module/templates/workbench/item-library.hbs' },
      };
      sourceId = '';
      query = '';
      type = '';
      mode = 'import';
      tab = 'combat';
      busy = false;
      page = 0;
      drafts = new Map();
      selected = null;
      destination = null;
      effectQuery = '';
      notice = '';

      get record() { return this.drafts.get(this.selected); }
      get draft() { return this.record?.draft; }
      get activity() { return this.draft?.system?.activities?.[this.record?.activityId]; }

      selectItem(item) {
        if (!item || item.documentName !== 'Item') throw new Error('아이템을 선택하십시오.');
        this.selected = item.uuid;
        if (!this.drafts.has(item.uuid)) {
          const baseline = item.toObject();
          const entries = draftActivities(baseline);
          const activityId = (entries.find(([, activity]) => activity.type === 'attack') ?? entries[0])?.[0];
          this.drafts.set(item.uuid, { item, baseline, draft: structuredClone(baseline), activityId });
        }
        this.destination = null;
        this.notice = '';
      }

      async _prepareContext() {
        const packs = Array.from(game.packs.values()).filter(pack => pack.documentName === 'Item' && pack.visible !== false);
        const pack = packs.find(entry => entry.collection === this.sourceId);
        const documents = this.mode === 'owned' ? this.actor.items : pack ? await pack.getIndex({ fields: ['type', 'img'] }) : game.items;
        const labels = itemTypeChoices();
        const matches = Array.from(documents?.values?.() ?? [])
          .filter(item => (!this.type || item.type === this.type) && String(item.name).toLocaleLowerCase().includes(this.query.toLocaleLowerCase()))
          .map(item => ({
            id: item.id ?? item._id, name: item.name, img: item.img, type: labels[item.type] ?? item.type,
            selected: this.record?.item.id === (item.id ?? item._id) && (
              this.mode === 'owned' ? this.record.item.parent === this.actor : (this.record.item.pack ?? '') === this.sourceId && !this.record.item.parent
            ),
          }))
          .sort((left, right) => String(left.name).localeCompare(String(right.name), 'ko'));
        const pages = Math.max(1, Math.ceil(matches.length / 100));
        this.page = Math.min(this.page, pages - 1);
        const record = this.record;
        const draft = this.draft;
        const activity = this.activity;
        const config = globalThis.CONFIG?.DND5E ?? {};
        const choices = (values, selected) => Object.entries(values ?? {}).map(([value, data]) => ({
          value, label: game.i18n?.localize?.(data.label ?? data) ?? value, selected: value === selected,
        }));
        const effectiveRange = activity?.range?.override ? activity.range : draft?.system?.range ?? activity?.range;
        const weaponRange = draft?.type === 'weapon' && draft.system.range && activity?.attack && !activity.range?.override;
        const rangeKey = weaponRange && activity.attack.type?.value === 'melee' ? 'reach' : 'value';
        const effectiveActivation = activity?.activation?.override ? activity.activation : draft?.system?.activation ?? activity?.activation;
        const effectiveTarget = activity?.target?.override ? activity.target : draft?.system?.target ?? activity?.target;
        const damageTypes = Object.entries(globalThis.CONFIG?.DND5E?.damageTypes ?? {}).map(([value, data]) => ({
          value, label: game.i18n?.localize?.(data.label ?? data) ?? value,
        }));
        const rows = draft ? damageRows(draft, record.activityId).map(row => ({
          ...row, base: row.index === 'base', multiple: row.types.length > 1,
          typeChoices: damageTypes.map(type => ({ ...type, selected: row.types.includes(type.value) })),
        })) : [];
        const commonPack = game.packs.get('ncoc-rule-data.base-effects');
        let commonEffects = [];
        if (draft && this.tab === 'effects' && commonPack?.visible !== false && commonPack) {
          const index = await commonPack.getIndex();
          commonEffects = Array.from(index.values()).filter(entry => entry.name.toLocaleLowerCase().includes(this.effectQuery.toLocaleLowerCase()))
            .sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(entry => ({ id: entry._id ?? entry.id, name: entry.name }));
        }
        const preview = draft ? draftPreview(this.actor, draft, record.activityId) : {};
        const original = draft ? draftPreview(this.actor, record.baseline, record.activityId) : {};
        const destination = this.destination;
        const destinations = workbenchModuleIds().flatMap(id => {
          const title = game.modules.get(id)?.title ?? id;
          return modulePackChoices(id).filter(choice => choice.documentName === 'Item').map(choice => {
            const path = choice.concept.startsWith(title) ? choice.concept : `${title} · ${choice.concept}`;
            return { ...choice, label: `${path} · ${choice.name}${choice.locked ? ' 🔒' : ''}` };
          });
        });
        const sourceLabels = new Map(destinations.map(choice => [choice.id, choice.label.replace(/ 🔒$/, '')]));
        const selectedPack = destinations.find(choice => choice.id === destination?.pack);
        const folders = destination?.kind === 'pack' ? game.packs.get(destination.pack)?.folders : game.folders;
        return {
          actorName: this.actor.name, actorImg: this.actor.img,
          actorCR: this.actor.system?.details?.cr, owned: this.mode === 'owned', busy: this.busy,
          rows: matches.slice(this.page * 100, (this.page + 1) * 100),
          count: matches.length, page: this.page + 1, pages, canPrevious: this.page > 0, canNext: this.page + 1 < pages,
          query: this.query, notice: this.notice,
          sources: [{ value: '', label: '월드 아이템', selected: !this.sourceId },
            ...packs.map(entry => ({ value: entry.collection, label: sourceLabels.get(entry.collection) ?? `${entry.metadata?.packageName ?? entry.collection.split('.')[0]} · ${entry.title}`, selected: entry.collection === this.sourceId }))],
          types: Object.entries(labels).map(([value, label]) => ({ value, label, selected: value === this.type })),
          draft, sourceName: record?.baseline.name, typeLabel: labels[draft?.type] ?? draft?.type,
          tab: this.tab, combat: this.tab === 'combat', basic: this.tab === 'basic', effectsTab: this.tab === 'effects',
          activities: draftActivities(draft).map(([id, data]) => ({ id, name: data.name || activityTypeLabel(data.type), selected: id === record.activityId })),
          activity, attack: activity?.attack, damage: activity?.damage, damageRows: rows,
          offersWeaponBase: draft?.type === 'weapon' && Boolean(draft.system.damage?.base) && activity?.damage?.includeBase != null,
          attackAbilities: choices({ '': '자동', ...config.abilities, spellcasting: '주문시전 능력', none: '없음' }, activity?.attack?.ability ?? ''),
          critical: activity?.attack?.critical?.threshold ?? '',
          range: effectiveRange, rangeValue: effectiveRange?.[rangeKey] ?? activity?.range?.value ?? '', rangeUnits: choices(config.distanceUnits, effectiveRange?.units),
          weaponRange, weaponRangePath: `system.range.${rangeKey}`,
          activation: effectiveActivation, activationChoices: choices(config.activityActivationTypes, effectiveActivation?.type),
          target: effectiveTarget, targetChoices: choices({ '': '원본/미지정', ...config.individualTargetTypes }, effectiveTarget?.affects?.type ?? ''),
          dc: activity?.save?.dc,
          hasRarity: draft?.system?.rarity != null, rarities: choices({ '': '미지정', ...config.itemRarity }, draft?.system?.rarity),
          hasAttuned: draft?.system?.attuned != null, attuned: draft?.system?.attuned,
          recoveryChoices: choices({ '': '없음', ...Object.fromEntries(['sr', 'lr', 'day'].map(period => [period, config.limitedUsePeriods?.[period]?.label ?? period])) }, draft?.system?.uses?.recovery?.[0]?.period ?? ''),
          recoveryComplex: (draft?.system?.uses?.recovery?.length ?? 0) > 1 || Boolean(draft?.system?.uses?.recovery?.some(row => row.type !== 'recoverAll' || !['sr', 'lr', 'day'].includes(row.period))),
          effects: (draft?.effects ?? []).map(effect => ({ ...effect, customRule: Boolean(effect.flags?.['ncoc-rule-data']?.luxterraEffect) })),
          commonEffects, effectQuery: this.effectQuery, commonPackAvailable: Boolean(commonPack),
          quantity: draft?.system?.quantity, hasQuantity: draft?.system?.quantity != null,
          hasEquipped: draft?.system?.equipped != null, equipped: draft?.system?.equipped,
          uses: draft?.system?.uses, description: draft?.system?.description?.value,
          preview, original, destination: destination && { ...destination, isPack: destination.kind === 'pack', locked: selectedPack?.locked },
          destinations: destinations.map(choice => ({ ...choice, selected: choice.id === destination?.pack })),
          folders: Array.from(folders?.values?.() ?? []).filter(folder => destination?.kind === 'pack' || folder.type === 'Item')
            .map(folder => ({
              id: folder.id, name: [...(folder.getParentFolders?.() ?? [])].reverse().map(parent => parent.name).concat(folder.name).join(' / '),
              selected: folder.id === destination?.folder,
            })),
        };
      }

      _onRender(context, options) {
        super._onRender(context, options);
        const root = this.element.querySelector('.ncm-item-import');
        for (const input of root.querySelectorAll('[data-damage-formula]')) enhanceDiceFormulaInput(input);
        root.addEventListener('input', event => {
          const field = event.target;
          if (this.busy) return;
          if (field.dataset.draftPath && this.draft) {
            foundry.utils.setProperty(this.draft, field.dataset.draftPath, field.type === 'checkbox' ? field.checked : field.type === 'number' ? Number(field.value) : field.value);
          } else if (field.dataset.attackField && this.activity?.attack) {
            this.activity.attack[field.dataset.attackField] = field.type === 'checkbox' ? field.checked : field.value;
          } else if (field.dataset.activityPath && this.activity) {
            const value = field.type === 'checkbox' ? field.checked : field.type === 'number' ? (field.value === '' ? null : Number(field.value)) : field.value;
            foundry.utils.setProperty(this.activity, field.dataset.activityPath, value);
            if (field.dataset.override) this.activity[field.dataset.override].override = true;
            if (field.dataset.activityPath === 'save.dc.formula') this.activity.save.dc.calculation = '';
          } else if (field.name === 'draftRecovery' && this.draft?.system?.uses) {
            this.draft.system.uses.recovery = field.value ? [{ period: field.value, type: 'recoverAll' }] : [];
          } else if (field.dataset.damageFormula !== undefined) {
            changeDraftDamage(this.draft, this.record.activityId, field.dataset.damageFormula, { formula: field.value });
          } else if (field.dataset.damageTypes !== undefined) {
            changeDraftDamage(this.draft, this.record.activityId, field.dataset.damageTypes, { types: Array.from(field.selectedOptions, option => option.value).filter(Boolean) });
          } else if (field.dataset.effectId && field.dataset.effectPath) {
            const effect = this.draft.effects.find(entry => entry._id === field.dataset.effectId);
            if (effect) foundry.utils.setProperty(effect, field.dataset.effectPath, field.type === 'number' ? (field.value === '' ? null : Number(field.value)) : field.value);
          } else if (this.destination && field.name === 'destinationName') this.destination.name = field.value;
          else if (this.destination && field.name === 'destinationFolder') this.destination.folder = field.value;
          else return;
          this.refreshPreview();
        });
        root.addEventListener('change', event => {
          if (this.busy) return;
          const field = event.target;
          if (field.name === 'draftActivity') {
            this.record.activityId = field.value;
            this.render({ force: true });
          }
          if (field.dataset.activityPath === 'damage.includeBase') this.render({ force: true });
          if (field.name === 'destinationPack' && this.destination) {
            this.destination.pack = field.value;
            this.destination.folder = '';
            this.render({ force: true });
          }
        });
      }

      refreshPreview() {
        if (!this.draft) return;
        const preview = draftPreview(this.actor, this.draft, this.record.activityId);
        for (const key of ['hit', 'damage', 'baseHit']) {
          const field = this.element.querySelector(`[data-preview="${key}"]`);
          if (field) field.textContent = preview[key] ?? '—';
        }
        const name = this.element.querySelector('[data-preview="name"]');
        if (name) name.textContent = this.draft.name;
        const hitLabel = this.element.querySelector('[data-hit-label]');
        if (hitLabel) hitLabel.textContent = this.activity?.attack?.flat ? '최종 명중' : '추가 명중 보너스';
      }

      static async _search(event) {
        event.preventDefault();
        this.sourceId = this.element.querySelector('[name=librarySource]')?.value ?? '';
        this.query = this.element.querySelector('[name=libraryQuery]').value;
        this.type = this.element.querySelector('[name=libraryType]').value;
        this.page = 0;
        await this.render({ force: true });
      }

      static async _page(event, target) {
        event.preventDefault();
        this.page = Math.max(0, this.page + Number(target.dataset.direction));
        await this.render({ force: true });
      }

      static async _mode(event, target) {
        if (this.busy || this.mode === target.dataset.mode) return;
        this.mode = target.dataset.mode;
        this.selected = null;
        this.type = '';
        this.query = '';
        this.page = 0;
        this.destination = null;
        await this.render({ force: true });
      }

      static async _select(event, target) {
        if (this.busy) return;
        try {
          const id = target.dataset.itemId;
          const item = this.mode === 'owned' ? this.actor.items.get(id) : this.sourceId ? await game.packs.get(this.sourceId)?.getDocument(id) : game.items.get(id);
          this.selectItem(item);
          await this.render({ force: true });
        } catch (error) { ui.notifications.error(error.message); }
      }

      static async _tab(event, target) {
        this.tab = target.dataset.draftTab;
        await this.render({ force: true });
      }

      static async _reset() {
        if (!this.record || this.busy) return;
        this.record.baseline = this.record.item.toObject();
        this.record.draft = structuredClone(this.record.baseline);
        if (!this.activity) this.record.activityId = draftActivities(this.draft)[0]?.[0];
        this.destination = null;
        await this.render({ force: true });
      }

      static async _addDamage() {
        this.activity.damage.parts ??= [];
        this.activity.damage.parts.push({ number: 1, denomination: 4, bonus: '', types: [], custom: { enabled: false, formula: '' }, scaling: { mode: '', number: 1, formula: '' } });
        await this.render({ force: true });
      }

      static async _removeDamage(event, target) {
        this.activity.damage.parts.splice(Number(target.dataset.index), 1);
        await this.render({ force: true });
      }

      static async _effectSearch() {
        this.effectQuery = this.element.querySelector('[name=effectQuery]').value;
        await this.render({ force: true });
      }

      static async _addEffect() {
        try {
          const id = this.element.querySelector('[name=commonEffect]').value;
          const template = await game.packs.get('ncoc-rule-data.base-effects')?.getDocument(id);
          if (!template) throw new Error('공용 효과를 선택하십시오.');
          addDraftEffects(this.draft, this.record.item, template, this.record.activityId);
          await this.render({ force: true });
        } catch (error) { ui.notifications.error(error.message); }
      }

      static async _removeEffect(event, target) {
        removeDraftEffect(this.draft, target.dataset.id);
        await this.render({ force: true });
      }

      static async _save(event, target) {
        if (!this.draft || this.busy) return;
        const kind = target.dataset.kind;
        if (kind !== 'actor') {
          this.destination = { kind, name: this.draft.name, folder: '', pack: '' };
          await this.render({ force: true });
          return;
        }
        await this.persist(async () => {
          if (!this.actor.isOwner) throw new Error('액터 수정 권한이 없습니다.');
          if (this.beforeCopy && !(await this.beforeCopy())) return;
          validateDraft(this.draft);
          const record = this.record;
          const owned = this.mode === 'owned';
          const item = owned ? await applyOwnedDraft(record.item, record.baseline, record.draft) : await copyItemToActor(this.actor, record.item, record.draft);
          if (!item) throw new Error('아이템 저장이 취소되었습니다.');
          if (owned) {
            record.baseline = item.toObject();
            record.draft = structuredClone(record.baseline);
          }
          this.notice = `${this.actor.name} · ${item.name} ${owned ? '수정 적용' : '추가'} 완료`;
          await this.afterCopy?.(item);
        });
      }

      static async _cancelSave() {
        this.destination = null;
        await this.render({ force: true });
      }

      static async _confirmSave() {
        if (!this.destination || this.busy) return;
        await this.persist(async () => {
          const { kind, name, folder, pack } = this.destination;
          if (!name.trim()) throw new Error('저장할 이름을 입력하십시오.');
          if (kind === 'pack' && !pack) throw new Error('저장할 컴펜디움을 선택하십시오.');
          const item = await saveDraftToLibrary(this.record.item, this.draft, { name, folder, pack: kind === 'pack' ? pack : null, unlock: Boolean(pack && game.packs.get(pack)?.locked) });
          if (!item) throw new Error('아이템 저장이 취소되었습니다.');
          this.notice = `${kind === 'pack' ? '컴펜디움' : '아이템 박스'} · ${item.name} 저장 완료`;
          this.destination = null;
        });
      }

      async persist(operation) {
        this.busy = true;
        const buttons = Array.from(this.element?.querySelectorAll('button') ?? []);
        for (const button of buttons) button.disabled = true;
        try {
          await operation();
          if (this.notice) ui.notifications.info(this.notice);
        } catch (error) { ui.notifications.error(error.message); }
        finally {
          this.busy = false;
          await this.render({ force: true });
        }
      }
    };
  }
  const app = new LibraryClass();
  app.actor = actor;
  app.type = type in itemTypeChoices() ? type : '';
  app.mode = mode;
  app.beforeCopy = beforeCopy;
  app.afterCopy = afterCopy;
  if (initialItem) {
    app.sourceId = initialItem.pack ?? '';
    app.selectItem(initialItem);
  }
  app.render({ force: true });
  return app;
}
