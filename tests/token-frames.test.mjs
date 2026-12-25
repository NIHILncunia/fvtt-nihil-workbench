import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bindTokenFrameSelect,
  isRulebookActorPack,
  isRulebookMonster,
  selectedTokenFrame,
  tokenFrameImages,
} from '../scripts/workbench/token-frames.mjs';

const fromPack = (pack, changes = {}) => ({
  type: 'npc',
  _stats: { compendiumSource: `Compendium.${pack}.Actor.abc` },
  ...changes,
});

test(
  '룰북 컴펜디움만 기본 몬스터 출처로 본다',
  () => {
    for (const pack of ['phb-2024-actors', 'mm-2025-actors', 'thirdparty-actors']) {
      assert.equal(isRulebookActorPack(`ncoc-rule-data.${pack}`), true);
    }
    for (const pack of [
      'ncoc-rule-data.luxterra-actors',
      'ncoc-rule-data.base-actors',
      'ncoc-rule-data.phb-2024-items',
      'world.monsters',
      '',
      null,
    ]) assert.equal(isRulebookActorPack(pack), false);
  },
);

test(
  '가져온 액터, 복제한 액터, 컴펜디움 원본을 구분하고 PC와 직접 만든 액터는 뺀다',
  () => {
    const original = fromPack('ncoc-rule-data.phb-2024-actors');
    const actors = new Map([['wolf', original]]);
    const copy = { type: 'npc', _stats: { compendiumSource: null, duplicateSource: 'Actor.wolf' } };
    const loop = { type: 'npc', _stats: { duplicateSource: 'Actor.loop' } };
    actors.set('loop', loop);
    assert.equal(isRulebookMonster(original, actors), true);
    assert.equal(isRulebookMonster(copy, actors), true);
    assert.equal(isRulebookMonster({ type: 'npc', pack: 'ncoc-rule-data.phb-2024-actors' }, actors), true);
    assert.equal(isRulebookMonster(fromPack('ncoc-rule-data.luxterra-actors'), actors), false);
    assert.equal(isRulebookMonster(fromPack('ncoc-rule-data.phb-2024-actors', { type: 'character' }), actors), false);
    assert.equal(isRulebookMonster({ type: 'npc' }, actors), false);
    assert.equal(isRulebookMonster(loop, actors), false);
  },
);

test(
  '저장된 주소를 먼저 쓰고 없으면 파일 이름으로 네 프레임을 찾는다',
  () => {
    const named = tokenFrameImages({}, 'images/늑대 토큰 (적).webp?123');
    assert.deepEqual(named.map((frame) => frame.src), [
      'images/늑대 토큰 (적).webp',
      'images/늑대 토큰 (우호).webp',
      'images/늑대 토큰 (중립).webp',
      'images/늑대 토큰 (비밀).webp',
    ]);
    assert.equal(tokenFrameImages({}, 'images/토큰.webp')[0].src, 'images/토큰 (적).webp');
    assert.deepEqual(tokenFrameImages({}, ''), []);
    assert.equal(selectedTokenFrame(named, encodeURI('images/늑대 토큰 (비밀).webp')), 'secret');
    assert.equal(selectedTokenFrame(named, 'images/토큰.webp'), '');
    const saved = { flags: { 'ncoc-rule-data': { tokenFrames: { enemy: 'https://a/1.webp', secret: 'https://a/2.webp' } } } };
    assert.deepEqual(tokenFrameImages(saved, 'x.webp').map((frame) => [frame.key, frame.src]), [
      ['enemy', 'https://a/1.webp'],
      ['secret', 'https://a/2.webp'],
    ]);
  },
);

test(
  '없는 이미지는 막고, 고르면 토큰 이미지 경로 칸을 바꾼다',
  async () => {
    const placeholder = { value: '', textContent: '' };
    const options = [placeholder, ...['enemy', 'friendly', 'neutral', 'secret'].map((value) => ({ value, disabled: false }))];
    const select = Object.assign(new EventTarget(), { options, value: '', disabled: true, querySelector: () => placeholder });
    const control = Object.assign(new EventTarget(), { value: 'a (적).webp' });
    let inputs = 0;
    control.addEventListener('input', () => { inputs += 1; });
    await bindTokenFrameSelect({ select, control, actor: {}, exists: async (src) => !src.includes('중립') });
    assert.equal(select.disabled, false);
    assert.equal(select.value, 'enemy');
    assert.deepEqual(options.slice(1).map((option) => option.disabled), [false, false, true, false]);
    select.value = 'secret';
    select.dispatchEvent(new Event('change'));
    assert.equal(control.value, 'a (비밀).webp');
    assert.equal(inputs, 1);

    const empty = Object.assign(new EventTarget(), { options, value: '', disabled: false, querySelector: () => placeholder });
    await bindTokenFrameSelect({ select: empty, control, actor: {}, exists: async () => false });
    assert.equal(empty.disabled, true);
    assert.equal(placeholder.textContent, '프레임 이미지 없음');
  },
);
