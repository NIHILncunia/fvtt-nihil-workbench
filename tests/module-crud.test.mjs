import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addFolderRow,
  addPackRow,
  canEditModuleManifest,
  describeModuleChange,
  folderTreeFromRows,
  manifestFromDraft,
  moduleDraftFromSource,
  newModuleDraft,
  removeFolderRow,
  slugifyModuleId,
  validateModuleDraft,
} from '../scripts/workbench/module-manifest.mjs';
import {
  applyModuleChanges,
  applyResultMessage,
  nextModuleConfiguration,
  requestForChange,
} from '../scripts/workbench/module-apply.mjs';

const source = {
  id: 'lux-content',
  title: '룩스테라 콘텐츠',
  description: '설명',
  version: '1.0.0',
  authors: [{ name: 'nihil', url: 'https://example.com' }],
  compatibility: { minimum: '13', verified: '13' },
  relationships: {
    systems: [{ id: 'dnd5e', type: 'system', compatibility: { minimum: '5.2.4' } }],
    requires: [{ id: 'babele', type: 'module' }],
  },
  packs: [
    { name: 'monsters', label: '몬스터', path: 'packs/monsters', type: 'Actor', system: 'dnd5e', ownership: { PLAYER: 'NONE' } },
    { name: 'gear', label: '장비', path: 'packs/gear', type: 'Item', system: 'dnd5e' },
  ],
  packFolders: [
    {
      name: '룩스테라',
      sorting: 'a',
      color: '#335577',
      packs: ['monsters'],
      folders: [{ name: '장비', sorting: 'a', packs: ['gear'], folders: [] }],
    },
  ],
  flags: { 'nihil-compendium-module': { managed: true } },
  esmodules: [],
};

test(
  'Only modules created by the workbench or Foundry module maker are editable, never the workbench itself',
  () => {
    assert.equal(canEditModuleManifest(source), true);
    assert.equal(canEditModuleManifest({ ...source, flags: { canUpload: true } }), true);
    assert.equal(canEditModuleManifest({ ...source, flags: {} }), false);
    assert.equal(canEditModuleManifest({ ...source, id: 'nihil-compendium-module' }), false);
    assert.equal(slugifyModuleId(' My Content Module! '), 'my-content-module');
  },
);

test(
  'An unchanged draft round-trips to the same manifest and reports no change',
  () => {
    const draft = moduleDraftFromSource(source);
    assert.equal(draft.folders.length, 2);
    assert.equal(draft.packs.find((pack) => pack.name === 'gear').folderKey, draft.folders[1].key);
    const manifest = manifestFromDraft(draft, source);
    assert.deepEqual(manifest.packs, source.packs);
    assert.deepEqual(manifest.packFolders, source.packFolders);
    assert.deepEqual(manifest.authors, source.authors);
    assert.deepEqual(manifest.relationships.requires, source.relationships.requires);
    assert.deepEqual(manifest.esmodules, []);
    assert.deepEqual(describeModuleChange({ action: 'update', before: source, manifest }), []);
  },
);

test(
  'Pack, folder and relationship edits produce a manifest and readable change lines',
  () => {
    const draft = moduleDraftFromSource(source);
    draft.title = '룩스테라 콘텐츠 2';
    draft.requires = 'babele, lib-wrapper';
    draft.packs.find((pack) => pack.name === 'gear').label = '장비·도구';
    draft.packs = draft.packs.filter((pack) => pack.name !== 'monsters');
    const folder = addFolderRow(draft, draft.folders[0].key);
    folder.name = '주문';
    const pack = addPackRow(draft, 'Item');
    pack.name = 'spells';
    pack.label = '주문';
    pack.folderKey = folder.key;
    assert.deepEqual(validateModuleDraft(draft), []);
    const manifest = manifestFromDraft(draft, source);
    assert.deepEqual(manifest.packs.at(-1), {
      name: 'spells',
      label: '주문',
      path: 'packs/spells',
      type: 'Item',
      ownership: { PLAYER: 'OBSERVER', ASSISTANT: 'OWNER' },
      system: 'dnd5e',
    });
    assert.deepEqual(manifest.packFolders[0].folders.map((entry) => [entry.name, entry.packs]), [
      ['장비', ['gear']],
      ['주문', ['spells']],
    ]);
    assert.deepEqual(manifest.relationships.requires.map((entry) => entry.id), ['babele', 'lib-wrapper']);
    const lines = describeModuleChange({ action: 'update', before: source, manifest }).join('\n');
    assert.match(lines, /제목 변경/);
    assert.match(lines, /필수 모듈 변경/);
    assert.match(lines, /팩 추가: 주문/);
    assert.match(lines, /팩 이름 변경: 장비 → 장비·도구/);
    assert.match(lines, /팩 제거: 몬스터/);
    assert.match(lines, /팩 폴더 구성 변경/);
  },
);

test(
  'Validation rejects bad IDs, duplicate packs, deep folders and taken module IDs',
  () => {
    const draft = newModuleDraft({ systemId: 'dnd5e', systemVersion: '5.2.4' });
    draft.id = 'Bad ID';
    draft.title = '';
    const one = addPackRow(draft);
    const two = addPackRow(draft);
    two.name = one.name;
    let parent = '';
    for (let depth = 0; depth < 4; depth++) parent = addFolderRow(draft, parent).key;
    const errors = validateModuleDraft(draft).join('\n');
    assert.match(errors, /모듈 ID/);
    assert.match(errors, /제목/);
    assert.match(errors, /팩 이름이 겹칩니다/);
    assert.match(errors, /3단계보다 깊습니다/);
    draft.id = 'taken';
    assert.match(validateModuleDraft(draft, { existingIds: ['taken'] }).join('\n'), /이미 있는 모듈 ID/);
    removeFolderRow(draft, draft.folders[0].key);
    assert.equal(draft.folders.length, 0);
  },
);

test(
  'A new module manifest is marked as workbench-managed and keeps empty folders',
  () => {
    const draft = newModuleDraft({ systemId: 'dnd5e', systemVersion: '5.2.4', coreGeneration: 13, author: 'GM' });
    draft.id = 'new-content';
    draft.title = '새 콘텐츠';
    addFolderRow(draft).name = '빈 폴더';
    const pack = addPackRow(draft, 'JournalEntry');
    pack.name = 'notes';
    const manifest = manifestFromDraft(draft);
    assert.deepEqual(manifest.flags, { 'nihil-compendium-module': { managed: true } });
    assert.equal(manifest.packs[0].system, undefined);
    assert.deepEqual(manifest.packFolders, [{ name: '빈 폴더', sorting: 'a', packs: [], folders: [] }]);
    assert.deepEqual(manifest.authors, [{ name: 'GM' }]);
    assert.deepEqual(manifest.relationships.systems, [
      { id: 'dnd5e', type: 'system', compatibility: { minimum: '5.2.4', verified: '5.2.4' } },
    ]);
    assert.match(describeModuleChange({ action: 'create', manifest }).join('\n'), /새 모듈: 새 콘텐츠/);
    assert.deepEqual(folderTreeFromRows([], []), []);
  },
);

test(
  'Apply requests and world module configuration follow the staged changes',
  () => {
    assert.deepEqual(
      nextModuleConfiguration({ old: true, keep: false }, [
        { action: 'create', id: 'fresh' },
        { action: 'delete', id: 'old' },
        { action: 'update', id: 'keep' },
      ]),
      { keep: false, fresh: true },
    );
    assert.deepEqual(requestForChange({ action: 'delete', id: 'old' }), { action: 'uninstallPackage', type: 'module', id: 'old' });
    const manifest = { id: 'fresh', title: 'F' };
    const request = requestForChange({ action: 'create', id: 'fresh', manifest });
    assert.deepEqual(request, { id: 'fresh', title: 'F', action: 'manageModule' });
    assert.equal('adminPassword' in request, false);
  },
);

function fakeServer({ password = 'secret', failModule = null } = {}) {
  const calls = [];
  let active = true;
  let admin = false;
  const json = (body, status = 200, url = '') => ({
    ok: status < 400,
    status,
    url,
    json: async () => body,
  });
  const fetchImpl = async (url, options = {}) => {
    const body = options.body;
    calls.push({ url, body });
    if (url === '/api/status') return json(active ? { active: true, world: 'prac' } : { active: false });
    if (url === '/auth') {
      admin = new URLSearchParams(body).get('adminPassword') === password;
      return json({}, 200, admin ? 'http://host/setup' : 'http://host/auth');
    }
    const data = JSON.parse(body);
    if (data.shutdown) {
      active = false;
      return json({}, 200, 'http://host/setup');
    }
    if (!admin) return json({ error: 'no admin' }, 403);
    if (data.action === 'launchWorld') {
      active = true;
      return json({});
    }
    if (data.id === failModule) return json({ error: '실패' });
    return json({ ok: true });
  };
  return { calls, fetchImpl };
}

test(
  'Applying shuts the world down, authenticates, changes modules in order and relaunches the same world',
  async () => {
    const server = fakeServer();
    const steps = [];
    const result = await applyModuleChanges(
      [
        { action: 'create', id: 'fresh', manifest: { id: 'fresh', title: 'F' } },
        { action: 'delete', id: 'old' },
      ],
      {
        password: 'secret',
        worldId: 'prac',
        fetchImpl: server.fetchImpl,
        route: (name) => `/${name}`,
        sleep: async () => {},
        onStep: (text) => steps.push(text),
      },
    );
    assert.equal(result.launched, true);
    assert.deepEqual(result.results.map((entry) => entry.ok), [true, true]);
    const posts = server.calls.filter((call) => call.body && call.url === '/setup').map((call) => JSON.parse(call.body));
    assert.deepEqual(posts.map((post) => post.shutdown ?? post.action), [true, 'manageModule', 'uninstallPackage', 'launchWorld']);
    assert.ok(posts.every((post) => !('adminPassword' in post)));
    assert.match(steps.join('|'), /월드를 내리는 중/);
    assert.equal(applyResultMessage(result), '모듈 변경 2건을 적용했습니다.');
  },
);

test(
  'A wrong password asks again, and a failed module still relaunches the world with the error kept',
  async () => {
    const server = fakeServer({ failModule: 'fresh' });
    const asked = [];
    const result = await applyModuleChanges(
      [{ action: 'create', id: 'fresh', manifest: { id: 'fresh' } }],
      {
        password: 'wrong',
        worldId: 'prac',
        fetchImpl: server.fetchImpl,
        route: (name) => `/${name}`,
        sleep: async () => {},
        askPassword: async (message) => {
          asked.push(message);
          return 'secret';
        },
      },
    );
    assert.equal(asked.length, 1);
    assert.equal(result.password, 'secret');
    assert.equal(result.launched, true);
    assert.deepEqual(result.results, [{ id: 'fresh', action: 'create', ok: false, error: '실패' }]);
    assert.match(applyResultMessage(result), /fresh 실패: 실패/);
  },
);

test(
  'Cancelling the password prompt stops before any module request',
  async () => {
    const server = fakeServer();
    const result = await applyModuleChanges(
      [{ action: 'delete', id: 'old' }],
      {
        password: 'wrong',
        worldId: 'prac',
        fetchImpl: server.fetchImpl,
        route: (name) => `/${name}`,
        sleep: async () => {},
        askPassword: async () => null,
      },
    );
    assert.equal(result.cancelled, true);
    assert.ok(!server.calls.some((call) => call.body?.includes?.('uninstallPackage')));
  },
);

test(
  'Managed module packs join the workbench; duplicate and delete write only to the chosen pack',
  async () => {
    const previous = globalThis.game;
    const { copyName, deletePackDocument, duplicatePackDocument, modulePackChoices, requireModulePack, workbenchModuleIds } = await import(
      `../scripts/workbench/compendium-adapter.mjs?crud=${Math.random()}`
    );
    const writes = [];
    const makePack = (collection) => {
      const docs = new Map([['a1', { id: 'a1', name: '고블린', toObject: () => ({ _id: 'a1', name: '고블린', type: 'npc', _stats: {} }) }]]);
      return {
        collection,
        documentName: 'Actor',
        metadata: { system: 'dnd5e', label: collection },
        title: collection,
        locked: false,
        visible: true,
        testUserPermission: () => true,
        getDocument: async (id) => docs.get(id),
        getIndex: async () => new Map([...docs].map(([id, doc]) => [id, { _id: id, name: doc.name }])),
        documentClass: {
          create: async (data, options) => {
            writes.push(['create', data, options]);
            return { ...data, id: 'b2', pack: options.pack };
          },
          deleteDocuments: async (ids, options) => {
            writes.push(['delete', ids, options]);
          },
        },
      };
    };
    const managed = { id: 'lux-content', title: 'Lux', flags: { 'nihil-compendium-module': { managed: true } }, packFolders: [] };
    const foreign = { id: 'other', title: 'Other', flags: {} };
    globalThis.game = {
      user: { id: 'rXB1GcSui4mDsgAn', isGM: true, role: 4 },
      system: { id: 'dnd5e' },
      modules: new Map([
        ['nihil-compendium-module', { id: 'nihil-compendium-module', flags: {}, packFolders: [] }],
        ['lux-content', managed],
        ['other', foreign],
      ]),
      packs: new Map([
        ['lux-content.monsters', makePack('lux-content.monsters')],
        ['other.monsters', makePack('other.monsters')],
      ]),
    };
    try {
      assert.deepEqual(workbenchModuleIds(), ['nihil-compendium-module', 'lux-content']);
      assert.deepEqual(modulePackChoices('lux-content').map((choice) => [choice.id, choice.concept]), [['lux-content.monsters', '(폴더 없음)']]);
      assert.throws(() => requireModulePack('other.monsters', 'Actor'), /다시 선택/);
      const copy = await duplicatePackDocument('lux-content.monsters', 'Actor', 'a1');
      assert.equal(copy.name, '고블린 (사본)');
      assert.equal(writes[0][1]._id, undefined);
      assert.equal(writes[0][1]._stats, undefined);
      assert.deepEqual(writes[0][2], { pack: 'lux-content.monsters' });
      await deletePackDocument('lux-content.monsters', 'Actor', 'a1');
      assert.deepEqual(writes[1], ['delete', ['a1'], { pack: 'lux-content.monsters' }]);
      await assert.rejects(deletePackDocument('lux-content.monsters', 'Actor', 'missing'), /이미 삭제/);
      game.packs.get('lux-content.monsters').locked = true;
      await assert.rejects(deletePackDocument('lux-content.monsters', 'Actor', 'a1'), /잠겨/);
      assert.equal(copyName('고블린', ['고블린 (사본)', '고블린 (사본) 2']), '고블린 (사본) 3');
    } finally {
      globalThis.game = previous;
    }
  },
);

test(
  'Pack folder sync moves packs to the edited folders, creates missing ones and removes emptied ones',
  async () => {
    const { syncModulePackFolders } = await import(`../scripts/workbench/module-apply.mjs?sync=${Math.random()}`);
    const folders = new Map();
    let seed = 0;
    const makeFolder = ({ name, folder = null }) => {
      const id = `F${++seed}`;
      const doc = {
        id,
        name,
        type: 'Compendium',
        get folder() {
          return folder ? folders.get(folder) : null;
        },
        delete: async () => folders.delete(id),
      };
      folders.set(id, doc);
      return doc;
    };
    const root = makeFolder({ name: '시험 폴더' });
    const old = makeFolder({ name: '새 폴더', folder: root.id });
    const makePack = (name, folder) => ({
      collection: `mod.${name}`,
      metadata: { name },
      folder,
      async setFolder(target) {
        this.folder = target;
      },
    });
    const actors = makePack('actors', old);
    const notes = makePack('notes', root);
    const game = {
      modules: new Map([[
        'mod',
        {
          active: true,
          packFolders: [{ name: '시험 폴더', packs: ['notes'], folders: [{ name: '몬스터', packs: ['actors'], folders: [] }] }],
        },
      ]]),
      folders: Object.assign(folders, { [Symbol.iterator]: function* () { yield* folders.values(); } }),
      packs: [actors, notes],
    };
    const result = await syncModulePackFolders('mod', {
      game,
      FolderClass: { create: async (data) => makeFolder(data) },
    });
    assert.deepEqual(result, { moved: 1, created: 1, removed: 1 });
    assert.equal(actors.folder.name, '몬스터');
    assert.equal(actors.folder.folder, root);
    assert.equal(notes.folder, root);
    assert.equal(folders.has(old.id), false);
    assert.deepEqual(await syncModulePackFolders('mod', { game, FolderClass: { create: async () => assert.fail('no create') } }), { moved: 0, created: 0, removed: 0 });
  },
);

test(
  'Deleting a module removes only the compendium folders its packs leave empty',
  async () => {
    const { removeDeletedModuleFolders } = await import(`../scripts/workbench/module-apply.mjs?cleanup=${Math.random()}`);
    const folders = new Map();
    const add = (id, name, parent = null) => folders.set(id, {
      id,
      name,
      type: 'Compendium',
      get folder() {
        return parent ? folders.get(parent) : null;
      },
      delete: async () => folders.delete(id),
    });
    add('root', '시험 폴더');
    add('child', '몬스터', 'root');
    add('shared', '공용');
    const game = {
      folders: Object.assign(folders, { [Symbol.iterator]: function* () { yield* folders.values(); } }),
      packs: [
        { collection: 'gone.actors', folder: folders.get('child') },
        { collection: 'gone.notes', folder: folders.get('shared') },
        { collection: 'other.items', folder: folders.get('shared') },
      ],
    };
    assert.equal(await removeDeletedModuleFolders('gone', { game }), 2);
    assert.deepEqual([...folders.keys()], ['shared']);
  },
);

test(
  'Deleted module pack settings are dropped from the world compendium configuration',
  async () => {
    const { withoutModulePackConfig } = await import(`../scripts/workbench/module-apply.mjs?config=${Math.random()}`);
    assert.deepEqual(
      withoutModulePackConfig({ 'gone.a': { folder: 'x' }, 'gone-two.b': {}, 'dnd5e.monsters': { locked: true } }, 'gone'),
      { 'gone-two.b': {}, 'dnd5e.monsters': { locked: true } },
    );
  },
);
