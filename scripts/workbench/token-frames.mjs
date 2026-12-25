// 룰북 몬스터의 토큰 프레임 선택(2026-12-25 마스터 지시).
//
// 룰북 데이터에서 온 기본 몬스터만 적·우호·중립·비밀 프레임 토큰을 골라 쓴다. 룩스테라 몬스터와 직접 만든 액터는 대상이 아니다.
// 프레임별 이미지는 완성된 그림이며, 아래 순서로 찾는다.
// 1. 액터 플래그 `flags.ncoc-rule-data.tokenFrames`: { enemy, friendly, neutral, secret } 주소
// 2. 지금 토큰 이미지와 같은 폴더의 `이름 (적).webp`, `이름 (우호).webp`, `이름 (중립).webp`, `이름 (비밀).webp`

export const RULE_DATA_MODULE_ID = 'ncoc-rule-data';
export const TOKEN_FRAMES_FLAG = 'tokenFrames';
export const TOKEN_FRAMES = Object.freeze([
  Object.freeze({ key: 'enemy', label: '적' }),
  Object.freeze({ key: 'friendly', label: '우호' }),
  Object.freeze({ key: 'neutral', label: '중립' }),
  Object.freeze({ key: 'secret', label: '비밀' }),
]);

const FRAME_SUFFIX = new RegExp(`\\s*\\((?:${TOKEN_FRAMES.map((frame) => frame.label).join('|')})\\)$`);
const NON_RULEBOOK_PACK = /^(?:base|luxterra)-/;

function decoded(path) {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

function comparablePath(path) {
  return decoded(String(path ?? '').split(/[?#]/)[0]).normalize('NFC');
}

/** 룰북별 크리처 컴펜디움인지. 룩스테라와 공용(base) 컴펜디움은 뺀다. */
export function isRulebookActorPack(collection) {
  const [moduleId, packName] = String(collection ?? '').split('.');
  return moduleId === RULE_DATA_MODULE_ID
    && Boolean(packName?.endsWith('-actors'))
    && !NON_RULEBOOK_PACK.test(packName);
}

/** 액터가 나온 컴펜디움. 월드에서 복제한 액터는 원본 액터를 따라간다. */
export function actorOriginPack(
  actor,
  actors = globalThis.game?.actors,
) {
  const visited = new Set();
  let current = actor;
  while (current && !visited.has(current)) {
    visited.add(current);
    if (current.pack) return current.pack;
    const sources = [
      current._stats?.compendiumSource,
      current.flags?.core?.sourceId,
      current._stats?.duplicateSource,
    ].filter((source) => typeof source === 'string');
    const compendium = sources.find((source) => source.startsWith('Compendium.'));
    if (compendium) return compendium.split('.').slice(1, 3).join('.');
    const parent = sources.find((source) => source.startsWith('Actor.'));
    current = parent ? actors?.get?.(parent.split('.')[1]) : null;
  }
  return null;
}

export function isRulebookMonster(
  actor,
  actors = globalThis.game?.actors,
) {
  return actor?.type === 'npc' && isRulebookActorPack(actorOriginPack(
    actor,
    actors,
  ));
}

/** 프레임별 이미지 주소. 찾을 근거가 없으면 빈 배열이다. */
export function tokenFrameImages(
  actor,
  tokenPath,
) {
  const saved = actor?.flags?.[RULE_DATA_MODULE_ID]?.[TOKEN_FRAMES_FLAG];
  if (saved && typeof saved === 'object') {
    return TOKEN_FRAMES
      .filter((frame) => typeof saved[frame.key] === 'string' && saved[frame.key])
      .map((frame) => ({ ...frame, src: saved[frame.key] }));
  }
  const path = decoded(String(tokenPath ?? '').split(/[?#]/)[0]);
  const match = /^(.*?)(\.[a-z0-9]+)$/i.exec(path);
  if (!match) return [];
  const base = match[1].replace(
    FRAME_SUFFIX,
    '',
  );
  return TOKEN_FRAMES.map((frame) => ({
    ...frame,
    src: `${base} (${frame.label})${match[2]}`,
  }));
}

export function selectedTokenFrame(
  frames,
  tokenPath,
) {
  const current = comparablePath(tokenPath);
  return frames.find((frame) => comparablePath(frame.src) === current)?.key ?? '';
}

export function tokenFrameImageExists(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    image.src = src;
  });
}

/** 편집기의 프레임 선택 칸을 토큰 이미지 경로 칸과 잇는다. */
export async function bindTokenFrameSelect({
  select,
  control,
  actor,
  exists = tokenFrameImageExists,
}) {
  if (!select || !control) return;
  const placeholder = select.querySelector('option[value=""]');
  let frames = [];
  let request = 0;
  const refresh = async () => {
    const current = ++request;
    const candidates = tokenFrameImages(
      actor,
      control.value,
    );
    const found = await Promise.all(candidates.map((frame) => exists(frame.src)));
    if (current !== request) return;
    frames = candidates.filter((_, index) => found[index]);
    for (const option of select.options) {
      if (option.value) option.disabled = !frames.some((frame) => frame.key === option.value);
    }
    select.disabled = !frames.length;
    if (placeholder) placeholder.textContent = frames.length ? '프레임 선택' : '프레임 이미지 없음';
    select.value = selectedTokenFrame(
      frames,
      control.value,
    );
  };
  select.addEventListener(
    'change',
    () => {
      const frame = frames.find((entry) => entry.key === select.value);
      if (!frame) return;
      control.value = frame.src;
      control.dispatchEvent(new Event(
        'input',
        { bubbles: true },
      ));
    },
  );
  control.addEventListener(
    'input',
    refresh,
  );
  await refresh();
}
