// 채팅 로그 HTML 줄이기(2026-11-29). 방식은 Created Gallery(MIT, heart11111)의 내보내기를 따랐다.
// 1. 같은 style=""이 되풀이되면 짧은 클래스 하나로 바꾼다. 하트 로그는 메시지마다 같은 인라인 스타일을 달아
//    2,000여 건 로그에서 1MB가 넘었다. `:where()`로 우선순위를 0으로 두고 `!important`를 붙여
//    인라인 스타일과 같은 자리에 둔다(로그 글꼴·찾기 강조처럼 원래 이기던 `!important` 규칙은 그대로 이긴다).
// 2. 같은 그림(되풀이된 장면 컷, 두 주소의 같은 그림)은 HTML에 한 번만 넣고, 나머지 자리는 불러올 때 채운다.

const START_TAG = /<[a-zA-Z][^<>]*>/g;
const STYLE_ATTR = /\sstyle="([^"]*)"/;
const CLASS_ATTR = /(\sclass=")([^"]*)(")/;

function normalizeStyle(style) {
  return String(style ?? '').trim().replace(/;\s*$/, '');
}

/** 클래스로 옮겨도 뜻이 같은 스타일인가. 그림 주소·!important·HTML 엔티티(';'가 든다)가 있으면 그대로 둔다. */
function groupable(style) {
  return Boolean(style) && !/url\(|!important|&/i.test(style);
}

/** 따옴표 짝이 맞는 온전한 시작 태그인가(속성값 속 '>'에서 잘린 조각은 건드리지 않는다). */
function wholeTag(tag) {
  return (tag.split('"').length - 1) % 2 === 0 && !tag.includes('\'');
}

/**
 * 되풀이되는 인라인 스타일을 클래스로 바꾼다.
 * 결과: { html, css }. css는 `:where(.hs0){... !important}` 규칙 묶음.
 */
export function groupInlineStyles(html) {
  const source = String(html ?? '');
  const counts = new Map();
  for (const [tag] of source.matchAll(START_TAG)) {
    if (!wholeTag(tag)) continue;
    const style = normalizeStyle(tag.match(STYLE_ATTR)?.[1]);
    if (groupable(style)) counts.set(style, (counts.get(style) ?? 0) + 1);
  }
  const names = new Map();
  const rules = [];
  for (const [style, count] of counts) {
    if (count < 2) continue;
    const name = `hs${names.size.toString(36)}`;
    names.set(style, name);
    const declarations = style.split(';').map((part) => part.trim()).filter((part) => part.includes(':'));
    rules.push(`:where(.${name}){${declarations.map((part) => `${part} !important`).join(';')}}`);
  }
  if (!names.size) return { html: source, css: '' };
  const out = source.replace(START_TAG, (tag) => {
    if (!wholeTag(tag)) return tag;
    const match = tag.match(STYLE_ATTR);
    const name = match ? names.get(normalizeStyle(match[1])) : null;
    if (!name) return tag;
    if (CLASS_ATTR.test(tag)) {
      return tag
        .replace(match[0], '')
        .replace(CLASS_ATTR, (_whole, open, value, close) => `${open}${value ? `${value} ` : ''}${name}${close}`);
    }
    return tag.replace(match[0], ` class="${name}"`);
  });
  return { html: out, css: rules.join('\n') };
}

const BLANK_SRC = 'data:,';

function countOf(
  html,
  text,
) {
  return html.split(text).length - 1;
}

/**
 * 그림 자리표를 data URL로 채운다. 한 번만 쓰이는 그림은 그 자리에 바로 넣고,
 * 같은 그림이 여러 자리에 쓰이면 `src="data:,"`·`data-hx-img="키"`로 두고 shared에 한 번만 담는다.
 * 결과: { html, shared: { 키: dataUrl } }
 */
export function placeImages(
  html,
  images = {},
) {
  let out = String(html ?? '');
  const uses = new Map();
  for (const [placeholder, dataUrl] of Object.entries(images)) {
    if (!dataUrl) continue;
    uses.set(dataUrl, (uses.get(dataUrl) ?? 0) + countOf(out, placeholder));
  }
  const keys = new Map();
  const shared = {};
  for (const [placeholder, dataUrl] of Object.entries(images)) {
    const value = dataUrl ?? '';
    if (value.startsWith('data:') && (uses.get(value) ?? 0) > 1) {
      if (!keys.has(value)) {
        const key = `i${keys.size.toString(36)}`;
        keys.set(value, key);
        shared[key] = value;
      }
      out = out.split(`src="${placeholder}"`).join(`src="${BLANK_SRC}" data-hx-img="${keys.get(value)}"`);
    }
    out = out.split(placeholder).join(value);
  }
  return { html: out, shared };
}

/** shared 그림을 제자리에 채우는 스크립트. 본문 뒤, 다른 페이지 스크립트보다 먼저 둔다. */
export function sharedImagesScript() {
  return `(function () {
  var data = document.getElementById('hx-img-data');
  if (!data) return;
  var map = JSON.parse(data.textContent);
  var list = document.querySelectorAll('img[data-hx-img]');
  for (var i = 0; i < list.length; i++) {
    var value = map[list[i].getAttribute('data-hx-img')];
    if (value) list[i].setAttribute('src', value);
  }
})();`;
}
