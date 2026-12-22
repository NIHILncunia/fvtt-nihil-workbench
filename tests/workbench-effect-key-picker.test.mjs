import test from 'node:test';
import assert from 'node:assert/strict';
import { registeredStatusChoices } from '../scripts/workbench/status-options.mjs';
import { effectKeyChoices } from '../scripts/workbench/effect-key-picker.mjs';

test('status choices merge identical IDs and distinguish different IDs with the same display name', () => {
  const options = registeredStatusChoices([
    { id: 'charmed', name: '매혹' },
    { id: 'charmed', name: 'MonksLittleDetails.StatusCharmed' },
    { id: 'concentrating', name: '집중 중' },
    { id: 'concentration', name: 'Concentrating' },
  ]);
  assert.deepEqual(options.map(({ id, label }) => [id, label]), [
    ['charmed', '매혹'],
    ['concentrating', '집중 중 (concentrating)'],
    ['concentration', '집중 중 (concentration)'],
  ]);
});

test('effect key choices use registered keys, deduplicate extensions and retain existing custom values', () => {
  const entries = effectKeyChoices({
    current: 'flags.custom.existing',
    specs: {
      'system.attributes.ac.bonus': { forcedMode: -1 },
      'flags.midi-qol.advantage.attack.all': { forcedMode: 0 },
      'system': {},
    },
    extra: ['flags.midi-qol.advantage.attack.all', 'flags.midi-qol.'],
    metadata: { SystemAttributes: ['system.attributes.ac.bonus', 'unregistered.key'] },
  });
  assert.equal(entries.length, 3);
  assert.equal(entries.find(entry => entry.key === 'system.attributes.ac.bonus').name, '방어도(AC) 보너스');
  assert.equal(entries.find(entry => entry.key === 'flags.midi-qol.advantage.attack.all').forcedType, 'custom');
  assert.equal(entries.find(entry => entry.key === 'flags.custom.existing').category, '기존 설정');
});
