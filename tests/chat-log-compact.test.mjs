import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { groupInlineStyles, placeImages, sharedImagesScript } from '../scripts/chat-log/compact.mjs';
import { buildChatLogDocument } from '../scripts/chat-log/document.mjs';

test('repeated inline styles become one class and single styles stay inline', () => {
  const { html, css } = groupInlineStyles([
    '<div class="message" style="padding: 0px; color: #333;">a</div>',
    '<div style="padding: 0px; color: #333">b</div>',
    '<span style="color: red;">c</span>',
  ].join(''));
  assert.equal(css, ':where(.hs0){padding: 0px !important;color: #333 !important}');
  assert.match(html, /<div class="message hs0">a<\/div>/);
  assert.match(html, /<div class="hs0">b<\/div>/);
  assert.match(html, /<span style="color: red;">c<\/span>/);
});

test('styles with urls, !important, entities or cut tags are left alone', () => {
  const repeated = (tag) => `${tag}${tag}`;
  const source = [
    repeated('<i style="background:url(x.png)"></i>'),
    repeated('<i style="color:red !important"></i>'),
    repeated('<i style="font-family:&quot;A&quot;"></i>'),
    repeated('<i style="color:blue" data-x="a>b"></i>'),
  ].join('');
  const { html, css } = groupInlineStyles(source);
  assert.equal(css, '');
  assert.equal(html, source);
});

test('identical pictures are stored once and filled on load', () => {
  const same = 'data:image/avif;base64,SAME';
  const { html, shared } = placeImages(
    '<img src="__A__"><img src="__A__"><img src="__B__"><img src="__C__">',
    { __A__: same, __B__: same, __C__: 'data:image/avif;base64,ONLY' },
  );
  assert.deepEqual(shared, { i0: same });
  assert.equal(html.split(same).length - 1, 0);
  assert.equal(html.match(/data-hx-img="i0"/g).length, 3);
  assert.match(html, /<img src="data:image\/avif;base64,ONLY">/);
  assert.doesNotThrow(() => new Function(sharedImagesScript()));
});

test('pictures that could not be embedded keep their address', () => {
  const { html, shared } = placeImages(
    '<img src="__A__"><img src="__A__">',
    { __A__: 'https://example.test/a.png' },
  );
  assert.deepEqual(shared, {});
  assert.equal(html, '<img src="https://example.test/a.png"><img src="https://example.test/a.png">');
});

test('the document carries shared pictures once with the loader before page scripts', () => {
  const same = 'data:image/avif;base64,SHOT';
  const html = buildChatLogDocument({
    title: '시험',
    body: [
      '<div class="log-scene"><img class="log-scene-img" src="__HXSCENE_1__"></div>',
      '<div class="log-scene"><img class="log-scene-img" src="__HXSCENE_2__"></div>',
      '<div style="padding: 1px;">a</div><div style="padding: 1px;">b</div>',
    ].join(''),
    images: { __HXSCENE_1__: same, __HXSCENE_2__: same },
    hasScenes: true,
  });
  assert.equal(html.split(same).length - 1, 1);
  assert.match(html, /<script type="application\/json" id="hx-img-data">\{"i0":"data:image\/avif;base64,SHOT"\}<\/script>/);
  assert.ok(html.indexOf('id="hx-img-data"') < html.indexOf('id="scene-panel"'));
  assert.match(html, /:where\(\.hs0\)\{padding: 1px !important\}/);
  assert.doesNotMatch(html, /style="padding: 1px;"/);
});

test('the bundled AVIF encoder is the unmodified jSquash 2.1.1 build', async () => {
  const expected = {
    'avif_enc.js': 'c6805e62cae5c1b9870fcc0448437da9e4edfc58c3da264af52361281082c63c',
    'avif_enc.wasm': 'd9f2a95164362af48558d176e619becfd49dd97b50b86c679b47100860522b3d',
  };
  for (const [name, hash] of Object.entries(expected)) {
    const bytes = await readFile(new URL(`../scripts/vendor/jsquash-avif/${name}`, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, name);
  }
  const worker = await readFile(new URL('../scripts/chat-log/avif-worker.mjs', import.meta.url), 'utf8');
  assert.match(worker, /from '\.\.\/vendor\/jsquash-avif\/avif_enc\.js'/);
});
