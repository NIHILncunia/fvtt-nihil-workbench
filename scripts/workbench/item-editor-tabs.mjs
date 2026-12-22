// Keep one copy of the original form controls. The basic tab mirrors the
// frequently used fields, so both the simplified and full editors use the
// same validation, drafts and save transaction.
import { enhanceDiceFormulaInput, enhanceWorkbenchDiceInputs } from './dice-formula-input.mjs';

const CLASS_TYPES = new Set(['class', 'subclass']);
const SECTIONS = {
  activity: ['activities.workspace', 'activity-guide', 'quick-effects', 'damage', 'uses'],
  effects: ['on-hit', 'passive'],
  growth: ['advancement'],
  advanced: ['basic', 'type', 'properties', 'equip', 'inventory', 'container', 'identification'],
};

const titles = {
  basic: '기본 정보', activity: '활동', effects: '효과',
  links: '분류·연결', advanced: '추가 설정', flow: '성장표',
  stats: '전투 수치', growth: '성장 상세',
};

export function itemEditorTabs(item) {
  const isClass = CLASS_TYPES.has(item?.type);
  if (isClass) return ['basic', 'flow', 'links', 'stats', 'growth', 'advanced'];
  const growth = item?.toObject?.()?.system?.advancement;
  return ['basic', 'activity', 'effects', 'links', ...(growth && typeof growth === 'object' ? ['growth'] : []), 'advanced'];
}

export function itemEditorTabLabel(tab) {
  return titles[tab];
}

export function defaultItemEditorTab(item) {
  return CLASS_TYPES.has(item?.type) ? 'flow' : 'basic';
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(label, action, data = {}) {
  const element = node('button', label);
  element.type = 'button';
  element.dataset.action = action;
  Object.assign(element.dataset, data);
  return element;
}

function field(label, control) {
  const container = node('label', label);
  container.append(control);
  return container;
}

function mirror(control, label) {
  if (!control) return null;
  if (typeof control.cloneNode !== 'function') {
    const controls = Array.from(control);
    if (!controls.length) return null;
    const select = node('select');
    select.dataset.workbenchTransient = '';
    select.setAttribute('aria-label', label);
    const current = controls.filter(input => input.checked);
    const placeholder = node('option', current.length > 1 ? '여러 개 선택됨' : '자동');
    placeholder.value = '__preserve__';
    select.append(placeholder);
    for (const input of controls) {
      const option = node('option', input.closest('label')?.textContent.trim() || input.value);
      option.value = input.value;
      select.append(option);
    }
    select.value = current.length === 1 ? current[0].value : '__preserve__';
    select.addEventListener('change', () => {
      if (select.value !== '__preserve__') for (const input of controls) input.checked = input.value === select.value;
    });
    return field(label, select);
  }
  const copy = control.cloneNode(true);
  copy.removeAttribute('name');
  copy.removeAttribute('id');
  copy.removeAttribute('hidden');
  for (const key of Object.keys(copy.dataset)) delete copy.dataset[key];
  copy.dataset.workbenchTransient = '';
  copy.setAttribute('aria-label', label);
  if (copy.tagName === 'SELECT' && ['단위','범위 단위'].includes(label)) {
    const units={ft:'피트',mi:'마일',m:'미터',km:'킬로미터',self:'자신',touch:'접촉',any:'제한 없음',spec:'특수'};
    for (const option of copy.options) if (units[option.value]) option.textContent=units[option.value];
  }
  if (control.multiple) {
    // The quick editor uses a compact single-value selector. Existing
    // multi-value settings remain intact until the user makes a selection.
    const selected = Array.from(control.selectedOptions).map(option => option.value);
    copy.multiple = false;
    copy.size = 1;
    if (selected.length !== 1) {
      const option = node('option', selected.length ? '여러 개 선택됨' : '자동');
      option.value = '__preserve__';
      copy.prepend(option);
      copy.value = '__preserve__';
    } else copy.value = selected[0];
  } else if (control.type === 'checkbox') copy.checked = control.checked;
  else copy.value = control.value;
  const transfer = () => {
    if (control.multiple) {
      if (copy.value === '__preserve__') return;
      Array.from(control.options).forEach(option => {
        option.selected = option.value === copy.value;
      });
    } else if (control.type === 'checkbox') control.checked = copy.checked;
    else control.value = copy.value;
  };
  copy.addEventListener('input', transfer);
  copy.addEventListener('change', transfer);
  const result = field(label, copy);
  if (label === '피해 수식' || label === '회복량') enhanceDiceFormulaInput(copy);
  return result;
}

function panel(label) {
  const box = node('section', null, 'ncm-workbench__card ncm-item-quick__card');
  box.append(node('h3', label));
  return box;
}

function block(parent, label) {
  const box = node('div', null, 'ncm-item-quick__block');
  box.append(node('h4', label));
  parent.append(box);
  return box;
}

function grid(parent, columns = 2) {
  const box = node('div', null, `ncm-workbench__grid-${columns}`);
  parent.append(box);
  return box;
}

function appendFields(parent, form, fields) {
  for (const [name, label] of fields) {
    const entry = mirror(form.elements.namedItem(name), label);
    if (entry) parent.append(entry);
  }
}

function splitDescription(value) {
  const match = String(value ?? '').match(/^\s*<p[^>]*>\s*<em[^>]*>([\s\S]*?)<\/em>\s*<\/p>/i);
  return { flavor: match?.[1] ?? '', rules: match ? value.slice(match[0].length) : value, flavorHtml: match?.[0] ?? '' };
}

function plainHtml(value) {
  const template = document.createElement('template');
  template.innerHTML = String(value ?? '').replace(/<\/(?:p|div|li)>|<br\s*\/?\s*>/gi, '\n');
  return template.content.textContent.trim();
}

function textHtml(value) {
  const box = document.createElement('div');
  box.textContent = value;
  return box.innerHTML.replace(/\r?\n/g, '<br>');
}

function descriptionFields(form, parent) {
  const original = form.elements.namedItem('description');
  if (!original) return;
  const parts = splitDescription(original.value);
  const flavor = node('textarea');
  const rules = node('textarea');
  flavor.rows = 4;
  rules.rows = 8;
  flavor.value = plainHtml(parts.flavor);
  rules.value = plainHtml(parts.rules);
  const initialFlavor = flavor.value;
  const initialRules = rules.value;
  flavor.dataset.workbenchTransient = '';
  rules.dataset.workbenchTransient = '';
  flavor.setAttribute('aria-label', '플레이버 텍스트');
  rules.setAttribute('aria-label', '기능 설명');
  const sync = () => {
    const f = flavor.value === initialFlavor ? parts.flavorHtml
      : flavor.value.trim() ? '<p><em>' + textHtml(flavor.value) + '</em></p>' : '';
    const r = rules.value === initialRules ? parts.rules
      : rules.value.trim() ? '<p>' + textHtml(rules.value) + '</p>' : '';
    original.value = f + r;
  };
  flavor.addEventListener('input', sync);
  rules.addEventListener('input', sync);
  parent.append(field('플레이버 텍스트', flavor), field('기능 설명', rules));
}

function damageRow(row, formulaSelector, typeSelector, removeSelector) {
  const formula = row.querySelector(formulaSelector);
  if (!formula) return null;
  const box = node('div', null, 'ncm-item-quick__damage');
  const types = Array.from(row.querySelectorAll(typeSelector));
  const copy = mirror(formula, '피해 수식');
  box.append(copy);
  const type = node('select');
  type.dataset.workbenchTransient = '';
  type.setAttribute('aria-label', '피해 유형');
  const selected = types.filter(entry => entry.getAttribute('aria-pressed') === 'true');
  const placeholder = node('option', selected.length > 1 ? '혼합 피해 유형' : '유형 선택');
  placeholder.value = '';
  type.append(placeholder);
  for (const entry of types) {
    const option = node('option', entry.textContent.trim());
    option.value = entry.dataset.damageType;
    option.selected = selected.length === 1 && selected[0] === entry;
    type.append(option);
  }
  type.addEventListener('change', () => {
    for (const entry of types) entry.setAttribute('aria-pressed', String(entry.dataset.damageType === type.value));
  });
  box.append(field('피해 유형', type));
  const remove = row.querySelector(removeSelector);
  if (remove) box.append(button('삭제', remove.dataset.action, { ...remove.dataset }));
  // Keep the calculated formula on its own row so both input modes align
  // the damage type and remove button with the editable formula controls.
  const preview = copy.querySelector('.ncm-dice-formula__preview');
  if (preview) box.append(preview);
  return box;
}

function targetFields(form, parent) {
  const range = grid(parent);
  appendFields(range, form, [
    ['activityWorkspaceRangeValue', '사거리'],
    ['activityWorkspaceRangeUnits', '단위'],
  ]);
  const type = form.elements.namedItem('activityWorkspaceTargetType');
  const count = form.elements.namedItem('activityWorkspaceTargetCount');
  const shape = form.elements.namedItem('activityWorkspaceTemplateType');
  if (!type || !count || !shape) return;
  const originalType = type.value;
  const originalCount = count.value;
  const originalShape = shape.value;
  const shapes = ['단일', '다수', '범위', '자신'];
  const getMode = () => type.value === 'self' ? '자신' : shape.value ? '범위'
    : count.value && Number(count.value) === 1 ? '단일' : '다수';
  const targetButtons = node('div', null, 'ncm-item-quick__segments');
  const extra = grid(parent);
  const body = node('div');
  const renderExtras = () => {
    body.replaceChildren();
    const mode = getMode();
    for (const b of targetButtons.children) b.setAttribute('aria-pressed', String(b.textContent === mode));
    if (mode === '범위') appendFields(body, form, [
      ['activityWorkspaceTemplateType', '범위 형태'],
      ['activityWorkspaceTemplateSize', '범위 크기'],
      ['activityWorkspaceTemplateUnits', '범위 단위'],
    ]);
    else if (mode !== '자신') {
      if (mode === '다수') appendFields(body, form, [['activityWorkspaceTargetCount', '대상 수']]);
      appendFields(body, form, [['activityWorkspaceTargetType', '대상 종류']]);
    }
  };
  for (const mode of shapes) {
    const choice = node('button', mode);
    choice.type = 'button';
    choice.addEventListener('click', () => {
      if (mode === '자신') {
        type.value = 'self'; count.value = '1'; shape.value = '';
      } else {
        type.value = originalType && originalType !== 'self' ? originalType : 'creature';
        if (mode === '범위') {
          shape.value = originalShape || Array.from(shape.options).find(option => option.value === 'radius')?.value
            || Array.from(shape.options).find(option => option.value)?.value || '';
          count.value = originalCount && Number(originalCount) > 1 ? originalCount : '';
        } else {
          shape.value = '';
          count.value = mode === '단일' ? '1' : originalCount && Number(originalCount) > 1 ? originalCount : '2';
        }
      }
      renderExtras();
    });
    targetButtons.append(choice);
  }
  extra.before(targetButtons);
  extra.replaceWith(body);
  body.className = 'ncm-workbench__grid-2';
  renderExtras();
}

function compactActivity(form, app, parent) {
  const item = app.selectedItem;
  const activities = Array.from(item?.system?.activities?.values?.() ?? []);
  const row = node('div', null, 'ncm-item-quick__row');
  if (activities.length) {
    const select = node('select');
    select.dataset.workbenchTransient = '';
    select.setAttribute('aria-label', '활동 선택');
    for (const activity of activities) {
      const option = node('option', activity.name || activity.type);
      option.value = activity.id;
      option.selected = activity.id === app.selectedActivityId;
      select.append(option);
    }
    select.addEventListener('change', () => app.constructor._selectActivityAction.call(
      app, { preventDefault() {} }, { dataset: { activityId: select.value } },
    ));
    row.append(select);
  }
  const types = mirror(form.elements.namedItem('activityWorkspaceNewType'), '새 활동 유형');
  if (types) row.append(types, button('＋ 활동', 'newActivityWorkspace'));
  if (activities.length && app.activityWorkspaceMode !== 'create') row.append(button('삭제', 'deleteActivity'));
  parent.append(row);
  if (!form.elements.namedItem('activityWorkspaceName')) {
    parent.append(node('p', activities.length ? '활동 탭에서 상세 설정을 편집할 수 있습니다.' : '현재 활동이 없습니다.', 'ncm-workbench__muted'));
    return;
  }
  const activation = grid(parent, 3);
  const itemUses = form.elements.namedItem('usesMax');
  const activityUses = form.elements.namedItem('activityWorkspaceUsesMax');
  const useFields = [];
  if (itemUses && (itemUses.value || !activityUses?.value)) useFields.push(['usesMax', '아이템 사용 횟수']);
  if (activityUses && (activityUses.value || !itemUses)) useFields.push(['activityWorkspaceUsesMax', '활동 사용 횟수']);
  const calculation = form.elements.namedItem('activityWorkspaceSaveCalculation');
  appendFields(activation, form, [
    ...(app.activityWorkspaceMode === 'create' ? [['activityWorkspaceName', '활동 이름']] : []),
    ['activityWorkspaceActivationType', '사용 방식'],
    ['activityWorkspaceAttackAbility', '공격 능력치'],
    ['activityWorkspaceAttackBonus', '명중 보너스'],
    ['activityWorkspaceSaveAbilities', '내성 능력치'],
    ['activityWorkspaceSaveDc', '내성 DC'],
    ...(calculation?.value ? [['activityWorkspaceSaveCalculation', 'DC 계산']] : []),
    ...useFields,
  ]);
  const recovery = activityUses?.value&&!itemUses?.value
    ? form.querySelector('[data-activity-workspace-recovery-period]')
    : form.querySelector('[data-recovery-period]');
  const recoveryField = mirror(recovery, '사용 횟수 회복');
  if (recoveryField) activation.append(recoveryField);
  else if (form.elements.namedItem('usesMax')) activation.append(button('회복 규칙 추가', 'addRecovery'));
  if (app.activityWorkspaceMode === 'create') parent.append(button('활동 저장', 'saveActivityWorkspace'));
  const target = block(parent, '사거리·대상');
  targetFields(form, target);
  const damage = block(parent, '피해·회복');
  const base = form.elements.namedItem('baseDamageFormula');
  if (base) {
    const baseBox = form.querySelector('[data-section-key="damage.base"]');
    if (baseBox) {
      const entry = damageRow(baseBox, '[name="baseDamageFormula"]', '[data-base-damage-type]', '[data-action="removeBaseDamage"]');
      if (entry) damage.append(node('small', '무기 기본 피해'), entry);
    }
  }
  const damageRows = form.querySelectorAll('[data-activity-workspace-damage-row]');
  for (const row of damageRows) {
    const entry = damageRow(
      row, '[data-activity-workspace-damage-formula]', '[data-activity-workspace-damage-type]',
      '[data-action="removeActivityWorkspaceDamage"]',
    );
    if (entry) damage.append(entry);
  }
  if (form.querySelector('[data-action="addActivityWorkspaceDamage"]')) {
    damage.append(button('＋ 피해 추가', 'addActivityWorkspaceDamage'));
  }
  const detail = grid(damage);
  appendFields(detail, form, [
    ['activityWorkspaceSaveOnSave', '내성 성공 시'],
    ['activityWorkspaceHealingFormula', '회복량'],
    ['activityWorkspaceHealingTypes', '회복 유형'],
  ]);
}

function compactEffects(form, app, parent) {
  const effects = block(parent, '효과');
  const buttons = node('div', null, 'ncm-item-quick__row');
  buttons.append(button('공용 효과 가져오기', 'importCommonEffect'), button('＋ 효과', 'createEffect'));
  effects.append(buttons);
  const item = app.selectedItem;
  const activity = item?.system?.activities?.get?.(app.selectedActivityId);
  const linked = new Set(Array.from(activity?.toObject?.().effects ?? []).map(e => e._id ?? e.id));
  for (const effect of item?.effects?.values?.() ?? []) {
    const row = node('div', null, 'ncm-workbench__effect-row');
    row.append(node('span', effect.name + (effect.transfer ? ' · 상시 전이' : linked.has(effect.id) ? ' · 활동 연결' : '')));
    if (activity && !effect.transfer) row.append(button(linked.has(effect.id) ? '연결 해제' : '연결', linked.has(effect.id) ? 'detachEffect' : 'attachEffect', { effectId: effect.id }));
    row.append(button('편집', 'editEffect', { effectId: effect.id }), button('삭제', 'deleteEffect', { effectId: effect.id }));
    effects.append(row);
  }
  if (!item?.effects?.size) effects.append(node('p', '연결된 효과 없음', 'ncm-workbench__muted'));
}

function renderBasic(app) {
  const form = app.form;
  const mount = form.querySelector('[data-item-quick]');
  if (!mount) return;
  mount.replaceChildren();
  const identity = panel('기본 정보');
  appendFields(identity, form, [['itemName', '이름']]);
  descriptionFields(form, identity);
  mount.append(identity);
  if (!CLASS_TYPES.has(app.selectedItem?.type)) {
    const core = panel('핵심 활동');
    compactActivity(form, app, core);
    compactEffects(form, app, identity);
    mount.append(core);
  }
}

export function showItemEditorTab(app, requested = app.activeItemTab) {
  const form = app.form;
  const item = app.selectedItem;
  const layout = form?.querySelector?.('[data-item-tab-area]');
  if (!layout || !item) return;
  const tabs = itemEditorTabs(item);
  const active = tabs.includes(requested) ? requested : defaultItemEditorTab(item);
  app.activeItemTab = active;
  layout.dataset.itemTabArea = active;
  for (const button of form.querySelectorAll('[data-item-tab]')) {
    const selected = button.dataset.itemTab === active;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-selected', String(selected));
  }
  const sections = active === 'advanced' && CLASS_TYPES.has(item.type)
    ? [...SECTIONS.advanced, ...SECTIONS.activity, ...SECTIONS.effects] : SECTIONS[active] ?? [];
  for (const section of layout.querySelectorAll(':scope > details[data-section-key]')) {
    section.hidden = !sections.includes(section.dataset.sectionKey);
  }
  for (const section of layout.querySelectorAll(':scope > [data-item-tab-panel]')) {
    section.hidden = section.dataset.itemTabPanel !== active;
  }
  enhanceWorkbenchDiceInputs(form);
  if (active === 'basic') renderBasic(app);
}
