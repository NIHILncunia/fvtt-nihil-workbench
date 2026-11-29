import assert from 'node:assert/strict';
import test from 'node:test';
import { changeResolve } from '../scripts/resolve/rules.mjs';
import { narrationKeys } from '../scripts/resolve/cards.mjs';
import { findNarration } from '../scripts/narration/narration.mjs';
import { DEFAULT_TELLS, tellFor, tellNarrationKeys } from '../scripts/resolve/tells.mjs';

const profile = (extra = {}) => ({ max: { 투지: 5, 의지: 3 }, grade: '일반', named: false, kind: '사람', reactions: {}, ...extra });
const combat = { id: 'c1', round: 1, turn: 0 };
const tells = (events) => events.filter((event) => event.kind === '징후');

test('a tell card appears only when the stage changes', () => {
  const first = changeResolve({ current: { 투지: 5 } }, profile(), { axis: '투지', direction: '차감', number: 4, amount: 1 }, combat);
  assert.deepEqual(tells(first.events), [{ kind: '징후', axis: '투지', stage: '동요' }]);
  const same = changeResolve(first.state, profile(), { axis: '투지', direction: '차감', number: 5, amount: 1 }, combat);
  assert.deepEqual(tells(same.events), []);
});

test('will entering shaken shows a tell, breaking shows none', () => {
  const shaken = changeResolve({ current: { 의지: 3 } }, profile(), { axis: '의지', direction: '차감', number: 4, amount: 2 }, combat);
  assert.deepEqual(tells(shaken.events), [{ kind: '의지', axis: '의지', stage: '흔들림' }].map((row) => ({ ...row, kind: '징후' })));
  const broken = changeResolve(shaken.state, profile(), { axis: '의지', direction: '차감', number: 5, amount: 1 }, { ...combat, round: 2 });
  assert.deepEqual(tells(broken.events), []);
});

test('grit entering shaken with a brace card shows the brace instead of a tell', () => {
  const result = changeResolve({ current: { 투지: 2 } }, profile(), { axis: '투지', direction: '차감', number: 4, amount: 1 }, combat);
  assert.deepEqual(result.events, [{ kind: '버팀' }]);
});

test('recovering a stage shows the steadying tell', () => {
  const result = changeResolve({ current: { 의지: 1 } }, profile(), { axis: '의지', direction: '향상', number: 4, amount: 1 }, combat);
  assert.deepEqual(tells(result.events), [{ kind: '징후', axis: '의지', stage: '다잡음', to: '동요' }]);
});

test('each card looks for the matching (묘사) feat by situation name', () => {
  const items = [
    { type: 'feat', name: '(묘사) 투지 흔들림', id: 'a' },
    { type: 'feat', name: '(묘사)  다잡음', id: 'b' },
    { type: 'feat', name: '(묘사) 폭주', id: 'c' },
    { type: 'feat', name: '(묘사) 의지 꺾임', id: 'd' },
    { type: 'feat', name: '투지 흔들림', id: 'x' },
  ];
  assert.equal(findNarration(items, narrationKeys({ kind: '징후', axis: '투지', stage: '흔들림' }))?.id, 'a');
  assert.equal(findNarration(items, narrationKeys({ kind: '징후', axis: '의지', stage: '다잡음' }))?.id, 'b');
  assert.equal(findNarration(items, narrationKeys({ kind: '폭주' }))?.id, 'c');
  assert.equal(findNarration(items, narrationKeys({ kind: '버팀' }))?.id, 'a');
  assert.equal(findNarration(items, narrationKeys({ kind: '꺾임', axis: '의지' }))?.id, 'd');
  assert.equal(findNarration(items, narrationKeys({ kind: '징후', axis: '의지', stage: '동요' })), null);
  assert.deepEqual(tellNarrationKeys('투지', '다잡음'), ['투지 다잡음', '다잡음']);
});

test('without a (묘사) feat the GM sees the default tell for the kind', () => {
  assert.deepEqual(tellFor(profile(), '의지', '동요'), { text: DEFAULT_TELLS.사람.의지.동요, source: '기본 묘사(사람)' });
  assert.equal(tellFor(profile({ kind: '짐승' }), '투지', '흔들림').text, DEFAULT_TELLS.짐승.투지.흔들림);
});
