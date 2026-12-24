// 새 액터의 「크리처」 만들기. 성장 클래스 자료와 생성 처리는 ncoc-rule-data 모듈의 API가 맡고,
// 여기서는 고른 값을 읽어 화면 자료로 바꾸기만 한다.

const RULE_MODULE_ID = 'ncoc-rule-data';
const CONTROLS = Object.freeze({
  family: 'creatureFamily',
  classUuid: 'creatureClass',
  subclassUuid: 'creatureSubclass',
  cr: 'creatureCr',
  tier: 'creatureTier',
  manual: 'creatureManual',
});

export function creatureApi() {
  const module = globalThis.game?.modules?.get?.(RULE_MODULE_ID);
  return module?.active && typeof module.api?.creatures?.create === 'function'
    ? module.api.creatures
    : null;
}

export function defaultCreatureDraft() {
  return {
    family: '',
    classUuid: '',
    subclassUuid: '',
    cr: '1',
    tier: 'normal',
    manual: false,
  };
}

export function readCreatureControls(
  form,
  draft,
) {
  const next = { ...defaultCreatureDraft(), ...draft };
  for (const [key, name] of Object.entries(CONTROLS)) {
    const control = form?.elements?.namedItem?.(name) ?? form?.elements?.[name];
    if (!control) continue;
    next[key] = control.type === 'checkbox' ? Boolean(control.checked) : control.value;
  }
  // 클래스를 바꾼 직후에는 화면에 앞 클래스의 팩션·형태가 남아 있으므로 버린다.
  if (draft?.classUuid && next.classUuid !== draft.classUuid) next.subclassUuid = '';
  return next;
}

// 대분류를 바꾸면 앞 대분류의 클래스는 남기지 않고 새 대분류의 첫 클래스를 고른다.
export function resolveCreatureDraft(
  draft,
  groups,
) {
  const group = groups.find((entry) => entry.family === draft.family) ?? groups[0];
  const selected = group?.classes.find((entry) => entry.uuid === draft.classUuid) ?? group?.classes[0];
  return {
    ...draft,
    family: group?.family ?? '',
    classUuid: selected?.uuid ?? '',
  };
}

export async function creatureCreationContext(
  draft,
  api = creatureApi(),
) {
  const groups = await api.classes();
  const resolved = resolveCreatureDraft(
    { ...defaultCreatureDraft(), ...draft },
    groups,
  );
  const group = groups.find((entry) => entry.family === resolved.family);
  const subclasses = resolved.classUuid
    ? await api.subclasses?.({ classUuid: resolved.classUuid, cr: Number(resolved.cr) })
    : null;
  const subclass = subclasses?.choices.find((entry) => entry.value === resolved.subclassUuid) ?? subclasses?.choices[0];
  resolved.subclassUuid = subclass?.value ?? '';
  const mark = (
    value,
    label,
    current,
  ) => ({
    value: String(value),
    label,
    selected: String(value) === String(current),
  });
  return {
    draft: resolved,
    empty: !groups.length,
    manual: resolved.manual,
    families: groups.map((entry) => mark(
      entry.family,
      `${entry.family} (${entry.classes.length})`,
      resolved.family,
    )),
    classes: (group?.classes ?? []).map((entry) => mark(
      entry.uuid,
      entry.name,
      resolved.classUuid,
    )),
    subclass: subclasses ? {
      label: subclasses.label,
      choices: subclasses.choices.map((entry) => mark(
        entry.value,
        entry.label,
        resolved.subclassUuid,
      )),
    } : null,
    stages: api.stages().map((entry) => mark(
      entry.value,
      entry.label,
      resolved.cr,
    )),
    tiers: api.tiers().map((entry) => mark(
      entry.value,
      entry.label,
      resolved.tier,
    )),
  };
}

/** 고른 값으로 크리처를 만든다. 직접 고르다 취소하면 null을 돌려준다. */
export async function createWorkbenchCreature(
  source,
  draft,
  api = creatureApi(),
) {
  if (!api) throw new Error('NCOC Rule Data 모듈이 켜져 있어야 크리처를 만들 수 있습니다.');
  if (!draft?.classUuid) throw new Error('클래스를 고르십시오.');
  return api.create({
    source,
    classUuid: draft.classUuid,
    cr: Number(draft.cr),
    tier: draft.tier,
    subclassUuid: draft.subclassUuid || undefined,
    manual: Boolean(draft.manual),
  });
}
