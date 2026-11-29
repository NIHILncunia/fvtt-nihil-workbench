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

/**
 * dnd5e.preDisplayCard: (묘사) 피트면 카드 내용을 나레이션 블록으로 바꾸고 굴림 공개 설정과 상관없이 모두에게 보인다.
 * 본문 HTML은 enrichHTML로 링크·인라인 굴림을 살린 뒤 그대로 넣는다. 카드를 만들기 전에 바꿔야 하므로 비동기로 다시 만든다.
 */
export function handleNarrationCard(
  item,
  messageConfig,
) {
  if (!isNarrationItem(item) || messageConfig?.create === false) return true;
  const html = item.system?.description?.value ?? '';
  void (async () => {
    const content = narrationHtml(await enrich(
      html,
      item,
    ));
    const ChatMessage = globalThis.ChatMessage?.implementation ?? globalThis.ChatMessage;
    await ChatMessage.create({
      content,
      speaker: messageConfig?.data?.speaker ?? ChatMessage.getSpeaker?.({ actor: item.actor }),
      flags: {
        [MODULE_ID]: {
          narration: {
            itemUuid: item.uuid,
            title: narrationTitle(item),
          },
        },
      },
    });
  })().catch((error) => {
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
