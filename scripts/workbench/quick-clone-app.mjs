// 몬스터 간이 복제 창(2026-12-09): NPC를 복제하기 전에 CR·등급·성향·크기·유형·능력치와 보정을 고르고,
// 확인을 누르면 원본은 두고 설정을 적용한 복제본을 만든다.
import {
  CR_VALUES,
  GRADES,
  TEMPERAMENTS,
  computeQuickClone,
  crLabel,
  abilityModifier,
  crRow,
  floorAtOriginal,
  parseCr,
  proficiencyForCr,
  rollInteger,
} from './quick-clone-rules.mjs';
import { readQuickCloneRules } from './quick-clone-settings.mjs';
import {
  applyDamageScaling,
  attackDamageEntries,
  checkItemUpdates,
  countKeptChecks,
  planDamageScaling,
} from './quick-clone-damage.mjs';
import {
  QUICK_CLONE_PRESETS,
  existingItemNames,
  findPreset,
  itemCreateData,
  presetKey,
  resolvePreset,
} from './quick-clone-presets.mjs';

const MODULE_ID = 'nihil-compendium-module';
const DIALOG_ID = 'ncm-quick-clone';
export const ABILITY_KEYS = Object.freeze(['str', 'dex', 'con', 'int', 'wis', 'cha']);
const ABILITY_LABELS = Object.freeze({ str: '근력', dex: '민첩', con: '건강', int: '지능', wis: '지혜', cha: '매력' });
const ADJUST_FIELDS = Object.freeze([
  { key: 'hp', label: '체력' },
  { key: 'ac', label: 'AC' },
  { key: 'hit', label: '명중' },
  { key: 'damage', label: '피해/라운드' },
  { key: 'dc', label: 'DC' },
]);
const SPELL_ATTACK_KEYS = Object.freeze(['msak', 'rsak']);

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function localize(label) {
  const text = typeof label === 'string' ? label : label?.label;
  if (!text) return '';
  return globalThis.game?.i18n?.localize?.(text) ?? text;
}

function sizeChoices() {
  const sizes = globalThis.CONFIG?.DND5E?.actorSizes;
  if (sizes) return Object.entries(sizes).map(([key, value]) => ({ key, label: localize(value) || key }));
  return [
    { key: 'tiny', label: '초소형' },
    { key: 'sm', label: '소형' },
    { key: 'med', label: '중형' },
    { key: 'lg', label: '대형' },
    { key: 'huge', label: '거대형' },
    { key: 'grg', label: '초거대형' },
  ];
}

function creatureTypeChoices() {
  const types = globalThis.CONFIG?.DND5E?.creatureTypes ?? {};
  return Object.entries(types).map(([key, value]) => ({ key, label: localize(value) || key }));
}

function source(actor) {
  return actor?._source ?? actor?.toObject?.() ?? actor ?? {};
}

function positive(...candidates) {
  return candidates.map(Number).find((number) => Number.isFinite(number) && number > 0) ?? null;
}

/** 원본 NPC에서 창의 첫 상태를 만든다. original은 올리는 복제에서 지킬 원본 체력과 AC다. */
export function quickCloneStateFromActor(actor) {
  const system = source(actor).system ?? {};
  const cr = parseCr(system.details?.cr) ?? 0;
  const type = system.details?.type;
  return {
    name: `${actor?.name ?? ''} (복제)`,
    originalCr: cr,
    original: {
      hp: positive(system.attributes?.hp?.max, actor?.system?.attributes?.hp?.max),
      ac: positive(actor?.system?.attributes?.ac?.value, system.attributes?.ac?.flat),
    },
    cr,
    grade: 'normal',
    temperament: 'balanced',
    size: system.traits?.size || 'med',
    type: (typeof type === 'string' ? type : type?.value) || '',
    abilities: Object.fromEntries(ABILITY_KEYS.map((key) => [key, Number(system.abilities?.[key]?.value ?? 10)])),
    attacks: null,
    hpRoll: null,
    legendary: Number(system.resources?.legact?.max) > 0,
    adjust: { hp: 0, ac: 0, hit: 0, damage: 0, dc: 0 },
  };
}

/** 일반 등급 체력 범위에서 다시 굴린다. 등급 배수는 굴린 값에 적용한다. */
export function rerollQuickClone(
  state,
  rules,
  { random = Math.random } = {},
) {
  const row = crRow(rules, state.cr);
  return { ...state, hpRoll: rollInteger(row.hpMin, row.hpMax, random) };
}

function signedBonus(value) {
  if (!value) return '';
  return value > 0 ? `+${value}` : String(value);
}

/**
 * 복제본에 덮어쓸 자료. actor.clone(overrides)에 그대로 넘긴다.
 * 적용 순서: 자동 값 → 등급·성향 → 직접 보정(computeQuickClone에서 끝낸 값).
 */
export function buildQuickCloneOverrides(
  actor,
  state,
  computed,
) {
  const original = source(actor);
  const system = original.system ?? {};
  const type = system.details?.type;
  const typeData = typeof type === 'object' && type ? { ...type } : {};
  if (state.type) typeData.value = state.type;
  const bonuses = {};
  // 주문 공격과 주문 DC는 새 주문시전 능력치에서 기준값까지 모자라거나 넘는 만큼을 보너스로 넣는다.
  const spellcasting = system.attributes?.spellcasting;
  if (spellcasting && state.abilities?.[spellcasting] !== undefined) {
    const natural = proficiencyForCr(state.cr) + abilityModifier(state.abilities[spellcasting]);
    const originalNatural = proficiencyForCr(state.originalCr)
      + abilityModifier(system.abilities?.[spellcasting]?.value);
    const originalBonus = (value) => Number(String(value ?? '').replace(/\s+/g, '')) || 0;
    for (const key of SPELL_ATTACK_KEYS) {
      const hit = floorAtOriginal(
        computed.hit,
        originalNatural + originalBonus(system.bonuses?.[key]?.attack),
        { raises: computed.raises, adjust: computed.hitAdjust },
      );
      bonuses[key] = { attack: signedBonus(hit - natural) };
    }
    const dc = floorAtOriginal(
      computed.dc,
      8 + originalNatural + originalBonus(system.bonuses?.spell?.dc),
      { raises: computed.raises, adjust: computed.dcAdjust },
    );
    bonuses.spell = { dc: signedBonus(dc - 8 - natural) };
  }
  const legres = Math.max(Number(system.resources?.legres?.max) || 0, computed.legres);
  const name = String(state.name ?? '').trim() || `${original.name ?? actor?.name ?? ''} (복제)`;
  const overrides = {
    name,
    system: {
      details: { cr: state.cr, type: typeData },
      traits: { size: state.size },
      abilities: Object.fromEntries(ABILITY_KEYS.map((key) => [key, { value: Number(state.abilities?.[key] ?? 10) }])),
      attributes: {
        hp: { value: computed.hp, max: computed.hp, formula: computed.hpFormula.formula },
        ac: { calc: 'flat', flat: computed.ac },
      },
      ...(legres ? { resources: { legres: { max: legres } } } : {}),
      ...(Object.keys(bonuses).length ? { bonuses } : {}),
    },
    flags: {
      [MODULE_ID]: {
        quickClone: {
          source: actor?.uuid ?? null,
          cr: state.cr,
          grade: state.grade,
          temperament: state.temperament,
          hpRoll: state.hpRoll,
          adjust: { ...state.adjust },
          hp: computed.hp,
          hpFormula: computed.hpFormula.formula,
          ac: computed.ac,
          hit: computed.hit,
          dc: computed.dc,
          damage: computed.damage,
          attacks: computed.attacks,
        },
      },
    },
  };
  const token = original.prototypeToken ?? {};
  const prototypeToken = {};
  if (!token.name || token.name === original.name) prototypeToken.name = name;
  if (state.size !== (system.traits?.size || 'med')) {
    const size = Number(globalThis.CONFIG?.DND5E?.actorSizes?.[state.size]?.token) || null;
    if (size) Object.assign(prototypeToken, { width: size, height: size });
  }
  if (Object.keys(prototypeToken).length) overrides.prototypeToken = prototypeToken;
  return overrides;
}

function options(
  choices,
  selected,
) {
  return choices.map(({ key, label }) => (
    `<option value="${escapeHtml(key)}" ${String(key) === String(selected) ? 'selected' : ''}>${escapeHtml(label)}</option>`
  )).join('');
}

function attackRows(attacks) {
  if (!attacks.length) return '<p class="ncm-workbench__muted">주사위를 맞출 공격이 없습니다(직접 입력 공식·주사위 없는 공격은 그대로 둡니다).</p>';
  return `<ul class="ncm-quick-clone__list">${attacks.map((attack) => `
        <li><input name="scale.${escapeHtml(attack.key)}" type="checkbox" checked aria-label="${escapeHtml(attack.name)} 피해 맞추기">
          <span>${escapeHtml(attack.name)} <small>${escapeHtml(attack.formula)}</small></span>
          <span data-attack-preview="${escapeHtml(attack.key)}"></span></li>`).join('')}
      </ul>`;
}

function presetOptions() {
  const groups = new Map();
  for (const preset of QUICK_CLONE_PRESETS) {
    if (!groups.has(preset.group)) groups.set(preset.group, []);
    groups.get(preset.group).push(preset);
  }
  return Array.from(groups, ([group, presets]) => `<optgroup label="${escapeHtml(group)}">${presets.map((preset) => (
    `<option value="${escapeHtml(presetKey(preset))}">${escapeHtml(preset.name)} — ${escapeHtml([...preset.weapons, ...preset.features].join(', '))}</option>`
  )).join('')}</optgroup>`).join('');
}

function dialogContent(
  state,
  attacks = [],
) {
  const crOptions = CR_VALUES.map((cr) => ({ key: cr, label: `CR ${crLabel(cr)}` }));
  const types = creatureTypeChoices();
  if (state.type && !types.some((type) => type.key === state.type)) types.push({ key: state.type, label: state.type });
  const abilities = ABILITY_KEYS.map((key) => `
      <label>${ABILITY_LABELS[key]}<input name="ability.${key}" type="number" min="1" max="30" step="1" value="${state.abilities[key]}"></label>`).join('');
  const adjusts = ADJUST_FIELDS.map(({ key, label }) => `
      <label>${label}<input name="adjust.${key}" type="number" step="1" value="0" placeholder="±0"></label>`).join('');
  return `
  <div class="ncm-quick-clone__body">
    <section class="ncm-workbench__card">
      <h3>기본 <span>원본은 그대로 두고 복제본에 적용합니다</span></h3>
      <label>이름<input name="name" type="text" value="${escapeHtml(state.name)}"></label>
      <div class="ncm-quick-clone__grid">
        <label>CR<select name="cr">${options(crOptions, state.cr)}</select></label>
        <label>등급<select name="grade">${options(GRADES, state.grade)}</select></label>
        <label>성향<select name="temperament">${options(TEMPERAMENTS, state.temperament)}</select></label>
        <label>크기<select name="size">${options(sizeChoices(), state.size)}</select></label>
        <label>유형<select name="type"><option value=""></option>${options(types, state.type)}</select></label>
      </div>
      <p class="ncm-quick-clone__hint" data-hint="grade"></p>
    </section>
    <section class="ncm-workbench__card">
      <h3>능력치 <span>원본 값으로 채웠습니다</span></h3>
      <div class="ncm-quick-clone__grid ncm-quick-clone__grid--six">${abilities}</div>
    </section>
    <section class="ncm-workbench__card">
      <h3>자동 계산 <span>몬스터 클래스와 같은 기준 → 등급·성향 → 직접 보정</span></h3>
      <div class="ncm-quick-clone__preview">
        <div><strong>체력</strong><span data-preview="hp"></span>
          <button type="button" data-quick-clone="reroll-hp"><i class="fa-solid fa-dice" aria-hidden="true"></i> 다시 굴리기</button></div>
        <div><strong>AC</strong><span data-preview="ac"></span></div>
        <div><strong>공격 수</strong><span><input name="attacks" type="number" min="1" max="10" step="1"></span></div>
        <div><strong>피해/라운드</strong><span data-preview="damage"></span></div>
        <div><strong>숙련 보너스</strong><span data-preview="proficiency"></span></div>
        <div><strong>명중·DC</strong><span data-preview="check"></span></div>
      </div>
    </section>
    <section class="ncm-workbench__card">
      <h3>무기 피해 맞춤 <span>공격 1회 목표 = 자기 턴 피해 ÷ 공격 수, 주사위 종류는 두고 개수만 바꿉니다</span></h3>
      ${attackRows(attacks)}
    </section>
    <section class="ncm-workbench__card">
      <h3>특성·무기 추가 <span>프리셋에서 고르거나 컴펜디움·사이드바의 아이템을 끌어다 놓습니다. 추가한 무기도 같은 목표 피해로 맞춥니다</span></h3>
      <div class="ncm-quick-clone__row">
        <label>클래스 프리셋<select name="preset">${presetOptions()}</select></label>
        <button type="button" data-quick-clone="add-preset"><i class="fa-solid fa-plus" aria-hidden="true"></i> 프리셋 추가</button>
      </div>
      <p class="ncm-quick-clone__hint" data-preset-status></p>
      <ul class="ncm-quick-clone__list" data-additions></ul>
      <div class="ncm-quick-clone__drop" data-drop><i class="fa-solid fa-hand-pointer" aria-hidden="true"></i> 아이템을 여기에 끌어다 놓으세요</div>
    </section>
    <section class="ncm-workbench__card">
      <h3>직접 보정 <span>±N</span></h3>
      <div class="ncm-quick-clone__grid ncm-quick-clone__grid--five">${adjusts}</div>
    </section>
  </div>`;
}

function readNumber(
  root,
  name,
  fallback = 0,
) {
  const value = Number(root.querySelector(`[name="${name}"]`)?.value);
  return Number.isFinite(value) ? value : fallback;
}

function readState(
  root,
  previous,
) {
  const value = (name) => root.querySelector(`[name="${name}"]`)?.value ?? '';
  return {
    ...previous,
    name: value('name'),
    cr: parseCr(value('cr')) ?? previous.cr,
    grade: value('grade') || previous.grade,
    temperament: value('temperament') || previous.temperament,
    size: value('size') || previous.size,
    type: value('type'),
    abilities: Object.fromEntries(ABILITY_KEYS.map((key) => [key, readNumber(root, `ability.${key}`, previous.abilities[key])])),
    attacks: readNumber(root, 'attacks', previous.attacks ?? 1),
    adjust: Object.fromEntries(ADJUST_FIELDS.map(({ key }) => [key, readNumber(root, `adjust.${key}`, 0)])),
    scale: Object.fromEntries((previous.attackKeys ?? []).map((key) => [
      key,
      root.querySelector(`[name="scale.${key}"]`)?.checked ?? true,
    ])),
  };
}

function signedText(number) {
  return number >= 0 ? `+${number}` : `${number}`;
}

function adjustText(value) {
  return value ? ` (보정 ${signedText(value)})` : '';
}

const KEEP_TEXT = ' · 원본 유지';

function renderPreview(
  root,
  context,
) {
  const { state, computed, rules } = context;
  const temperament = rules.temperaments[state.temperament];
  const set = (key, text) => {
    const element = root.querySelector(`[data-preview="${key}"]`);
    if (element) element.textContent = text;
  };
  const { row } = computed;
  const roll = state.hpRoll === null ? '' : ` · 굴림 ${state.hpRoll} [${row.hpMin}–${row.hpMax}]`;
  set('hp', `${computed.hp} (${computed.hpFormula.formula}) · 기준 ${computed.gradedHp}${roll} ×${temperament.hp}${adjustText(state.adjust.hp)}${computed.keepsHp ? KEEP_TEXT : ''}`);
  set('ac', `${computed.ac} · 기준 ${row.ac}${adjustText(state.adjust.ac)}${computed.keepsAc ? KEEP_TEXT : ''}`);
  const turn = computed.usesLegendary ? ` · 자기 턴 ${Math.round(computed.turnDamage)}, 나머지는 전설 행동` : '';
  set('damage', `${computed.damage}${turn} · 공격 1회 ${computed.damagePerAttack.toFixed(1)} · 기준 ${computed.gradedDamage} ×${temperament.damage}${adjustText(state.adjust.damage)}`);
  set('proficiency', `+${computed.proficiency}`);
  const keptChecks = countKeptChecks(context.actor, computed);
  const keptText = keptChecks ? ` · 원본이 더 높은 ${keptChecks}개는 원본 유지` : '';
  set('check', `명중 ${signedText(computed.hit)}${adjustText(state.adjust.hit)} · DC ${computed.dc}${adjustText(state.adjust.dc)}${keptText}`);
  const plans = planDamageScaling(
    context.attacks,
    {
      abilities: state.abilities,
      target: computed.damagePerAttack,
      raises: computed.raises,
      adjust: computed.damageAdjustPerAttack,
    },
  );
  for (const plan of plans) {
    const element = root.querySelector(`[data-attack-preview="${plan.key}"]`);
    if (!element) continue;
    element.textContent = state.scale?.[plan.key] === false
      ? '그대로'
      : `${plan.fromDice} → ${plan.dice} · 평균 ${plan.current.toFixed(1)} → ${plan.projected.toFixed(1)}${plan.keeps ? KEEP_TEXT : ''}`;
  }
  const hint = root.querySelector('[data-hint="grade"]');
  if (hint) {
    hint.textContent = computed.legres
      ? `보스는 같은 CR에서 체력·피해·명중이 오르고 전설 저항 ${computed.legres}회를 얻습니다. CR은 올리지 않아도 됩니다.`
      : '';
  }
}

function wireDialog(
  dialog,
  context,
) {
  const root = dialog.element;
  const attacksInput = root.querySelector('[name="attacks"]');
  let shownCr = null;
  const update = () => {
    context.state = readState(root, context.state);
    if (shownCr !== context.state.cr) {
      // CR이 바뀌면 공격 수를 기준표 값으로 되돌리고, 앞 CR에서 굴린 체력을 버린다.
      if (attacksInput) attacksInput.value = String(crRow(context.rules, context.state.cr).attacks);
      context.state = { ...readState(root, context.state), hpRoll: null };
      shownCr = context.state.cr;
    }
    context.computed = computeQuickClone(context.state, context.rules);
    renderPreview(root, context);
  };
  root.addEventListener('change', update);
  root.addEventListener('input', update);
  root.addEventListener('click', async (event) => {
    const button = event.target?.closest?.('[data-quick-clone]');
    const action = button?.dataset.quickClone;
    if (!action) return;
    event.preventDefault();
    if (action === 'add-preset') {
      await addPreset(root, context, button);
      return;
    }
    if (action === 'remove-addition') {
      context.additions = context.additions.filter((addition) => addition.id !== button.dataset.id);
      renderAdditions(root, context);
      return;
    }
    if (action !== 'reroll-hp') return;
    context.state = rerollQuickClone(context.state, context.rules);
    update();
  });
  const drop = root.querySelector('[data-drop]');
  root.addEventListener('dragover', (event) => {
    event.preventDefault();
    drop?.classList.add('is-over');
  });
  root.addEventListener('dragleave', (event) => {
    if (!root.contains(event.relatedTarget)) drop?.classList.remove('is-over');
  });
  root.addEventListener('drop', async (event) => {
    event.preventDefault();
    drop?.classList.remove('is-over');
    await addDroppedItem(root, context, event);
  });
  renderAdditions(root, context);
  update();
}

function setPresetStatus(
  root,
  text,
) {
  const status = root.querySelector('[data-preset-status]');
  if (status) status.textContent = text;
}

function renderAdditions(
  root,
  context,
) {
  const list = root.querySelector('[data-additions]');
  if (!list) return;
  list.innerHTML = context.additions.map((addition) => `
        <li><img src="${escapeHtml(addition.img || 'icons/svg/item-bag.svg')}" alt="" width="24" height="24">
          <span>${escapeHtml(addition.name)} <small>${escapeHtml(addition.from)}</small></span>
          <button type="button" data-quick-clone="remove-addition" data-id="${escapeHtml(addition.id)}" aria-label="${escapeHtml(addition.name)} 빼기"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></li>`).join('');
}

function additionNames(context) {
  const names = existingItemNames(context.actor);
  for (const addition of context.additions) {
    for (const name of existingItemNames({ items: [{ name: addition.name, type: addition.data?.type, flags: addition.data?.flags }] })) names.add(name);
  }
  return names;
}

let additionCounter = 0;

function pushAddition(
  context,
  document,
  from,
) {
  const data = itemCreateData(document);
  context.additions.push({
    id: `add-${++additionCounter}`,
    name: data.name ?? document?.name ?? '',
    img: data.img ?? '',
    from,
    data,
  });
}

async function addPreset(
  root,
  context,
  button,
) {
  const preset = findPreset(root.querySelector('[name="preset"]')?.value);
  if (!preset) return;
  button.disabled = true;
  setPresetStatus(root, `${preset.name}: 찾는 중…`);
  try {
    const { found, missing, existing } = await resolvePreset(preset, additionNames(context));
    for (const entry of found) pushAddition(context, entry.document, `${preset.name} · ${entry.from}`);
    renderAdditions(root, context);
    const parts = [`${preset.name}: ${found.length}개 추가`];
    if (existing.length) parts.push(`이미 있음 ${existing.join(', ')}`);
    if (missing.length) parts.push(`컴펜디움에서 못 찾음 ${missing.join(', ')}(끌어다 놓아 추가)`);
    setPresetStatus(root, parts.join(' · '));
  } catch (error) {
    console.error(`${MODULE_ID} | 간이 복제 프리셋을 찾지 못했습니다.`, error);
    setPresetStatus(root, `${preset.name}: 찾는 중 오류 — ${error?.message ?? error}`);
  } finally {
    button.disabled = false;
  }
}

async function addDroppedItem(
  root,
  context,
  event,
) {
  const TextEditor = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  const data = TextEditor?.getDragEventData?.(event) ?? {};
  if (data.type !== 'Item') {
    setPresetStatus(root, '아이템만 끌어다 놓을 수 있습니다.');
    return;
  }
  const document = data.uuid ? await globalThis.fromUuid?.(data.uuid) : (data.data ?? null);
  if (!document) {
    setPresetStatus(root, '끌어다 놓은 아이템을 찾지 못했습니다.');
    return;
  }
  const pack = data.uuid?.startsWith('Compendium.') ? '컴펜디움' : '끌어다 놓음';
  pushAddition(context, document, pack);
  renderAdditions(root, context);
  setPresetStatus(root, `${document.name} 추가`);
}

/** 확인을 누르면 복제본을 만든다. 원본은 바꾸지 않는다. */
export async function createQuickClone(
  actor,
  state,
  computed,
  additions = [],
) {
  const overrides = buildQuickCloneOverrides(actor, state, computed);
  const clone = await actor.clone(overrides, { save: true });
  if (!clone) throw new Error('복제본을 만들지 못했습니다.');
  const enabledKeys = new Set((state.attackKeys ?? []).filter((key) => state.scale?.[key] !== false));
  if (additions.length) {
    const created = await clone.createEmbeddedDocuments('Item', additions.map((addition) => addition.data));
    const createdIds = new Set((created ?? []).map((item) => item.id));
    for (const entry of attackDamageEntries(clone)) {
      if (createdIds.has(entry.itemId)) enabledKeys.add(entry.key);
    }
  }
  if (enabledKeys.size) {
    await applyDamageScaling(
      clone,
      {
        target: computed.damagePerAttack,
        enabledKeys,
        raises: computed.raises,
        adjust: computed.damageAdjustPerAttack,
        keepKeys: new Set(state.attackKeys ?? []),
      },
    );
  }
  const checks = checkItemUpdates(clone, computed, actor);
  if (checks.length) await clone.updateEmbeddedDocuments('Item', checks);
  return clone;
}

/**
 * 간이 복제 창을 연다. onCreated(clone)으로 만든 복제본을 넘긴다(없으면 시트를 연다).
 * @param {Actor|string} actorOrId
 */
export async function openQuickClone(
  actorOrId,
  { onCreated = null } = {},
) {
  const actor = typeof actorOrId === 'string' ? globalThis.game?.actors?.get?.(actorOrId) : actorOrId;
  if (!actor || actor.type !== 'npc') {
    globalThis.ui?.notifications?.warn('간이 복제는 NPC 액터에만 쓸 수 있습니다.');
    return null;
  }
  if (!(actor.isOwner ?? globalThis.game?.user?.isGM)) {
    globalThis.ui?.notifications?.warn('이 액터를 복제할 권한이 없습니다.');
    return null;
  }
  const foundry = globalThis.foundry;
  foundry.applications.instances?.get?.(DIALOG_ID)?.close?.();
  const rules = readQuickCloneRules();
  const attacks = attackDamageEntries(actor);
  const context = {
    actor,
    additions: [],
    rules,
    attacks,
    state: { ...quickCloneStateFromActor(actor), attackKeys: attacks.map((attack) => attack.key) },
    computed: null,
  };
  const dialog = new foundry.applications.api.DialogV2({
    id: DIALOG_ID,
    classes: ['ncm-workbench', 'ncm-quick-clone'],
    window: { title: `간이 복제 · ${actor.name}`, icon: 'fa-solid fa-clone', resizable: true },
    position: { width: 760, height: 'auto' },
    form: { closeOnSubmit: false },
    content: dialogContent(context.state, attacks),
    buttons: [
      {
        action: 'create',
        label: '복제본 만들기',
        icon: 'fa-solid fa-clone',
        default: true,
        callback: async (
          _event,
          button,
          app,
        ) => {
          button.disabled = true;
          try {
            context.state = readState(app.element, context.state);
            context.computed = computeQuickClone(context.state, context.rules);
            const clone = await createQuickClone(actor, context.state, context.computed, context.additions);
            await app.close();
            if (onCreated) await onCreated(clone);
            else clone.sheet?.render?.(true);
            globalThis.ui?.notifications?.info(`간이 복제 완료: ${clone.name}. 체력 ${context.computed.hp} (${context.computed.hpFormula.formula}).`);
          } catch (error) {
            console.error(`${MODULE_ID} | 간이 복제 실패`, error);
            globalThis.ui?.notifications?.error(`간이 복제 실패: ${error?.message ?? error}`);
            button.disabled = false;
          }
        },
      },
      {
        action: 'cancel',
        label: '취소',
        callback: async (
          _event,
          _button,
          app,
        ) => {
          await app.close();
        },
      },
    ],
  });
  dialog.addEventListener(
    'render',
    () => wireDialog(dialog, context),
    { once: true },
  );
  await dialog.render({ force: true });
  return dialog;
}
