// 액터의 기본 토큰 이미지를 바꿔도 장면에 이미 놓인 토큰은 코어가 바꾸지 않는다.
// 워크벤치에서 토큰 이미지를 저장하면, 옛 기본 이미지를 그대로 쓰던 배치 토큰도 새 이미지로 맞춘다.
// 장면에서 따로 다른 이미지를 준 토큰은 건드리지 않는다.

const TOKEN_IMAGE_PATH = 'prototypeToken.texture.src';

function readPath(
  source,
  path,
) {
  return path.split('.').reduce(
    (value, key) => (value && typeof value === 'object' ? value[key] : undefined),
    source,
  );
}

function updatedTokenImage(update) {
  if (!update || typeof update !== 'object') return undefined;
  if (Object.hasOwn(update, TOKEN_IMAGE_PATH)) return update[TOKEN_IMAGE_PATH];
  return readPath(
    update,
    TOKEN_IMAGE_PATH,
  );
}

// 저장 전에 부른다. 토큰 이미지가 바뀌지 않으면 null.
export function placedTokenImageChange(
  actor,
  update,
) {
  // 토큰 하나를 편집할 때는 같은 액터의 다른 토큰을 건드리지 않는다.
  if (actor.tokenTarget) return null;
  if (!actor || actor.pack) return null;
  const next = updatedTokenImage(update);
  if (typeof next !== 'string' || !next) return null;
  const source = actor.toObject?.() ?? actor._source ?? {};
  const previous = readPath(
    source,
    TOKEN_IMAGE_PATH,
  ) ?? '';
  if (previous === next) return null;
  return {
    actorId: actor.id,
    previous,
    next,
  };
}

function tokenImage(token) {
  return token?._source?.texture?.src ?? token?.texture?.src ?? '';
}

// 배치 토큰에는 한글·공백이 퍼센트 인코딩된 경로가 저장되기도 한다. 풀어서 비교한다.
function comparablePath(path) {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

// 장면별로 바꿀 배치 토큰 목록을 만든다.
export function placedTokenImageTargets(
  scenes,
  change,
) {
  if (!change) return [];
  const targets = [];
  for (const scene of scenes ?? []) {
    const tokens = [];
    for (const token of scene?.tokens ?? []) {
      if (token?.actorId !== change.actorId) continue;
      const current = tokenImage(token);
      if (current && comparablePath(current) !== comparablePath(change.previous)) continue;
      tokens.push({
        _id: token.id,
        'texture.src': change.next,
      });
    }
    if (tokens.length) targets.push({
      scene,
      tokens,
    });
  }
  return targets;
}

// 저장 뒤에 부른다. 바꾼 토큰 수를 돌려준다.
export async function syncPlacedTokenImages(
  change,
  scenes = globalThis.game?.scenes,
) {
  let count = 0;
  for (const { scene, tokens } of placedTokenImageTargets(
    scenes,
    change,
  )) {
    await scene.updateEmbeddedDocuments(
      'Token',
      tokens,
    );
    count += tokens.length;
  }
  return count;
}
