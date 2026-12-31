import {
  FLAGS,
  MODULE_ID
} from "./constants.mjs";

const RESOURCE_KEYS = [FLAGS.ACTOR_RESOURCES, `-=${FLAGS.ACTOR_RESOURCES}`];

function hasResourceKey(value) {
  if ( !value || typeof value !== "object" ) return false;
  return RESOURCE_KEYS.some(key => Object.hasOwn(value, key))
    || Object.keys(value).some(key => key.startsWith(`${FLAGS.ACTOR_RESOURCES}.`));
}

/**
 * 이 갱신이 Actor 자원 flag를 바꾸는지 본다.
 * 워크벤치는 같은 flag 범위에 다른 값(contentKey 등)도 두므로, 범위 전체가 아니라 resources 키만 본다.
 */
export function containsActorResourceChanges(changes) {
  if ( !changes || typeof changes !== "object" ) return false;
  if ( hasResourceKey(changes.flags?.[MODULE_ID]) ) return true;
  if ( Object.hasOwn(changes, `-=${MODULE_ID}`) ) return true;
  if ( changes.flags && Object.hasOwn(changes.flags, `-=${MODULE_ID}`) ) return true;

  const resourcePath = `flags.${MODULE_ID}.${FLAGS.ACTOR_RESOURCES}`;
  return Object.keys(changes).some(key => {
    if ( key === resourcePath || key.startsWith(`${resourcePath}.`) ) return true;
    if ( key === `flags.${MODULE_ID}.-=${FLAGS.ACTOR_RESOURCES}` ) return true;
    if ( key === `flags.-=${MODULE_ID}` ) return true;
    if ( key === `flags.${MODULE_ID}` ) return hasResourceKey(changes[key]);
    return false;
  });
}

/** 보낸 값이 지금 값과 모두 같은지 본다. 지우는 키(-=)나 지금 없는 키가 있으면 다르다. */
function matchesCurrent(
  sent,
  current
) {
  if ( !sent || typeof sent !== "object" ) return sent === current;
  if ( !current || typeof current !== "object" ) return false;
  if ( Array.isArray(sent) && sent.length !== current.length ) return false;
  return Object.entries(sent).every(([key, value]) => (
    Object.hasOwn(current, key) && matchesCurrent(value, current[key])
  ));
}

/**
 * dnd5e 성장 창은 바뀌지 않은 flag까지 Actor 전체를 다시 저장한다.
 * 자원값이 지금과 같으면 자원을 바꾸는 저장이 아니다.
 */
function resendsSameResources(
  changes,
  actor
) {
  const { flags, ...rest } = changes;
  const { [FLAGS.ACTOR_RESOURCES]: sent, ...others } = flags?.[MODULE_ID] ?? {};
  if ( sent === undefined ) return false;
  const remaining = { ...rest, flags: { ...flags, [MODULE_ID]: others } };
  if ( containsActorResourceChanges(remaining) ) return false;
  return matchesCurrent(
    sent,
    actor?._source?.flags?.[MODULE_ID]?.[FLAGS.ACTOR_RESOURCES]
  );
}

export function canUserChangeActorResources(
  user,
  changes,
  actor
) {
  return user?.isGM === true
    || !containsActorResourceChanges(changes)
    || resendsSameResources(changes, actor);
}

/** 플레이어(비 GM)가 소유한 PC면 읽기 전용 자원 현황을 연다. */
export function canUserViewActorResources(
  user,
  actor
) {
  return !user?.isGM
    && actor?.type === "character"
    && actor.isOwner === true;
}
