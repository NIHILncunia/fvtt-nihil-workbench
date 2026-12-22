import { advancementSourceList } from '../shared/advancement-source.mjs';
import { enhanceDiceFormulaInput } from './dice-formula-input.mjs';
import { advancementDeletionPaths } from './advancement-complex-fields.mjs';

const GROWTH_PATH = 'flags.ncoc-rule-data.luxterraNpcGrowth';
const labels = {
  ItemGrant: '신규 지급', ItemChoice: '선택', Subclass: '서브클래스',
  Trait: '숙련·특성', HitPoints: 'HP', ScaleValue: '수치 성장',
  AbilityScoreImprovement: '능력치 향상', Size: '크기 선택',
};
const CLASSES = new Set(['class', 'subclass']);
const copy = value => structuredClone(value);
const scope = doc => doc?.flags?.['ncoc-rule-data']?.luxterraNpcGrowth;
const uuidFor = (pack, id) => `Compendium.${pack}.Item.${id}`;
const refsOf = adv => adv.configuration?.items ?? adv.configuration?.pool ?? [];

function safeId() {
  return globalThis.foundry?.utils?.randomID?.() ?? crypto.randomUUID().replaceAll('-', '').slice(0, 16);
}

export function readClassGrowth(item) {
  const source = item.toObject();
  const growth = scope(source);
  return {
    advancements: copy(advancementSourceList(source.system?.advancement)),
    plan: copy(growth?.progression ?? null),
    statisticsOverrides: copy(growth?.statisticsOverrides ?? {}),
    isNpc: Boolean(growth),
    identifier: source.system?.identifier,
    kind: source.type,
  };
}

function advancementLevels(entry) {
  if (entry.type === 'ItemChoice') {
    const levels = Object.keys(entry.configuration?.choices ?? {}).map(Number);
    if (levels.length) return levels;
  }
  if (entry.type === 'ScaleValue') {
    const levels = Object.keys(entry.configuration?.scale ?? {}).map(Number);
    if (levels.length) return levels;
  }
  return [Number(entry.level ?? 0)];
}

export function classGrowthRows(draft, catalog = []) {
  const byKey = new Map(catalog.filter(entry => entry.growthKey).map(entry => [entry.growthKey, entry]));
  const byUuid = new Map(catalog.map(entry => [entry.uuid, entry]));
  const rows = [];
  for (const entry of draft.advancements) {
    const references = refsOf(entry).map(ref => ({
      uuid: ref.uuid,
      name: byUuid.get(ref.uuid)?.name ?? ref.uuid,
      type: byUuid.get(ref.uuid)?.type ?? '',
    }));
    for (const level of advancementLevels(entry)) {
      const special = draft.plan?.workbenchUltimates?.some(slot => slot.advancementId === entry._id)
        || draft.plan?.slots?.find(slot => slot.kind === 'ultimate' && slot.cr === level
          && references.some(ref => byUuid.get(ref.uuid)?.growthKey === slot.key));
      rows.push({
        id: `native:${entry._id}:${level}`, kind: 'native', level, entryId: entry._id,
        label: special ? '궁극기' : labels[entry.type] ?? entry.type,
        title: /^CR \d+ · 능력 선택$/.test(entry.title ?? '') && references.length
          ? references.map(ref => ref.name).join(' / ')
          : entry.title || references.map(ref => ref.name).join(' / ') || labels[entry.type] || entry.type,
        references,
      });
    }
  }
  for (const [index, upgrade] of (draft.plan?.upgrades ?? []).entries()) {
    const linked = byKey.get(upgrade.key) ?? byUuid.get(upgrade.uuid);
    rows.push({
      id: `upgrade:${index}`, kind: 'upgrade', level: upgrade.cr, index, label: '강화',
      title: linked?.name ?? upgrade.template?.record?.name ?? upgrade.template?.approved?.name
        ?? (upgrade.spellSourceLevel != null ? `CR ${upgrade.spellSourceLevel} 주문 사용 횟수` : upgrade.key),
      references: linked ? [linked] : [],
    });
  }
  for (const [index, attack] of (draft.plan?.attacks ?? []).entries()) {
    rows.push({ id: `attack:${index}`, kind: 'attack', level: attack.cr, index, label: '강화', title: `공격 횟수 ${attack.count}회`, references: [] });
  }
  if (draft.isNpc && draft.kind === 'class' && draft.identifier) {
    const tracks = new Map();
    for (const subclass of catalog.filter(ref => ref.type === 'subclass' && ref.classIdentifier === draft.identifier)) {
      for (const entry of subclass.advancement ?? []) {
        for (const level of advancementLevels(entry)) {
          const list = tracks.get(level) ?? [];
          list.push({ ...subclass, name: `${subclass.name} · ${entry.title || labels[entry.type] || entry.type}` });
          tracks.set(level, list);
        }
      }
    }
    for (const [level, references] of tracks) {
      rows.push({ id: `track:${level}`, kind: 'track', level, label: '서브클래스',
        title: `형태·팩션·계열 성장 ${references.length}개`, references });
    }
  }
  return rows.sort((a, b) => a.level - b.level || a.kind.localeCompare(b.kind));
}

export function moveClassGrowthRow(draft, row, level) {
  const max = draft.isNpc ? 30 : 20;
  if (!Number.isInteger(level) || level < 0 || level > max || (draft.isNpc && !level)) {
    throw new Error(`성장 레벨은 ${draft.isNpc ? 1 : 0}~${max} 사이여야 합니다.`);
  }
  if (row.kind === 'upgrade') {
    draft.plan.upgrades[row.index].cr = level;
    return;
  }
  if (row.kind === 'attack') {
    draft.plan.attacks[row.index].cr = level;
    return;
  }
  const entry = draft.advancements.find(a => a._id === row.entryId);
  const mapping = entry.type === 'ItemChoice' ? entry.configuration.choices
    : entry.type === 'ScaleValue' ? entry.configuration.scale : null;
  if (mapping && Object.hasOwn(mapping, row.level)) {
    if (row.level !== level && Object.hasOwn(mapping, level)) throw new Error('해당 레벨에 이미 이 성장 항목이 있습니다.');
    const value = mapping[row.level];
    delete mapping[row.level];
    mapping[level] = value;
    if (entry.level === row.level && Object.keys(mapping).length === 1) entry.level = level;
  } else entry.level = level;
  const ultimate = draft.plan?.workbenchUltimates?.find(stage => stage.advancementId === row.entryId);
  if (ultimate) ultimate.cr = level;
}

export function removeClassGrowthRow(draft, row) {
  if (row.kind === 'upgrade') return draft.plan.upgrades.splice(row.index, 1);
  if (row.kind === 'attack') return draft.plan.attacks.splice(row.index, 1);
  const index = draft.advancements.findIndex(a => a._id === row.entryId);
  const entry = draft.advancements[index];
  const mapping = entry.type === 'ItemChoice' ? entry.configuration.choices
    : entry.type === 'ScaleValue' ? entry.configuration.scale : null;
  if (mapping && Object.keys(mapping).length > 1) delete mapping[row.level];
  else {
    draft.advancements.splice(index, 1);
    if (draft.plan?.workbenchUltimates) draft.plan.workbenchUltimates = draft.plan.workbenchUltimates.filter(stage => stage.advancementId !== row.entryId);
  }
}

function defaultChoice(level) {
  return { pool: [], choices: { [level]: { count: 1, replacement: false } }, allowDrops: false, restriction: { type: '', subtype: '', list: [] } };
}

export function createClassGrowthRow(draft, level, kind) {
  if (kind === 'upgrade') {
    if (!draft.plan) throw new Error('PC의 단계별 수치 성장은 성장 상세의 수치 성장 항목으로 추가하십시오.');
    draft.plan.upgrades.push({ cr: level, key: '', workbenchOnly: true, workbenchOverrides: {} });
    return;
  }
  if (kind === 'attack') {
    if (!draft.plan) throw new Error('PC 성장에는 추가 공격 피쳐를 연결하십시오.');
    draft.plan.attacks.push({ cr: level, count: 1 });
    return;
  }
  const type = kind === 'choice' ? 'ItemChoice' : 'ItemGrant';
  const id = safeId();
  draft.advancements.push({
    _id: id, type, level: kind === 'choice' ? undefined : level,
    title: kind === 'choice' ? '능력 선택' : kind === 'ultimate' ? '궁극기' : '신규 지급',
    configuration: kind === 'choice' ? defaultChoice(level) : { items: [], optional: false },
    value: {},
  });
  if (kind === 'ultimate' && draft.plan) {
    (draft.plan.workbenchUltimates ??= []).push({ advancementId: id, cr: level });
  }
}

export function validateClassGrowth(draft, baseline = null) {
  const max = draft.isNpc ? 30 : 20;
  const validLevel = level => Number.isInteger(Number(level)) && Number(level) >= (draft.isNpc ? 1 : 0) && Number(level) <= max;
  for (const entry of draft.advancements) {
    const original = baseline?.advancements.find(adv => adv._id === entry._id);
    if (original && JSON.stringify(original) === JSON.stringify(entry)) continue;
    if (!advancementLevels(entry).every(level => level === 0 || validLevel(level))) throw new Error('성장 레벨이 최대 범위를 벗어났습니다.');
    if (entry.type === 'ItemGrant' && !entry.configuration.items?.length) throw new Error(`${entry.title || '신규 지급'}: 지급할 아이템을 연결하십시오.`);
    if (entry.type === 'ItemChoice') {
      if (!original && !entry.configuration.pool?.length) throw new Error('선택할 아이템을 연결하십시오.');
      for (const choice of Object.values(entry.configuration.choices ?? {})) {
        if (!Number.isInteger(Number(choice.count)) || Number(choice.count) < 1) throw new Error('선택 개수는 1 이상의 정수여야 합니다.');
        if (entry.configuration.pool?.length && Number(choice.count) > entry.configuration.pool.length) throw new Error('선택 개수가 연결된 아이템 수를 넘습니다.');
      }
    }
    if (refsOf(entry).some(ref => !ref.uuid)) throw new Error('연결된 아이템 UUID가 비어 있습니다.');
  }
  for (const upgrade of draft.plan?.upgrades ?? []) {
    if (!validLevel(upgrade.cr) || (upgrade.workbenchOnly && !upgrade.key && !upgrade.uuid)) throw new Error('강화할 능력과 레벨을 지정하십시오.');
    const override = upgrade.workbenchOverrides;
    if (override?.damage && globalThis.Roll?.validate && !Roll.validate(override.damage)) throw new Error('강화 피해 수식을 확인하십시오.');
    for (const key of ['uses', 'range', 'targets', 'dc', 'duration']) {
      if (override?.[key] != null && override[key] !== '' && (!Number.isFinite(Number(override[key])) || Number(override[key]) < 0)) throw new Error('강화 수치는 0 이상의 숫자로 입력하십시오.');
    }
  }
  for (const attack of draft.plan?.attacks ?? []) {
    if (!validLevel(attack.cr) || !Number.isInteger(Number(attack.count)) || Number(attack.count) < 1) throw new Error('공격 횟수와 성장 레벨을 확인하십시오.');
  }
  for (const stage of draft.plan?.workbenchUltimates ?? []) {
    const entry = draft.advancements.find(a => a._id === stage.advancementId);
    if (!entry || entry.type !== 'ItemGrant' || entry.configuration.items?.length !== 1) throw new Error('궁극기 항목에는 능력 하나를 연결하십시오.');
  }
}

export function buildClassGrowthUpdate(item, draft) {
  if (!draft) return {};
  const original = item.toObject();
  const old = readClassGrowth(item);
  validateClassGrowth(draft, old);
  const update = {};
  const advancementChanged = JSON.stringify(old.advancements) !== JSON.stringify(draft.advancements);
  if (advancementChanged) {
    const value = Array.isArray(original.system.advancement) ? draft.advancements
      : Object.fromEntries(draft.advancements.map(entry => [entry._id, entry]));
    update['system.advancement'] = value;
    if (!Array.isArray(value)) Object.assign(update, advancementDeletionPaths(original.system.advancement, value, 'system.advancement'));
  }
  if (draft.plan && (advancementChanged || JSON.stringify(old.plan) !== JSON.stringify(draft.plan))) {
    const plan = copy(draft.plan);
    plan.revision = `${old.plan?.revision?.split('/workbench-')[0] ?? 'growth'}/workbench-${safeId()}`;
    plan.upgrades.sort((a, b) => a.cr - b.cr);
    plan.attacks.sort((a, b) => a.cr - b.cr);
    update[`${GROWTH_PATH}.progression`] = plan;
  }
  if (JSON.stringify(old.statisticsOverrides) !== JSON.stringify(draft.statisticsOverrides)) {
    update[`${GROWTH_PATH}.statisticsOverrides`] = draft.statisticsOverrides;
    Object.assign(update, advancementDeletionPaths(old.statisticsOverrides, draft.statisticsOverrides, `${GROWTH_PATH}.statisticsOverrides`));
    if (draft.plan && !update[`${GROWTH_PATH}.progression`]) {
      update[`${GROWTH_PATH}.progression.revision`] = `${old.plan.revision.split('/workbench-')[0]}/workbench-${safeId()}`;
    }
  }
  if (Object.keys(update).length && draft.isNpc) {
    update['flags.ncoc-rule-data.workbenchClassRevision'] = safeId();
    if (item.actor || item.pack !== 'ncoc-rule-data.luxterra-npc-growth') update['flags.ncoc-rule-data.workbenchLocalClass'] = true;
  }
  return update;
}

export function classRevisionUpdate(item) {
  const data = scope(item.toObject?.());
  if (!data || !CLASSES.has(item.type)) return {};
  const change = { 'flags.ncoc-rule-data.workbenchClassRevision': safeId() };
  if (data.progression?.revision) {
    change[`${GROWTH_PATH}.progression.revision`] = `${data.progression.revision.split('/workbench-')[0]}/workbench-${safeId()}`;
  }
  if (item.actor || item.pack !== 'ncoc-rule-data.luxterra-npc-growth') change['flags.ncoc-rule-data.workbenchLocalClass'] = true;
  return change;
}

function node(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function button(text, handler) {
  const b = node('button', text);
  b.type = 'button';
  b.addEventListener('click', handler);
  return b;
}
function control(label, value, handler, options = null, type = 'text', dice = false) {
  const field = node('label', label);
  const input = node(options ? 'select' : 'input');
  input.dataset.workbenchTransient = '';
  input.setAttribute('aria-label', label);
  if (options) {
    for (const [id, name] of options) {
      const option = node('option', name);
      option.value = id;
      input.append(option);
    }
  } else input.type = type;
  input.value = value ?? '';
  input.addEventListener('change', () => handler(input.value));
  field.append(input);
  if (dice) enhanceDiceFormulaInput(input);
  return field;
}
function panel(title) {
  const card = node('section', null, 'ncm-workbench__card ncm-item-quick__card');
  card.append(node('h3', title));
  return card;
}

export async function collectGrowthCatalog(item) {
  const documents = Array.from(globalThis.game?.items?.values?.() ?? []).map(doc => ({
    uuid: doc.uuid, name: doc.name, type: doc.type, growthKey: scope(doc)?.key,
    classIdentifier: doc.system?.classIdentifier,
    advancement: CLASSES.has(doc.type) ? advancementSourceList(doc.toObject().system?.advancement) : undefined,
  }));
  const packs = Array.from(globalThis.game?.packs?.values?.() ?? []).filter(pack => pack.documentName === 'Item'
    && pack.visible !== false && (pack.collection === item?.pack || pack.collection.startsWith('ncoc-rule-data.') || pack.collection.startsWith('world.')));
  const indices = await Promise.allSettled(packs.map(async pack => {
    const index = await pack.getIndex({ fields: ['type', 'flags.ncoc-rule-data.luxterraNpcGrowth.key', 'system.advancement', 'system.classIdentifier'] });
    return Array.from(index.values()).map(entry => ({
      uuid: uuidFor(pack.collection, entry._id), name: entry.name,
      type: entry.type, growthKey: scope(entry)?.key,
      advancement: CLASSES.has(entry.type) ? advancementSourceList(entry.system?.advancement) : undefined,
      classIdentifier: entry.system?.classIdentifier,
    }));
  }));
  for (const result of indices) if (result.status === 'fulfilled') documents.push(...result.value);
  return documents;
}

function inputDraft(app) {
  const hidden = app.form.elements.namedItem('classGrowthDraft');
  if (!hidden) return null;
  return hidden.value ? JSON.parse(hidden.value) : readClassGrowth(app.selectedItem);
}

function storeDraft(app, draft) {
  const input = app.form.elements.namedItem('classGrowthDraft');
  input.value = JSON.stringify(draft);
}

function notify(error) {
  globalThis.ui?.notifications?.error?.(error.message);
}

function linkPicker(parent, catalog, onAdd, filter = entry => ['feat','spell','weapon','equipment','subclass'].includes(entry.type)) {
  const wrapper = node('div', null, 'ncm-class-flow__list');
  const search = node('input');
  search.type = 'search';
  search.dataset.workbenchTransient = '';
  search.placeholder = '피쳐·주문·무기 이름 검색';
  const select = node('select');
  select.dataset.workbenchTransient = '';
  const refresh = () => {
    const query = search.value.trim().toLowerCase();
    select.replaceChildren();
    for (const entry of catalog.filter(filter).filter(e => !query || e.name.toLowerCase().includes(query)).slice(0, 80)) {
      const option = node('option', entry.name);
      option.value = entry.uuid;
      select.append(option);
    }
  };
  search.addEventListener('input', refresh);
  refresh();
  const connect = async uuid => {
    try {
      let entry = catalog.find(entry => entry.uuid === uuid);
      if (!entry) {
        const doc = await globalThis.fromUuid?.(uuid);
        if (!doc || doc.documentName !== 'Item' || doc.actor) throw new Error('월드 또는 컴펜디움의 아이템 원본을 연결하십시오.');
        entry = { uuid: doc.uuid, name: doc.name, type: doc.type, growthKey: scope(doc)?.key };
        catalog.push(entry);
      }
      if (!filter(entry)) throw new Error('이 성장 항목에 연결할 수 없는 아이템 유형입니다.');
      onAdd(entry.uuid);
    } catch (error) { notify(error); }
  };
  const row = node('div', null, 'ncm-item-quick__row');
  row.append(select, button('연결', () => {
    if (select.value) connect(select.value);
  }));
  wrapper.append(search, row);
  const uuid = node('input');
  uuid.dataset.workbenchTransient = '';
  uuid.placeholder = '아이템 UUID 또는 드롭';
  const uuidRow = node('div', null, 'ncm-item-quick__row');
  uuidRow.append(uuid, button('UUID 연결', () => { if (uuid.value.trim()) connect(uuid.value.trim()); }));
  wrapper.append(uuidRow);
  wrapper.addEventListener('dragover', e => e.preventDefault());
  wrapper.addEventListener('drop', e => {
    e.preventDefault();
    try { const data = JSON.parse(e.dataTransfer.getData('text/plain')); if (data.type === 'Item' && data.uuid) connect(data.uuid); }
    catch (error) { notify(error); }
  });
  parent.append(wrapper);
}

function linkedRow(app, ref, remove = null) {
  const row = node('div', null, 'ncm-class-flow__link');
  const types = { feat:'피쳐', spell:'주문', weapon:'무기', equipment:'장비', subclass:'서브클래스', class:'클래스' };
  row.append(button(ref.name, () => app.openGrowthReference(ref.uuid)), node('small', types[ref.type] ?? ref.type ?? ''));
  if (remove) row.append(button('삭제', remove));
  return row;
}

function drawFlow(app, draft, catalog) {
  const mount = app.form.querySelector('[data-class-growth]');
  if (!mount) return;
  mount.replaceChildren();
  const max = draft.isNpc ? 30 : 20;
  const rows = classGrowthRows(draft, catalog);
  const levels = Array.from({ length: max + 1 }, (_, n) => n).filter(n => n || !draft.isNpc);
  let level = app.classGrowthLevel ?? (rows.some(row => row.level === 4) ? 4 : 1);
  if (!levels.includes(level)) level = 1;
  app.classGrowthLevel = level;
  const levelTitle = n => n === 0 ? '기초' : `${draft.isNpc ? 'CR' : 'Lv.'} ${n}`;
  const changedOnly = app.classGrowthChangedOnly ?? true;
  const rerender = () => drawFlow(app, draft, catalog);
  const edit = (operation) => {
    try {
      operation();
      storeDraft(app, draft);
      rerender();
    } catch (error) { notify(error); }
  };
  const toolbar = node('div', null, 'ncm-item-quick__row');
  const filter = node('label', '변경 있는 레벨만', 'ncm-class-flow__filter');
  const checkbox = node('input');
  checkbox.type = 'checkbox';
  checkbox.checked = changedOnly;
  checkbox.dataset.workbenchTransient = '';
  checkbox.addEventListener('change', () => { app.classGrowthChangedOnly = checkbox.checked; rerender(); });
  filter.prepend(checkbox);
  toolbar.append(filter);
  mount.append(toolbar);
  const layout = node('div', null, 'ncm-class-flow');
  const left = panel('성장표');
  const list = node('div', null, 'ncm-class-flow__levels');
  for (const n of levels.filter(n => !changedOnly || rows.some(row => row.level === n) || n === level)) {
    const b = button('', () => { app.classGrowthLevel = n; rerender(); });
    b.className = 'ncm-class-flow__level' + (n === level ? ' is-active' : '');
    b.append(node('strong', levelTitle(n)));
    const events = node('span', null, 'ncm-class-flow__events');
    const atLevel = rows.filter(row => row.level === n);
    for (const row of atLevel.slice(0, 4)) {
      const event = node('span', null, 'ncm-class-flow__event');
      event.append(node('span', row.label, 'ncm-class-flow__kind'), node('span', row.title));
      event.title = row.title;
      events.append(event);
    }
    if (atLevel.length > 4) events.append(node('span', `외 ${atLevel.length - 4}개 항목`, 'ncm-workbench__muted'));
    if (!events.children.length) events.append(node('span', '추가 능력 없음'));
    b.append(events);
    list.append(b);
  }
  left.append(list);
  const right = panel(`${levelTitle(level)} 성장 항목`);
  for (const row of rows.filter(row => row.level === level)) {
    const box = node('section', null, 'ncm-class-flow__entry');
    box.append(node('strong', row.label + ' · ' + row.title));
    if (row.kind === 'track') {
      box.append(node('small', '각 서브클래스의 성장표에서 해당 능력의 지급 단계를 수정합니다.'));
      for (const ref of row.references) box.append(linkedRow(app, ref));
      right.append(box);
      continue;
    }
    const settings = node('div', null, 'ncm-workbench__grid-2');
    settings.append(control('부여 레벨', row.level, value => edit(() => {
      moveClassGrowthRow(draft, row, Number(value));
      app.classGrowthLevel = Number(value);
    }), levels.map(n => [n, levelTitle(n)])));
    settings.append(button('삭제', () => edit(() => removeClassGrowthRow(draft, row))));
    box.append(settings);
    if (row.kind === 'native') {
      const entry = draft.advancements.find(a => a._id === row.entryId);
      box.append(control('성장 항목 이름', entry.title, value => edit(() => { entry.title = value; })));
      if (entry.type === 'ItemChoice') {
        const choice = entry.configuration.choices?.[level];
        if (choice) box.append(control('선택 개수', choice.count, value => edit(() => { choice.count = Number(value); }), null, 'number'));
      }
      if (['ItemGrant','ItemChoice'].includes(entry.type)) {
        const key = entry.type === 'ItemGrant' ? 'items' : 'pool';
        const refs = entry.configuration[key] ??= [];
        for (const ref of refs) {
          const doc = catalog.find(doc => doc.uuid === ref.uuid) ?? { uuid: ref.uuid, name: ref.uuid };
          box.append(linkedRow(app, doc, () => edit(() => {
            entry.configuration[key] = refs.filter(value => value.uuid !== ref.uuid);
          })));
        }
        const add = button('＋ 피쳐·주문 연결', () => {
          add.disabled = true;
          linkPicker(box, catalog, uuid => edit(() => {
            if (!refs.some(ref => ref.uuid === uuid)) refs.push({ uuid });
          }));
        });
        box.append(add);
      }
      if (entry.type === 'Subclass') {
        const subclasses = catalog.filter(ref => ref.type === 'subclass' && ref.classIdentifier === app.selectedItem.system.identifier);
        for (const ref of subclasses) box.append(linkedRow(app, ref));
      }
      box.append(button('성장 상세 설정', async () => {
        if (!await app.guardItemTransition()) return;
        app.selectedAdvancementId = entry._id;
        app.activeItemTab = 'growth';
        await app.render({ force: true });
      }));
    }
    if (row.kind === 'upgrade') {
      const upgrade = draft.plan.upgrades[row.index];
      for (const ref of row.references) box.append(linkedRow(app, ref));
      if (upgrade.workbenchOnly) {
        const add = button('강화할 피쳐 연결', () => {
          add.disabled = true;
          linkPicker(box, catalog, uuid => edit(() => {
            const ref = catalog.find(ref => ref.uuid === uuid);
            if (!ref) throw new Error('강화할 피쳐를 선택하십시오.');
            upgrade.key = ref.growthKey ?? '';
            upgrade.uuid = ref.uuid;
          }), ref => ['feat','spell','weapon'].includes(ref.type));
        });
        box.append(add);
      }
      if (upgrade.spellSourceLevel != null) {
        box.append(control('주문 사용 횟수', upgrade.uses, value => edit(() => { upgrade.uses = Number(value); }), null, 'number'));
      } else {
        const override = upgrade.workbenchOverrides ??= {};
        const grid = node('div', null, 'ncm-workbench__grid-2');
        for (const [key, label] of [['damage','피해 수식'],['uses','사용 횟수'],['range','사거리 (피트)'],['targets','대상 수'],['dc','내성 DC'],['duration','효과 지속시간 (초)']]) {
          grid.append(control(label, override[key], value => edit(() => {
            if (value === '') delete override[key];
            else override[key] = key === 'damage' ? value : Number(value);
          }), null, key === 'damage' ? 'text' : 'number', key === 'damage'));
        }
        box.append(node('small', '비어 있는 항목은 기존 성장 값을 사용합니다.'), grid);
      }
    }
    if (row.kind === 'attack') {
      box.append(control('공격 횟수', draft.plan.attacks[row.index].count, value => edit(() => {
        draft.plan.attacks[row.index].count = Number(value);
      }), null, 'number'));
    }
    right.append(box);
  }
  const add = node('div', null, 'ncm-item-quick__row');
  const kind = node('select');
  kind.dataset.workbenchTransient = '';
  for (const [id, name] of [['grant','신규 지급'],['choice','선택'], ...(draft.plan ? [['upgrade','강화'],['ultimate','궁극기'],['attack','공격 횟수 강화']] : [])]) {
    const option = node('option', name);
    option.value = id;
    kind.append(option);
  }
  add.append(kind, button('＋ 성장 항목', () => edit(() => createClassGrowthRow(draft, level, kind.value))));
  right.append(add);
  layout.append(left, right);
  mount.append(layout);
}

function drawLinks(app, draft, catalog) {
  const mount = app.form.querySelector('[data-class-links]');
  if (!mount) return;
  mount.replaceChildren();
  const item = app.selectedItem;
  if (CLASSES.has(item.type)) {
    const list = panel('연결 피쳐·주문');
    const refs = new Map(classGrowthRows(draft, catalog).flatMap(row => row.references).map(ref => [ref.uuid, ref]));
    const search = node('input');
    search.type = 'search';
    search.dataset.workbenchTransient = '';
    search.placeholder = '연결 이름 검색';
    const results = node('div');
    const refresh = () => {
      results.replaceChildren();
      for (const ref of refs.values()) if (ref.name.toLowerCase().includes(search.value.toLowerCase())) results.append(linkedRow(app, ref));
    };
    search.addEventListener('input', refresh);
    refresh();
    list.append(search, results);
    mount.append(list);
  } else {
    const list = panel('분류·연결');
    const type = app.form.querySelector('[data-type-path="type.value"]');
    if (type?.tagName === 'SELECT') {
      const select = type.cloneNode(true);
      select.removeAttribute('data-type-field'); select.removeAttribute('data-type-path'); select.removeAttribute('data-type-kind');
      select.dataset.workbenchTransient = '';
      select.value = type.value;
      const label = node('label', '피쳐 유형');
      label.append(select);
      select.addEventListener('change', () => {
        type.value = select.value;
        type.dispatchEvent(new Event('change', { bubbles: true }));
      });
      list.append(label);
    }
    const sources = new Set([item.uuid, item._stats?.compendiumSource, item.flags?.dnd5e?.sourceId, item.flags?.core?.sourceId].filter(Boolean));
    const refs = catalog.filter(doc => doc.advancement?.some(adv => refsOf(adv).some(ref => sources.has(ref.uuid))));
    for (const ref of refs) list.append(linkedRow(app, ref));
    if (!refs.length) list.append(node('p', '직접 연결된 클래스가 없습니다.', 'ncm-workbench__muted'));
    mount.append(list);
  }
}

function drawStats(app, draft) {
  const mount = app.form.querySelector('[data-class-stats]');
  if (!mount) return;
  mount.replaceChildren();
  const statistics = scope(app.selectedItem.toObject())?.statistics;
  if (!statistics?.length) {
    const card = panel('전투 수치');
    card.append(node('p', draft.plan ? '공격 횟수의 성장 단계는 성장표에서 수정할 수 있습니다.' : '수치 성장 및 HP 항목은 성장 상세에서 수정할 수 있습니다.'));
    mount.append(card);
    return;
  }
  const grade = app.classGrowthGrade ?? 'normal';
  const card = panel('등급별 전투 수치');
  card.append(control('등급', grade, value => { app.classGrowthGrade = value; drawStats(app, draft); }, [['normal','일반'],['elite','엘리트'],['boss','보스']]));
  const table = node('table');
  const head = node('tr');
  for (const label of ['CR','HP','AC','명중','DC','공격 횟수','기본 피해']) head.append(node('th', label));
  table.append(head);
  for (const stat of statistics) {
    const row = node('tr');
    row.append(node('td', String(stat.cr)));
    for (const key of ['hp','ac','attack','dc','attacks','basic']) {
      const cell = node('td');
      const override = draft.statisticsOverrides[stat.cr]?.[grade]?.[key];
      const value = override ?? (key === 'basic' ? stat.grades[grade].basic.formula : stat.grades[grade][key]);
      cell.append(control('', value, value => {
        try {
          const next = key === 'basic' ? value : Number(value);
          if (key === 'basic') {
            if (!/^\d+$|^[1-9]\d*d(?:[2-9]|[1-9]\d+)(?:\s*[+-]\s*\d+)?$/i.test(value.trim())) throw new Error('기본 피해는 3d6 + 2 또는 정수로 입력하십시오.');
          } else if (!Number.isInteger(next) || next < 1) throw new Error('전투 수치는 양의 정수여야 합니다.');
          const cr = draft.statisticsOverrides[stat.cr] ??= {};
          const data = cr[grade] ??= {};
          data[key] = next;
          storeDraft(app, draft);
        } catch (error) { notify(error); drawStats(app, draft); }
      }, null, key === 'basic' ? 'text' : 'number', key === 'basic'));
      row.append(cell);
    }
    table.append(row);
  }
  const scroll = node('div', null, 'ncm-class-flow__stats');
  scroll.append(table);
  card.append(scroll);
  mount.append(card);
}

export async function renderClassGrowthTab(app) {
  if (!['flow', 'links', 'stats'].includes(app.activeItemTab) || !app.selectedItem) return;
  const item = app.selectedItem;
  const form = app.form;
  const tab = app.activeItemTab;
  const draft = CLASSES.has(item.type) ? inputDraft(app) : null;
  if (tab === 'stats' && draft) return drawStats(app, draft);
  const mount = form.querySelector(tab === 'flow' ? '[data-class-growth]' : '[data-class-links]');
  if (!mount) return;
  mount.replaceChildren(node('p', '연결 문서를 불러오는 중…', 'ncm-workbench__muted'));
  const catalog = await collectGrowthCatalog(item);
  if (app.selectedItem !== item || app.form !== form || app.activeItemTab !== tab) return;
  if (tab === 'flow' && draft) drawFlow(app, draft, catalog);
  else drawLinks(app, draft, catalog);
}
