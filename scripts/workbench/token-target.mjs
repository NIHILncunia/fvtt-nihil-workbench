// 장면에 놓인 토큰 하나를 액터 편집기의 대상으로 바꾼다(2026-12-25 마스터 지시).
//
// 액터 편집기는 `actor.toObject().prototypeToken`을 읽고 `prototypeToken.*` 경로로 저장한다.
// 여기서 만드는 대상은 그 자리에 놓인 토큰의 실제 값을 넣고, 저장할 때 토큰과 액터로 나눈다.
// - 액터 연결이 꺼진 토큰: 액터 값도 이 토큰에만 저장된다(ActorDelta).
// - 액터 연결이 켜진 토큰: 액터 값은 원래 액터에 저장된다. 토큰 설정은 이 토큰에만 저장된다.

const TOKEN_PATH = 'prototypeToken.';
const targets = new WeakMap();

function hasPath(
  source,
  path,
) {
  let current = source;
  for (const key of path.split('.')) {
    if (!current || typeof current !== 'object' || !Object.hasOwn(
      current,
      key,
    )) return false;
    current = current[key];
  }
  return true;
}

export function isPlacedToken(token) {
  const scene = token?.parent;
  const scenes = globalThis.game?.scenes;
  return Boolean(token?.actor
    && scene?.tokens?.get?.(token.id) === token
    && (!scenes?.get || scenes.get(scene.id) === scene));
}

/** 액터 연결이 꺼진 토큰이 따로 가진 액터인지. 액터 목록에는 없으므로 저장 검사에서 따로 확인한다. */
export function isPlacedTokenActor(actor) {
  return Boolean(actor?.isToken && actor.token?.actor === actor && isPlacedToken(actor.token));
}

export function splitTokenUpdate(changes) {
  const token = {};
  const actor = {};
  for (const [path, value] of Object.entries(changes)) {
    if (path.startsWith(TOKEN_PATH)) token[path.slice(TOKEN_PATH.length)] = value;
    // 이름은 Foundry 기본 토큰 창처럼 토큰에만 저장한다.
    else if (path === 'name') token.name = value;
    else actor[path] = value;
  }
  return { token, actor };
}

async function updateTarget(
  token,
  changes,
) {
  const parts = splitTokenUpdate(changes);
  // 액터 연결을 바꾸면 token.actor가 달라지므로 액터부터 저장한다.
  if (Object.keys(parts.actor).length && !await token.actor.update(parts.actor)) return null;
  if (Object.keys(parts.token).length && !await token.update(parts.token)) return null;
  return tokenTargetActor(token);
}

/** 액터처럼 읽고 쓰는 토큰 대상. 같은 토큰에는 늘 같은 객체를 돌려준다. */
export function tokenTargetActor(token) {
  if (targets.has(token)) return targets.get(token);
  const overrides = {
    tokenTarget: () => token,
    name: () => token.name,
    folder: () => null,
    prototypeToken: () => token,
    toObject: () => () => {
      const { delta, ...prototypeToken } = token.toObject();
      return {
        ...token.actor.toObject(),
        name: token.name,
        prototypeToken,
      };
    },
    update: () => (changes) => updateTarget(
      token,
      changes,
    ),
  };
  const target = new Proxy(
    {},
    {
      get(_, key) {
        if (Object.hasOwn(
          overrides,
          key,
        )) return overrides[key]();
        const actor = token.actor;
        const value = actor?.[key];
        return typeof value === 'function' ? value.bind(actor) : value;
      },
      has: (_, key) => Object.hasOwn(
        overrides,
        key,
      ) || Boolean(token.actor && key in token.actor),
    },
  );
  targets.set(
    token,
    target,
  );
  return target;
}

/** 편집기가 목록 대신 쓰는 묶음. 토큰이 지워지면 대상도 찾지 못한다. */
export function tokenTargetCollection(token) {
  const collection = new Map();
  collection.get = (id) => isPlacedToken(token) && token.actor.id === id ? tokenTargetActor(token) : undefined;
  return collection;
}

export function tokenBarChoices(actor) {
  const token = actor.tokenTarget;
  const TokenClass = token?.constructor;
  if (!TokenClass?.getTrackedAttributeChoices) return null;
  const attributes = TokenClass.getTrackedAttributes?.(actor.system);
  return Object.fromEntries([
    ['', '없음'],
    ...TokenClass.getTrackedAttributeChoices(attributes).map((entry) => [entry.value, entry.label]),
  ]);
}

function ringEffectChoices() {
  const ring = globalThis.CONFIG?.Token?.ring;
  const flags = ring?.ringClass?.effects ?? {};
  const names = Object.keys(ring?.effects ?? {}).filter((key) => flags[key]);
  const base = flags.ENABLED ?? 1;
  return Object.fromEntries(Array.from(
    { length: 2 ** names.length },
    (_, bits) => {
      const chosen = names.filter((_name, index) => bits & (1 << index));
      return [
        chosen.reduce(
          (value, key) => value | flags[key],
          base,
        ),
        chosen.map((key) => globalThis.game?.i18n?.localize?.(ring.effects[key]) ?? key).join(' + ') || '없음',
      ];
    },
  ));
}

function shapeChoices(token) {
  const shapes = globalThis.CONST?.TOKEN_SHAPES ?? {};
  const grids = globalThis.CONST?.GRID_TYPES ?? {};
  const type = token.parent?.grid?.type;
  const labels = {
    ELLIPSE_1: '타원 1',
    ELLIPSE_2: '타원 2',
    TRAPEZOID_1: '사다리꼴 1',
    TRAPEZOID_2: '사다리꼴 2',
    RECTANGLE_1: '사각형 1',
    RECTANGLE_2: '사각형 2',
  };
  const allowed = type === grids.SQUARE
    ? ['RECTANGLE_1']
    : type === grids.GRIDLESS ? ['ELLIPSE_1', 'RECTANGLE_1'] : Object.keys(labels);
  return Object.fromEntries(allowed
    .filter((key) => key in shapes)
    .map((key) => [shapes[key], labels[key]]));
}

/** Foundry 기본 토큰 창에 있는 항목 가운데 액터 편집기의 토큰 탭에 없던 것. */
export function addPlacedTokenSections({
  actor,
  source,
  section,
  add: addField,
}) {
  const token = actor.tokenTarget;
  const localize = (value) => globalThis.game?.i18n?.localize?.(value) ?? value;
  const add = (
    group,
    path,
    title,
    kind = 'text',
    options = {},
  ) => {
    if (!hasPath(
      source.prototypeToken,
      path,
    )) return;
    addField(
      group,
      `${TOKEN_PATH}${path}`,
      title,
      kind,
      options,
    );
  };
  const ratio = { min: 0, max: 1, step: 0.05 };

  const placement = section(
    'token',
    '위치·상태',
  );
  add(placement, 'x', '가로 위치 (픽셀)', 'number', { integer: true });
  add(placement, 'y', '세로 위치 (픽셀)', 'number', { integer: true });
  add(placement, 'elevation', '고도', 'number');
  add(placement, 'rotation', '회전 (도)', 'number', { min: 0, max: 360 });
  add(placement, 'sort', '겹침 순서', 'number', { integer: true });
  add(placement, 'movementAction', '이동 방식', 'text', {
    nullable: true,
    choices: {
      '': '기본값',
      ...Object.fromEntries(Object.entries(globalThis.CONFIG?.Token?.movement?.actions ?? {})
        .map(([key, action]) => [key, localize(action.label ?? key)])),
    },
  });
  add(placement, 'hidden', '플레이어에게 숨김', 'boolean');
  add(placement, 'locked', '위치 잠금', 'boolean');
  add(placement, 'lockRotation', '회전 잠금', 'boolean');

  const appearance = section(
    'token',
    '모양·이미지 맞춤',
  );
  add(appearance, 'alpha', '불투명도', 'number', ratio);
  add(appearance, 'shape', '차지하는 모양', 'number', { integer: true, choices: shapeChoices(token) });
  add(appearance, 'texture.fit', '이미지 맞춤', 'text', {
    choices: {
      fill: '늘려 채우기',
      contain: '안에 맞추기',
      cover: '덮어 채우기',
      width: '너비에 맞추기',
      height: '높이에 맞추기',
    },
  });
  add(appearance, 'texture.anchorX', '이미지 가로 기준점', 'number', { step: 0.05 });
  add(appearance, 'texture.anchorY', '이미지 세로 기준점', 'number', { step: 0.05 });
  add(appearance, 'occludable.radius', '가림 반경', 'number', { min: 0 });

  const ring = section(
    'token',
    '동적 토큰 고리',
  );
  add(ring, 'ring.enabled', '고리 사용', 'boolean');
  add(ring, 'ring.colors.ring', '고리 색상 (비우면 기본값)', 'color');
  add(ring, 'ring.colors.background', '배경 색상 (비우면 기본값)', 'color');
  add(ring, 'ring.effects', '고리 효과', 'number', { integer: true, choices: ringEffectChoices() });
  add(ring, 'ring.subject.texture', '고리 안 이미지 경로', 'text', { nullable: true });
  add(ring, 'ring.subject.scale', '고리 안 이미지 배율', 'number', { min: 0.5, step: 0.05 });

  const marker = section(
    'token',
    '턴 표시',
  );
  add(marker, 'turnMarker.mode', '표시 방식', 'number', {
    integer: true,
    choices: { 0: '표시 안 함', 1: '기본값', 2: '직접 지정' },
  });
  add(marker, 'turnMarker.animation', '움직임', 'text', {
    nullable: true,
    choices: {
      '': '기본값',
      ...Object.fromEntries((globalThis.CONFIG?.Combat?.settings?.turnMarkerAnimations ?? [])
        .map(({ value, label }) => [value, label])),
    },
  });
  add(marker, 'turnMarker.src', '표시 이미지 경로', 'text', { nullable: true });
  add(marker, 'turnMarker.disposition', '소속 색으로 물들이기', 'boolean');
}

/** 토큰 HUD의 톱니를 가로챈다. 판정은 누를 때 하며, 대상이 아니면 기존 창이 그대로 뜬다. */
export function bindTokenHudConfig({
  hud,
  html,
  allowed,
  open,
}) {
  const root = html?.querySelector ? html : html?.[0];
  const button = root?.querySelector?.('[data-action="config"]');
  if (!button) return false;
  button.addEventListener(
    'click',
    (event) => {
      const token = hud.document ?? hud.object?.document;
      if (!allowed(token)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      open(token);
    },
    { capture: true },
  );
  return true;
}
