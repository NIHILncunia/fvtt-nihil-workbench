import assert from 'node:assert/strict';
import test from 'node:test';
import { changeResolve } from '../scripts/resolve/rules.mjs';
import { parseResolveFeats } from '../scripts/resolve/parser.mjs';
import { DEFAULT_TELLS, parseTellText, tellFor } from '../scripts/resolve/tells.mjs';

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

test('the (징후) feat lines win over the default table, missing lines fall back', () => {
  const parsed = parseResolveFeats([{
    type: 'feat',
    name: '(징후) 잿빛 맹세의 기색',
    system: { description: { value: '<ul><li>투지 동요: 방패를 두드리던 소리가 멎는다.</li><li>의지 흔들림: 엘리네의 이름을 부르짖는다.</li><li>다잡음: 맹세문을 다시 외운다.</li></ul>' } },
  }]);
  const p = profile({ reactions: parsed.reactions });
  assert.deepEqual(tellFor(p, '투지', '동요'), { text: '방패를 두드리던 소리가 멎는다.', source: '(징후) 잿빛 맹세의 기색' });
  assert.equal(tellFor(p, '의지', '흔들림').text, '엘리네의 이름을 부르짖는다.');
  assert.equal(tellFor(p, '투지', '다잡음').text, '맹세문을 다시 외운다.');
  assert.deepEqual(tellFor(p, '의지', '동요'), { text: DEFAULT_TELLS.사람.의지.동요, source: '기본 묘사(사람)' });
  assert.equal(tellFor(profile({ kind: '짐승' }), '투지', '흔들림').text, DEFAULT_TELLS.짐승.투지.흔들림);
});

test('tell lines accept bullets, quotes and full-width colons', () => {
  assert.deepEqual(parseTellText('> - **투지 흔들림：** 뒤를 본다.\n다시 다잡음: 고쳐 쥔다.'), { 투지: { 흔들림: '뒤를 본다.' }, 의지: {}, 다잡음: '고쳐 쥔다.' });
});
