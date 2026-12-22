import test from 'node:test';
import assert from 'node:assert/strict';
import { DICE_FACES, readDiceSelection, writeDiceSelection } from '../scripts/workbench/dice-formula-input.mjs';
import { damagePartFromFormula } from '../scripts/workbench/item-adapter.mjs';

test('dice selector supports every requested denomination and signed modifiers', () => {
  assert.deepEqual(DICE_FACES, [2, 4, 6, 8, 10, 12, 20, 100]);
  for (const faces of DICE_FACES) {
    const selected = { count: 3, faces, bonus: -2 };
    const formula = writeDiceSelection(selected);
    assert.equal(formula, `3d${faces} - 2`);
    assert.deepEqual(readDiceSelection(formula), selected);
    const part = damagePartFromFormula(formula, 'psychic');
    assert.equal(part.number, 3);
    assert.equal(part.denomination, faces);
    assert.equal(part.bonus, '-2');
  }
});

test('simple dice formulas are recognized without converting custom formula expressions', () => {
  assert.deepEqual(readDiceSelection('d8 + 2'), { count: 1, faces: 8, bonus: 2 });
  assert.equal(writeDiceSelection({ count: 2, faces: 10, bonus: '' }), '2d10');
  for (const formula of ['2d6 + @mod', '1d6 + 1d4', '1d3', '1d6kh1', '5', '']) {
    assert.equal(readDiceSelection(formula), null);
  }
  assert.equal(writeDiceSelection({ count: '', faces: 8, bonus: 3 }), null);
  assert.equal(writeDiceSelection({ count: 2, faces: 3, bonus: 0 }), null);
  assert.equal(writeDiceSelection({ count: 2, faces: 6, bonus: 1.5 }), null);
});
