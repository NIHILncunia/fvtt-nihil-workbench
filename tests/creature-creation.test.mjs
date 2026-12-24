import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import Handlebars from 'handlebars';
import {
  createWorkbenchCreature,
  creatureApi,
  creatureCreationContext,
  readCreatureControls,
} from '../scripts/workbench/creature-creation.mjs';

const GROUPS = [
  { family: 'NPC 직업', classes: [{ uuid: 'fighter', name: '파이터' }, { uuid: 'wizard', name: '위저드' }] },
  { family: '이형체', classes: [{ uuid: 'warper', name: '리얼리티 워퍼' }] },
];

function fakeApi(create = async (options) => options) {
  return {
    classes: async () => GROUPS,
    stages: () => [{ value: 0.125, label: '1/8' }, { value: 1, label: '1' }, { value: 5, label: '5' }],
    tiers: () => [{ value: 'normal', label: '일반' }, { value: 'boss', label: '보스' }],
    subclasses: async ({ classUuid, cr }) => (classUuid === 'warper' && cr < 1 ? null : {
      label: classUuid === 'warper' ? '형태' : '팩션',
      choices: [{ value: `${classUuid}-a`, label: '가' }, { value: `${classUuid}-b`, label: '나' }],
    }),
    create,
  };
}

const picked = (options) => options.filter((entry) => entry.selected).map((entry) => entry.value);

test(
  '크리처 만들기는 ncoc-rule-data가 켜져 있고 API가 있을 때만 쓸 수 있다',
  () => {
    const previous = globalThis.game;
    try {
      for (const [module, available] of [
        [undefined, false],
        [{ active: false, api: { creatures: fakeApi() } }, false],
        [{ active: true, api: {} }, false],
        [{ active: true, api: { creatures: fakeApi() } }, true],
      ]) {
        globalThis.game = { modules: new Map([['ncoc-rule-data', module]]) };
        assert.equal(
          Boolean(creatureApi()),
          available,
        );
      }
      globalThis.game = undefined;
      assert.equal(
        creatureApi(),
        null,
      );
    } finally {
      globalThis.game = previous;
    }
  },
);

test(
  '대분류와 클래스는 API 목록을 따르고 대분류를 바꾸면 첫 클래스를 고른다',
  async () => {
    const first = await creatureCreationContext(
      undefined,
      fakeApi(),
    );
    assert.deepEqual(
      [picked(first.families), picked(first.classes), picked(first.stages), picked(first.tiers), first.manual],
      [['NPC 직업'], ['fighter'], ['1'], ['normal'], false],
    );
    const changed = await creatureCreationContext(
      { ...first.draft, family: '이형체', classUuid: 'wizard', cr: '0.125', tier: 'boss' },
      fakeApi(),
    );
    assert.deepEqual(
      [picked(changed.classes), picked(changed.stages), picked(changed.tiers)],
      [['warper'], ['0.125'], ['boss']],
    );
    assert.deepEqual(
      [first.subclass.label, picked(first.subclass.choices), changed.subclass, changed.draft.subclassUuid],
      ['팩션', ['fighter-a'], null, ''],
    );
    const kept = await creatureCreationContext(
      { ...first.draft, subclassUuid: 'fighter-b' },
      fakeApi(),
    );
    assert.deepEqual(
      picked(kept.subclass.choices),
      ['fighter-b'],
    );
    assert.equal(
      readCreatureControls(
        { elements: { creatureClass: { value: 'wizard' }, creatureSubclass: { value: 'fighter-b' } } },
        kept.draft,
      ).subclassUuid,
      '',
    );
  },
);

test(
  '화면에 있는 칸만 읽고 고른 값을 API에 숫자 CR로 넘긴다',
  async () => {
    const draft = readCreatureControls(
      { elements: { creatureClass: { value: 'wizard' }, creatureCr: { value: '0.125' }, creatureSubclass: { value: 'wizard-b' }, creatureManual: { type: 'checkbox', checked: true } } },
      { tier: 'boss' },
    );
    assert.deepEqual(
      draft,
      { family: '', classUuid: 'wizard', subclassUuid: 'wizard-b', cr: '0.125', tier: 'boss', manual: true },
    );
    const source = { name: '시험' };
    assert.deepEqual(
      await createWorkbenchCreature(
        source,
        draft,
        fakeApi(),
      ),
      { source, classUuid: 'wizard', cr: 0.125, tier: 'boss', subclassUuid: 'wizard-b', manual: true },
    );
    await assert.rejects(
      createWorkbenchCreature(
        source,
        { classUuid: '' },
        fakeApi(),
      ),
      /클래스를 고르십시오/,
    );
    await assert.rejects(
      createWorkbenchCreature(
        source,
        draft,
        null,
      ),
      /NCOC Rule Data/,
    );
  },
);

test(
  '크리처 칸은 만들기 방식이 크리처일 때만 나오고 기능이 없으면 단추도 없다',
  async () => {
    const template = Handlebars.compile(await readFile(
      new URL(
        '../templates/workbench/actor-workbench.hbs',
        import.meta.url,
      ),
      'utf8',
    ));
    const creature = await creatureCreationContext(
      undefined,
      fakeApi(),
    );
    const context = (
      canCreateCreature,
      isCreature,
    ) => ({
      canManage: true,
      canCreateCreature,
      showCreatureCreate: canCreateCreature,
      browser: { isAll: true, activeTypeLabel: '전체', path: {}, rows: [], folders: [], typeTabs: [] },
      creation: { isNpc: true, isDirect: !isCreature, isCreature, creature: isCreature ? creature : null },
    });
    const shown = template(context(
      true,
      true,
    ));
    for (const name of ['creatureFamily', 'creatureClass', 'creatureCr', 'creatureTier', 'creatureSubclass', 'creatureManual', 'actorName']) {
      assert.ok(
        shown.includes(`name="${name}"`),
        name,
      );
    }
    assert.match(
      shown,
      /새 크리처/,
    );
    const hidden = template(context(
      false,
      false,
    ));
    assert.doesNotMatch(
      hidden,
      /크리처|creature/i,
    );
    assert.match(
      hidden,
      /직접 작성/,
    );
  },
);
