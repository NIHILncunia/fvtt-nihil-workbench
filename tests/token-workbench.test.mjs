import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import Handlebars from 'handlebars';
import {
  bindTokenHudConfig,
  isPlacedTokenActor,
  splitTokenUpdate,
  tokenTargetActor,
} from '../scripts/workbench/token-target.mjs';
import { actorOriginUuid } from '../scripts/workbench/token-frames.mjs';
import { placedTokenImageChange } from '../scripts/workbench/placed-tokens.mjs';
import { requireWritableItem } from '../scripts/workbench/write-result.mjs';
import {
  canOpenTokenWorkbench,
  openTokenWorkbench,
} from '../scripts/workbench/actor-workbench-app.mjs';

const MASTER = 'rDepyiOStMqbIYMg';

function placedToken({ linked = false, id = 't1' } = {}) {
  const writes = [];
  const source = {
    _id: id,
    name: '늑대',
    actorLink: linked,
    width: 1,
    height: 1,
    x: 100,
    y: 200,
    elevation: 0,
    rotation: 0,
    hidden: false,
    disposition: -1,
    alpha: 1,
    texture: { src: 'wolf.webp', scaleX: -1, scaleY: 1, tint: '#ffffff', fit: 'contain' },
    light: { dim: 0, bright: 0 },
    sight: { enabled: false, range: 0 },
    bar1: { attribute: 'attributes.hp' },
    bar2: { attribute: null },
    detectionModes: [],
    delta: { system: {} },
  };
  const token = {
    id,
    uuid: `Scene.s1.Token.${id}`,
    get name() { return source.name; },
    get actorLink() { return source.actorLink; },
    baseActor: { id: 'wolf', _stats: { compendiumSource: 'Compendium.ncoc-rule-data.phb.Actor.x' } },
    toObject: () => structuredClone(source),
    async update(changes) {
      writes.push(['token', changes]);
      if (changes.name) source.name = changes.name;
      if ('disposition' in changes) source.disposition = changes.disposition;
      return token;
    },
  };
  token.actor = {
    id: 'wolf',
    type: 'npc',
    name: '늑대',
    documentName: 'Actor',
    isToken: !linked,
    token: linked ? null : token,
    isOwner: true,
    items: new Map(),
    effects: [],
    system: { attributes: { hp: { value: 11, max: 11 } } },
    toObject: () => ({
      name: '늑대',
      type: 'npc',
      img: 'portrait.webp',
      system: { attributes: { hp: { value: 11, max: 11 } } },
      prototypeToken: { name: '기본 토큰', width: 9 },
    }),
    async update(changes) {
      assert.equal(this, token.actor);
      writes.push(['actor', changes]);
      return token.actor;
    },
  };
  token.parent = { id: 's1', name: '숲', tokens: new Map([[id, token]]) };
  return { token, writes, source };
}

test('토큰 대상은 놓인 토큰의 값을 기본 토큰 자리에 넣고 저장을 토큰과 액터로 나눈다', async () => {
  const { token, writes } = placedToken();
  const target = tokenTargetActor(token);
  assert.equal(tokenTargetActor(token), target);
  const source = target.toObject();
  assert.equal(source.prototypeToken.width, 1);
  assert.equal('delta' in source.prototypeToken, false);
  await target.update({
    'prototypeToken.disposition': 1,
    'system.attributes.hp.value': 5,
  });
  assert.deepEqual(writes, [
    ['actor', { 'system.attributes.hp.value': 5 }],
    ['token', { disposition: 1 }],
  ]);
});

test('이름은 토큰에만 저장하고 액터 이름을 바꾸지 않는다', async () => {
  assert.deepEqual(splitTokenUpdate({ name: 'A' }), { token: { name: 'A' }, actor: {} });
  const { token, writes, source } = placedToken();
  source.name = '늑대 A';
  assert.ok(await tokenTargetActor(token).update({ name: '늑대' }));
  assert.deepEqual(writes, [['token', { name: '늑대' }]]);
});

test('액터 저장이 취소되면 토큰도 저장하지 않는다', async () => {
  const { token, writes } = placedToken();
  token.actor.update = async () => undefined;
  assert.equal(await tokenTargetActor(token).update({ 'system.x': 1, 'prototypeToken.width': 2 }), null);
  assert.deepEqual(writes, []);
});

test('토큰만의 액터가 가진 항목은 저장할 수 있고, 지워진 토큰의 항목은 막는다', () => {
  const previous = globalThis.game;
  globalThis.game = { user: { id: MASTER }, actors: new Map([['wolf', { id: 'wolf' }]]) };
  try {
    const { token } = placedToken();
    const item = { id: 'i', isOwner: true, parent: token.actor };
    token.actor.items.set('i', item);
    assert.equal(isPlacedTokenActor(token.actor), true);
    assert.equal(requireWritableItem(item, true), item);
    globalThis.game.scenes = new Map([['s1', token.parent]]);
    assert.equal(isPlacedTokenActor(token.actor), true);
    globalThis.game.scenes.clear();
    assert.equal(isPlacedTokenActor(token.actor), false);
    delete globalThis.game.scenes;
    token.parent.tokens.delete(token.id);
    assert.equal(isPlacedTokenActor(token.actor), false);
    assert.throws(() => requireWritableItem(item, true));
  } finally {
    globalThis.game = previous;
  }
});

test('출처가 없는 토큰 액터는 원래 액터의 컴펜디움을 따르고, 다른 토큰 이미지는 건드리지 않는다', () => {
  const { token } = placedToken();
  const target = tokenTargetActor(token);
  assert.equal(actorOriginUuid(target, new Map()), 'Compendium.ncoc-rule-data.phb.Actor.x');
  assert.equal(placedTokenImageChange(target, { 'prototypeToken.texture.src': 'new.webp' }), null);
});

test('톱니는 마스터와 AI 계정일 때만 가로채고 다른 사람은 기본 창이 뜬다', () => {
  const previous = globalThis.game;
  try {
    const { token } = placedToken();
    const run = (userId) => {
      globalThis.game = { user: { id: userId, role: 4 } };
      let listener;
      const opened = [];
      const stopped = [];
      const button = { addEventListener: (_type, fn, options) => { listener = fn; assert.equal(options.capture, true); } };
      assert.equal(bindTokenHudConfig({
        hud: { document: token },
        html: { querySelector: () => button },
        allowed: canOpenTokenWorkbench,
        open: (value) => opened.push(value),
      }), true);
      listener({ preventDefault() {}, stopImmediatePropagation: () => stopped.push(1) });
      return [opened.length, stopped.length];
    };
    assert.deepEqual(run(MASTER), [1, 1]);
    assert.deepEqual(run('OQtdayLfOZvUJYzL'), [1, 1]);
    // 보조마스터1
    assert.deepEqual(run('KQrXj9GAbxJbjW6Y'), [0, 0]);
    token.actor.type = 'vehicle';
    assert.deepEqual(run(MASTER), [0, 0]);
  } finally {
    globalThis.game = previous;
  }
});

test('토큰 편집기 화면은 목록·폴더 없이 토큰 설정과 토큰 저장을 보여 준다', async () => {
  const previous = { game: globalThis.game, foundry: globalThis.foundry, CONFIG: globalThis.CONFIG };
  class ApplicationV2 {
    static RENDER_STATES = { CLOSED: -1 };
    async render() { this.rendered = true; return this; }
    _onRender() {}
    async _prepareContext() { return {}; }
  }
  globalThis.foundry = { applications: { api: { ApplicationV2, HandlebarsApplicationMixin: (base) => base } } };
  globalThis.CONFIG = {};
  globalThis.game = { user: { id: MASTER, role: 4 }, actors: new Map(), folders: new Map(), modules: new Map() };
  try {
    const render = Handlebars.compile(await readFile(new URL('../templates/workbench/actor-workbench.hbs', import.meta.url), 'utf8'));
    const helpers = { helpers: { eq: (a, b) => a === b } };
    for (const linked of [false, true]) {
      const { token, writes } = placedToken({ linked, id: linked ? 't2' : 't1' });
      const app = await openTokenWorkbench(token);
      assert.equal(await openTokenWorkbench(token), app);
      const context = await app._prepareContext({});
      const html = render(context, helpers);
      for (const text of ['토큰 변경 저장', 'name="tokenImg"', '고도', '위치·상태', 'openNativeToken']) assert.ok(html.includes(text), text);
      for (const text of ['data-action="deleteActor"', 'data-workbench-panel="list"', 'data-action="editOwnership"', '앞으로 배치할']) {
        assert.ok(!html.includes(text), text);
      }
      assert.equal(html.includes('data-action="restoreTokenActor"'), !linked);
      assert.equal(html.includes('원래 액터에도'), linked);
      const actor = app.selectedActor;
      app.drafts.capture(
        actor,
        { 'field:prototypeToken.disposition': '1', 'field:prototypeToken.elevation': '10' },
        { 'field:prototypeToken.disposition': '-1', 'field:prototypeToken.elevation': '0' },
      );
      assert.equal(await app.saveActorDraft(actor), true);
      assert.deepEqual(writes, [['token', { disposition: 1, elevation: 10 }]]);
      assert.equal(app.selectedActorDocument, token.actor);
    }
  } finally {
    Object.assign(globalThis, previous);
  }
});
