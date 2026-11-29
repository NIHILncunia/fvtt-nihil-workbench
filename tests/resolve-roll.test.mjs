import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RESOLVE_ROLL_BANDS,
  changeResolve,
  resolveRollAmount,
  skipsResolveRoll,
} from '../scripts/resolve/rules.mjs';
import { rollResolveSave } from '../scripts/resolve/abilities.mjs';

test('deduction rolls: low totals lose an extra slot, high totals hold', () => {
  assert.deepEqual(RESOLVE_ROLL_BANDS.차감, { worseAtMost: 3, keepAtLeast: 15 });
  assert.equal(resolveRollAmount('차감', 1, 1), 2);
  assert.equal(resolveRollAmount('차감', 3, 1), 2);
  assert.equal(resolveRollAmount('차감', 4, 1), 1);
  assert.equal(resolveRollAmount('차감', 14, 1), 1);
  assert.equal(resolveRollAmount('차감', 15, 1), 0);
  assert.equal(resolveRollAmount('차감', 24, 2), 0);
  assert.equal(resolveRollAmount('차감', 2, 2), 3);
});

test('gain rolls: low totals fail to recover, high totals gain an extra slot', () => {
  assert.equal(resolveRollAmount('향상', 6, 1), 0);
  assert.equal(resolveRollAmount('향상', 7, 1), 1);
  assert.equal(resolveRollAmount('향상', 17, 1), 1);
  assert.equal(resolveRollAmount('향상', 18, 1), 2);
});

test('PC checks (number 12) and their fumbles are not rolled again', () => {
  assert.equal(skipsResolveRoll({ group: '투지 차감', number: 12, choice: true }), true);
  assert.equal(skipsResolveRoll({ group: '의지 향상', number: 12, choice: false }), true);
  assert.equal(skipsResolveRoll({ group: '투지 차감', number: 4, choice: false }), false);
});

test('a rolled amount still respects the round cap', () => {
  const result = changeResolve(
    {},
    { max: { 투지: 5, 의지: 5 }, grade: '일반', named: false },
    { axis: '투지', direction: '차감', number: 10, amount: 3, rolled: true },
    { id: 'c1', round: 1, turn: 0 },
  );
  assert.equal(result.state.current.투지, 3);
  assert.ok(result.warnings.some((text) => text.includes('라운드 상한')));
});

test('the zero-grit transfer keeps the will roll result', () => {
  const result = changeResolve(
    { current: { 투지: 0 } },
    { max: { 투지: 5, 의지: 5 }, grade: '일반', named: false },
    { axis: '투지', direction: '차감', number: 4, amount: 2, rolled: true },
    { id: 'c1', round: 1, turn: 0 },
  );
  assert.equal(result.state.current.의지, 3);
  const unrolled = changeResolve(
    { current: { 투지: 0 } },
    { max: { 투지: 5, 의지: 5 }, grade: '일반', named: false },
    { axis: '투지', direction: '차감', number: 4, amount: 2 },
    { id: 'c1', round: 1, turn: 0 },
  );
  assert.equal(unrolled.state.current.의지, 4);
});

test('the save roll passes the band threshold as the chat target', async () => {
  let asked = null;
  const actor = { rollSavingThrow: async (config) => { asked = config; return [{ total: 12 }]; } };
  assert.deepEqual(await rollResolveSave(actor, '투지', 15), { total: 12, success: false });
  assert.deepEqual(asked, { ability: 'grit', target: 15 });
});
