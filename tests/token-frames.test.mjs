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

const root = { name: 'NCOC Rule Data' };
const folder = (name, parent = root) => ({ name, folder: parent });
const base = folder('Base');
const packs = new Map(Object.entries({
  'ncoc-rule-data.phb-2024-actors': { documentName: 'Actor', folder: folder('PHB', folder('Core')) },
  'ncoc-rule-data.eberron-actors': { documentName: 'Actor', folder: folder('Eberron', folder('Extend')) },
  'ncoc-rule-data.새 룰북': { documentName: 'Actor', folder: folder('Thirdparty') },
  'ncoc-rule-data.luxterra-actors': { documentName: 'Actor', folder: folder('Luxterra', base) },
  'ncoc-rule-data.base-actors': { documentName: 'Actor', folder: folder('기본', base) },
  'ncoc-rule-data.phb-2024-items': { documentName: 'Item', folder: folder('PHB', folder('Core')) },
  'world.monsters': { documentName: 'Actor', folder: folder('Core') },
}));

test(
  'Base 아래를 뺀 룰북 폴더의 크리처 컴펜디움만 대상이다',
  () => {
    const matched = [...packs.keys()].filter((id) => isRulebookActorPack(id, packs));
    assert.deepEqual(matched, ['ncoc-rule-data.phb-2024-actors', 'ncoc-rule-data.eberron-actors', 'ncoc-rule-data.새 룰북']);
    assert.equal(isRulebookActorPack('ncoc-rule-data.없음', packs), false);
  },
);

test(
  '가져온 액터, 복제한 액터, 컴펜디움 원본을 구분하고 PC와 직접 만든 액터는 뺀다',
  () => {
    const original = fromPack('ncoc-rule-data.phb-2024-actors');
    const loop = { type: 'npc', _stats: { duplicateSource: 'Actor.loop' } };
    const context = { packs, actors: new Map([['wolf', original], ['loop', loop]]) };
    assert.equal(isRulebookMonster(original, context), true);
    assert.equal(isRulebookMonster({ type: 'npc', _stats: { compendiumSource: null, duplicateSource: 'Actor.wolf' } }, context), true);
    assert.equal(isRulebookMonster({ type: 'npc', id: 'abc', pack: 'ncoc-rule-data.phb-2024-actors' }, context), true);
    assert.equal(isRulebookMonster(fromPack('ncoc-rule-data.luxterra-actors'), context), false);
    assert.equal(isRulebookMonster(fromPack('ncoc-rule-data.phb-2024-actors', { type: 'character' }), context), false);
    assert.equal(isRulebookMonster({ type: 'npc' }, context), false);
    assert.equal(isRulebookMonster(loop, context), false);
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
    const origin = { flags: { 'ncoc-rule-data': { tokenFrames: { enemy: 'https://b/새것.webp' } } } };
    assert.deepEqual(tokenFrameImages(saved, 'x.webp', origin).map((frame) => frame.src), ['https://b/새것.webp']);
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
