import { legacyModeType } from '../shared/effect-change-types.mjs';

const ABILITIES = { str: '근력', dex: '민첩', con: '건강', int: '지능', wis: '지혜', cha: '매력' };
const ABILITY_FIELDS = { value: '능력치', bonuses: '보정', proficient: '내성 숙련', save: '내성' };
const COMMON_NAMES = {
  'system.attributes.ac.bonus': '방어도(AC) 보너스',
  'system.attributes.ac.flat': '고정 방어도(AC)',
  'system.attributes.hp.max': '최대 HP',
  'system.attributes.hp.bonuses.overall': '최대 HP 보너스',
  'system.attributes.hp.bonuses.level': '레벨당 HP 보너스',
  'system.attributes.init.bonus': '우선권 보너스',
  'system.attributes.spelldc': '주문 내성 DC',
  'system.bonuses.abilities.check': '모든 능력 판정 보너스',
  'system.bonuses.abilities.save': '모든 내성 굴림 보너스',
  'system.bonuses.abilities.skill': '모든 기술 판정 보너스',
  'system.bonuses.mwak.attack': '근접 무기 공격 명중 보너스',
  'system.bonuses.mwak.damage': '근접 무기 공격 피해 보너스',
  'system.bonuses.rwak.attack': '원거리 무기 공격 명중 보너스',
  'system.bonuses.rwak.damage': '원거리 무기 공격 피해 보너스',
  'system.bonuses.msak.attack': '근접 주문 공격 명중 보너스',
  'system.bonuses.msak.damage': '근접 주문 공격 피해 보너스',
  'system.bonuses.rsak.attack': '원거리 주문 공격 명중 보너스',
  'system.bonuses.rsak.damage': '원거리 주문 공격 피해 보너스',
  'system.bonuses.spell.dc': '주문 내성 DC 보너스',
  'system.traits.dr.value': '피해 저항',
  'system.traits.di.value': '피해 면역',
  'system.traits.dv.value': '피해 취약',
  'system.traits.ci.value': '상태 면역',
  'flags.midi-qol.advantage.all': '모든 굴림 유리점',
  'flags.midi-qol.disadvantage.all': '모든 굴림 불리점',
  'flags.midi-qol.advantage.attack.all': '모든 공격 굴림 유리점',
  'flags.midi-qol.disadvantage.attack.all': '모든 공격 굴림 불리점',
  'flags.midi-qol.advantage.ability.save.all': '모든 내성 굴림 유리점',
  'flags.midi-qol.disadvantage.ability.save.all': '모든 내성 굴림 불리점',
};

function localize(value) {
  return value ? globalThis.game?.i18n?.localize?.(value) ?? value : '';
}

function categoryOf(key) {
  if (key.startsWith('system.abilities.')) return '능력치·내성';
  if (key.startsWith('system.skills.')) return '기술';
  if (key.startsWith('system.traits.')) return '저항·면역·특성';
  if (key.startsWith('system.attributes.movement.')) return '이동';
  if (key.startsWith('system.attributes.senses.')) return '감각';
  if (key.startsWith('system.attributes.') || key.startsWith('system.bonuses.')) return '전투 수치';
  if (key.startsWith('flags.midi-qol.')) return 'Midi-QOL';
  if (key.startsWith('flags.dnd5e.')) return 'D&D5e 플래그';
  if (key.startsWith('ATL.')) return '토큰·조명';
  if (key.startsWith('macro.') || key.startsWith('flags.dae.')) return 'DAE·매크로';
  if (key.startsWith('flags.')) return '모듈 플래그';
  return '기타';
}

function keyName(key, spec, category) {
  if (COMMON_NAMES[key]) return COMMON_NAMES[key];
  const [, ability, field] = key.match(/^system\.abilities\.([^.]+)\.([^.]+)$/) ?? [];
  if (ABILITY_FIELDS[field] && ABILITIES[ability]) return `${ABILITIES[ability]} ${ABILITY_FIELDS[field]}`;
  const [, movement] = key.match(/^system\.attributes\.movement\.([^.]+)$/) ?? [];
  if (movement) {
    const label = globalThis.CONFIG?.DND5E?.movementTypes?.[movement];
    if (label) return `${localize(label.label ?? label)} 이동속도`;
  }
  const path = category && `dae.${category}.fieldData.${key}.name`;
  const translated = localize(path);
  return (translated && translated !== path ? translated : localize(spec?.label)) || key;
}

// DAE accepts the system's actor specs and fields registered by other active modules.
// Its optional metadata file augments those keys with labels, rather than adding unsupported keys.
export function effectKeyChoices({ current = '', specs = {}, extra = [], metadata = {} } = {}) {
  const categories = new Map(Object.entries(metadata).flatMap(([category, keys]) =>
    Array.isArray(keys) ? keys.map(key => [key, category]) : []));
  const keys = new Set([...Object.keys(specs), ...extra]);
  const entries = [];
  for (const key of keys) {
    if (!key || key.endsWith('.') || ['data', 'system', '__'].includes(key) || categories.get(key) === 'Hidden') continue;
    const spec = specs[key];
    const category = categories.get(key);
    const descriptionPath = category && `dae.${category}.fieldData.${key}.description`;
    const description = localize(descriptionPath);
    entries.push({
      key,
      name: keyName(key, spec, category),
      category: categoryOf(key),
      description: description && description !== descriptionPath ? description : localize(spec?._description),
      forcedType: Number.isInteger(spec?.forcedMode) && spec.forcedMode >= 0 ? legacyModeType(spec.forcedMode) : null,
    });
  }
  if (current && !entries.some(entry => entry.key === current)) {
    entries.push({ key: current, name: current, category: '기존 설정', description: '현재 효과에 저장된 키', forcedType: null });
  }
  return entries.sort((a, b) => a.category.localeCompare(b.category, 'ko') || a.name.localeCompare(b.name, 'ko') || a.key.localeCompare(b.key));
}

function nativeActorKeys() {
  const schemas = Object.values(globalThis.CONFIG?.Actor?.dataModels ?? {}).map(model => model.schema);
  const keys = [...Object.keys(COMMON_NAMES).filter(key => key.startsWith('system.')), ...Object.keys(ABILITIES).map(ability => `system.abilities.${ability}.value`)];
  return keys.filter(key => schemas.some(schema => schema?.getField?.(key.slice(7))));
}

let metadataPromise;
async function registeredEffectKeys(current, enchantment) {
  const daeModule = globalThis.game?.modules?.get?.('dae');
  const dae = daeModule?.active ? daeModule.api ?? globalThis.DAE : null;
  const specs = (enchantment ? dae?.ValidSpec?.itemSpecs : dae?.ValidSpec?.actorSpecs)?.union?.allSpecsObj ?? {};
  let metadata = {};
  if (dae) {
    metadataPromise ??= globalThis.foundry.utils.fetchJsonWithTimeout('modules/dae/data/field-data.json').catch(() => ({}));
    metadata = await metadataPromise;
  }
  const extra = dae ? (enchantment ? [] : dae.otherValidSpecKeys ?? []) : (enchantment ? [] : nativeActorKeys());
  return effectKeyChoices({ current, specs, extra, metadata });
}

export async function pickEffectKey(current = '', { enchantment = false } = {}) {
  const entries = await registeredEffectKeys(current, enchantment);
  const categories = [...new Set(entries.map(entry => entry.category))];
  const Dialog = globalThis.foundry.applications.api.DialogV2;
  return (await Dialog.wait({
    window: { title: '활성 효과 키 선택' },
    position: { width: 720 },
    content: `<div class="ncm-effect-key-picker">
      <div class="ncm-effect-key-filters">
        <label>분류<select data-key-category><option value="">전체 분류</option></select></label>
        <label>효과 이름 또는 키 검색<input type="search" data-key-search placeholder="예: 방어도, 명중, midi-qol"></label>
      </div>
      <small data-key-count></small>
      <select name="effectKey" size="12" aria-label="활성 효과 키 목록"></select>
      <div class="ncm-effect-key-info"><strong data-key-name></strong><code data-key-path></code><small data-key-description></small></div>
    </div>`,
    buttons: [
      { action: 'select', label: '선택', icon: 'fa-solid fa-check', default: true, callback: (_event, button) => ({ entry: entries.find(entry => entry.key === button.form.elements.effectKey.value) }) },
      { action: 'cancel', label: '취소', callback: () => ({}) },
    ],
    render: (_event, dialog) => {
      const root = dialog.element.querySelector('.ncm-effect-key-picker');
      const filter = root.querySelector('[data-key-category]');
      const search = root.querySelector('[data-key-search]');
      const list = root.querySelector('[name="effectKey"]');
      const count = root.querySelector('[data-key-count]');
      const details = () => {
        const entry = entries.find(candidate => candidate.key === list.value);
        root.querySelector('[data-key-name]').textContent = entry?.name ?? '';
        root.querySelector('[data-key-path]').textContent = entry?.key ?? '';
        root.querySelector('[data-key-description]').textContent = entry?.description ?? '';
      };
      const refresh = () => {
        const previous = list.value || current;
        const query = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
        const visible = entries.filter(entry => (!filter.value || entry.category === filter.value)
          && query.every(word => `${entry.name} ${entry.key} ${entry.description}`.toLowerCase().includes(word)));
        list.replaceChildren(...visible.map(entry => new Option(entry.name === entry.key ? entry.key : `${entry.name} · ${entry.key}`, entry.key)));
        if (visible.some(entry => entry.key === previous)) list.value = previous;
        else list.selectedIndex = visible.length ? 0 : -1;
        count.textContent = `${visible.length.toLocaleString('ko-KR')}개 / 전체 ${entries.length.toLocaleString('ko-KR')}개`;
        details();
      };
      for (const category of categories) filter.add(new Option(category, category));
      filter.addEventListener('change', refresh);
      search.addEventListener('input', refresh);
      list.addEventListener('change', details);
      refresh();
      search.focus();
    },
    rejectClose: false,
  }))?.entry;
}

export function applyEffectKeySelection(input, mode, entry) {
  input.value = entry.key;
  input.title = entry.name;
  if (entry.forcedType && mode && Array.from(mode.options).some(option => option.value === entry.forcedType)) {
    mode.value = entry.forcedType;
    mode.dispatchEvent(new Event('change', { bubbles: true }));
  }
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
