// 나레이션 피트(2026-11-29 마스터): 몬스터마다 상황별 나레이션을 `(묘사) 상황` 피트로 만들어 두고,
// 진행자가 시트에서 그 피트를 클릭하면 아이템 카드 대신 피트 본문을 나레이션 블록으로 모두에게 보인다.

export const NARRATION_PREFIX = /^\s*\(묘사\)\s*/;
const MODULE_ID = 'nihil-compendium-module';

// 채팅 로그 내보내기에도 같은 모양이 남도록 모양은 인라인 스타일로 둔다.
const BLOCK_STYLE = [
  'margin:0',
  'padding:10px 12px',
  'border:1px solid #8a6d3b',
  'border-left:4px solid #8a6d3b',
  'border-radius:4px',
  'background:rgba(138,109,59,0.12)',
  'font-size:14px',
  'line-height:1.7',
].join(';');

export function isNarrationItem(item) {
  return item?.type === 'feat' && NARRATION_PREFIX.test(item.name ?? '');
}

export function narrationTitle(item) {
  return String(item?.name ?? '').replace(NARRATION_PREFIX, '').trim();
}

// 로컬 월드에서는 채팅 메시지를 만들 때 <p>가 지워져 문단이 붙었다(2026-11-29 확인, 어느 모듈인지는 못 찾음).
// 문단을 div로 바꿔 어디서든 문단 사이가 남게 한다.
const PARAGRAPH_STYLE = 'margin:0 0 0.6em';

export function narrationHtml(body) {
  const paragraphs = String(body || '')
    .replace(/<p(\s[^>]*)?>/gi, `<div class="ncm-narration-p" style="${PARAGRAPH_STYLE}">`)
    .replace(/<\/p>/gi, '</div>');
  return `<div class="ncm-narration" style="${BLOCK_STYLE}">${paragraphs}</div>`;
}

async function enrich(
  html,
  item,
) {
  const editor = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  if (typeof editor?.enrichHTML !== 'function') return html;
  try {
    return await editor.enrichHTML(
      html,
      {
        relativeTo: item,
        rollData: item?.getRollData?.() ?? {},
      },
    );
  } catch {
    return html;
  }
}

function normalizeKey(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

/** 그 액터의 (묘사) 피트 중 상황 이름이 keys 중 하나와 같은 첫 피트(앞 key가 먼저). */
export function findNarration(
  items,
  keys,
) {
  const narrations = Array.from(items ?? []).filter(isNarrationItem);
  for (const key of keys) {
    const found = narrations.find((item) => normalizeKey(narrationTitle(item)) === normalizeKey(key));
    if (found) return found;
  }
  return null;
}

/** (묘사) 피트 본문을 나레이션 블록으로 모두에게 올린다. 링크·인라인 굴림은 enrichHTML로 살린다. */
export async function postNarration(
  item,
  speaker = null,
) {
  const content = narrationHtml(await enrich(
    item.system?.description?.value ?? '',
    item,
  ));
  const ChatMessage = globalThis.ChatMessage?.implementation ?? globalThis.ChatMessage;
  return ChatMessage.create({
    content,
    speaker: speaker ?? ChatMessage.getSpeaker?.({ actor: item.actor, token: item.actor?.token }),
    flags: {
      [MODULE_ID]: {
        narration: {
          itemUuid: item.uuid,
          title: narrationTitle(item),
        },
      },
    },
  });
}

/**
 * dnd5e.preDisplayCard: (묘사) 피트면 아이템 카드를 막고 본문을 나레이션 블록으로 모두에게 보인다
 * (굴림 공개 설정과 상관없음). 훅은 동기라 막은 뒤 따로 만든다.
 */
export function handleNarrationCard(
  item,
  messageConfig,
) {
  if (!isNarrationItem(item) || messageConfig?.create === false) return true;
  postNarration(
    item,
    messageConfig?.data?.speaker ?? null,
  ).catch((error) => {
    console.error(error);
    globalThis.ui?.notifications?.error(`나레이션을 올리지 못했습니다: ${error.message}`);
  });
  return false;
}

export function registerNarration(hooks = globalThis.Hooks) {
  hooks?.on?.(
    'dnd5e.preDisplayCard',
    handleNarrationCard,
  );
}
