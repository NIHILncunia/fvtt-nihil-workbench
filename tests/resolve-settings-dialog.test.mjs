import assert from 'node:assert/strict';
import test from 'node:test';
import { unwrapDialogResult } from '../scripts/resolve/sheet.mjs';
import { storedResolve } from '../scripts/resolve/store.mjs';
import { completeResolveAbilityUpdate, fixResolveAbilityPlaceholders } from '../scripts/resolve/abilities.mjs';

test('dialog results: cancel and empty apply come back as null, not the button name', () => {
  assert.equal(unwrapDialogResult('cancel'), null);
  assert.equal(unwrapDialogResult('apply'), null);
  assert.equal(unwrapDialogResult(null), null);
  assert.equal(unwrapDialogResult({ value: null }), null);
  assert.deepEqual(unwrapDialogResult({ value: { kind: '사람' } }), { kind: '사람' });
  assert.equal(unwrapDialogResult({ value: 2 }), 2);
});

test('settings saved as the word cancel by older versions are ignored', () => {
  const actor = (settings) => ({ getFlag: () => ({ current: { 투지: 2 }, settings }) });
  assert.equal('settings' in storedResolve(actor('cancel')), false);
  assert.equal(storedResolve(actor('cancel')).current.투지, 2);
  assert.deepEqual(storedResolve(actor({ 투지: 3 })).settings, { 투지: 3 });
});

test('edit mode shows the real grit/will value instead of the placeholder 10', () => {
  const inputs = {
    grit: { value: '', placeholder: '10' },
    will: { value: '2', placeholder: '10' },
  };
  const html = {
    querySelector: (selector) => inputs[selector.match(/abilities\.(\w+)\.value/)[1]] ?? null,
  };
  const actor = { type: 'npc', system: { abilities: { grit: { value: 0 }, will: { value: 2 } } } };
  assert.equal(fixResolveAbilityPlaceholders({ actor }, html), 1);
  assert.equal(inputs.grit.placeholder, '0');
  assert.equal(inputs.grit.value, '0');
  assert.equal(inputs.will.placeholder, '10');
  assert.equal(fixResolveAbilityPlaceholders({ actor: { type: 'character' } }, html), 0);
});

test('a blank grit/will value from the edit form keeps the stored value instead of becoming 10', () => {
  const unsaved = { type: 'npc', _source: { system: { abilities: { grit: { value: 0 } } } } };
  const flat = { 'system.abilities.grit.value': null };
  completeResolveAbilityUpdate(unsaved, flat);
  assert.equal(flat['system.abilities.grit.value'], 0);
  const saved = { type: 'npc', _source: { system: { abilities: { will: { value: 2 } } } } };
  const nested = { system: { abilities: { will: { value: '' } } } };
  completeResolveAbilityUpdate(saved, nested);
  assert.equal(nested.system.abilities.will.value, 2);
});
