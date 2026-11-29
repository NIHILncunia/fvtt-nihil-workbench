import assert from 'node:assert/strict';
import test from 'node:test';
import { isPublicSceneToken, messageSceneContext, planSceneShots } from '../scripts/chat-log/scene-shots.mjs';
import { buildChatLogDocument } from '../scripts/chat-log/document.mjs';

const at = (
  extra,
  speaker = {},
) => ({
  speaker,
  flags: { 'nihil-compendium-module': { scene: { id: 'S1', x: 0, y: 0, scale: 1, w: 1000, h: 1000, ...extra } } },
});

test('scene context reads recorded token layouts and the speaking token', () => {
  const context = messageSceneContext(at(
    { token: { x: 150, y: 250 }, tokens: [['a', 100, 200], ['b', 'x', 1], ['c', 300, 400]] },
    { token: 'a' },
  ));
  assert.deepEqual(context.tokens, [{ id: 'a', x: 100, y: 200 }, { id: 'c', x: 300, y: 400 }]);
  assert.deepEqual(context.speakerToken, { id: 'a', cx: 150, cy: 250 });
  assert.equal('tokens' in messageSceneContext(at({})), false);
});

test('a shot keeps its first recorded layout, and old messages fall back to speakers', () => {
  const recorded = planSceneShots([
    at({ tokens: [['a', 0, 0]] }),
    at({ tokens: [['a', 50, 0]] }),
  ]);
  assert.deepEqual(recorded[0].tokens, [{ id: 'a', x: 0, y: 0 }]);
  const old = planSceneShots([
    at({ token: { x: 10, y: 10 } }, { token: 'a' }),
    at({ token: { x: 20, y: 20 } }, { token: 'a' }),
    at({ token: { x: 30, y: 30 } }, { token: 'b' }),
  ]);
  assert.equal(old[0].tokens, null);
  assert.deepEqual(old[0].speakers, [{ id: 'a', cx: 10, cy: 10 }, { id: 'b', cx: 30, cy: 30 }]);
});

test('hidden, transparent and invisible tokens are not recorded', () => {
  assert.equal(isPublicSceneToken({ hidden: false, alpha: 1 }), true);
  assert.equal(isPublicSceneToken({ hidden: true }), false);
  assert.equal(isPublicSceneToken({ alpha: 0 }), false);
  assert.equal(isPublicSceneToken({ actor: { statuses: new Set(['invisible']) } }), false);
  assert.equal(isPublicSceneToken(null), false);
});

test('a replay-only log still gets the side panel with a replay box and its page script parses', () => {
  const html = buildChatLogDocument({
    title: '시험',
    body: '<div class="message desc log-combat-start" id="c-1-start">⚔️</div><section class="log-combat" id="c-1"><div class="log-combat-head">⚔️ 전투 종료<span>1라운드</span></div><div class="log-combat-body"><div class="log-replay"></div></div></section>',
    hasReplay: true,
  });
  assert.match(html, /<aside id="scene-panel"[^>]*><div class="scene-panel-frame"><img alt=""><\/div><div class="scene-panel-replay"><\/div>/);
  assert.match(html, /body\.scene-panel-on \.log-body \.log-replay \{ display: none; \}/);
  const pageScript = html.split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(pageScript));
  assert.match(pageScript, /왼쪽 패널에서 재생됩니다/);
});
