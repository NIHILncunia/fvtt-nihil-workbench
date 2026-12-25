import assert from 'node:assert/strict';
import test from 'node:test';
import {
  placedTokenImageChange,
  placedTokenImageTargets,
  syncPlacedTokenImages,
} from '../scripts/workbench/placed-tokens.mjs';

function fakeActor(src, extra = {}) {
  return {
    id: 'actor1',
    toObject: () => ({ prototypeToken: { texture: { src } } }),
    ...extra,
  };
}

function fakeToken(
  id,
  actorId,
  src,
) {
  return {
    id,
    actorId,
    _source: { texture: { src } },
  };
}

function fakeScene(tokens) {
  return {
    tokens,
    calls: [],
    async updateEmbeddedDocuments(
      type,
      updates,
    ) {
      this.calls.push({
        type,
        updates,
      });
      return updates;
    },
  };
}

test('token image change is found from flat and nested updates', () => {
  const actor = fakeActor('old.webp');
  assert.deepEqual(
    placedTokenImageChange(
      actor,
      { 'prototypeToken.texture.src': 'new.webp' },
    ),
    {
      actorId: 'actor1',
      previous: 'old.webp',
      next: 'new.webp',
    },
  );
  assert.equal(
    placedTokenImageChange(
      actor,
      { prototypeToken: { texture: { src: 'new.webp' } } },
    ).next,
    'new.webp',
  );
});

test('no change when the image is the same, missing, or the actor is in a pack', () => {
  assert.equal(
    placedTokenImageChange(
      fakeActor('same.webp'),
      { 'prototypeToken.texture.src': 'same.webp' },
    ),
    null,
  );
  assert.equal(
    placedTokenImageChange(
      fakeActor('old.webp'),
      { img: 'portrait.webp' },
    ),
    null,
  );
  assert.equal(
    placedTokenImageChange(
      fakeActor(
        'old.webp',
        { pack: 'world.monsters' },
      ),
      { 'prototypeToken.texture.src': 'new.webp' },
    ),
    null,
  );
});

test('only tokens of this actor still using the old image are changed', () => {
  const sceneA = fakeScene([
    fakeToken('t1', 'actor1', 'old.webp'),
    fakeToken('t2', 'actor1', 'custom.webp'),
    fakeToken('t3', 'other', 'old.webp'),
  ]);
  const sceneB = fakeScene([fakeToken('t4', 'other', 'x.webp')]);
  const targets = placedTokenImageTargets(
    [sceneA, sceneB],
    {
      actorId: 'actor1',
      previous: 'old.webp',
      next: 'new.webp',
    },
  );
  assert.equal(targets.length, 1);
  assert.equal(targets[0].scene, sceneA);
  assert.deepEqual(targets[0].tokens, [{ _id: 't1', 'texture.src': 'new.webp' }]);
});

test('sync writes the token images to each scene and returns the count', async () => {
  const scene = fakeScene([
    fakeToken('t1', 'actor1', 'old.webp'),
    fakeToken('t2', 'actor1', 'old.webp'),
  ]);
  const count = await syncPlacedTokenImages(
    {
      actorId: 'actor1',
      previous: 'old.webp',
      next: 'new.webp',
    },
    [scene],
  );
  assert.equal(count, 2);
  assert.equal(scene.calls.length, 1);
  assert.equal(scene.calls[0].type, 'Token');
  assert.equal(await syncPlacedTokenImages(null, [scene]), 0);
});

test('placed tokens with a percent-encoded path match the same decoded actor path', () => {
  const scene = fakeScene([
    fakeToken('t1', 'actor1', encodeURI('images/늑대 토큰 (적).webp')),
    fakeToken('t2', 'actor1', encodeURI('images/따로 준 그림.webp')),
  ]);
  const [target] = placedTokenImageTargets(
    [scene],
    {
      actorId: 'actor1',
      previous: 'images/늑대 토큰 (적).webp',
      next: 'images/늑대 토큰 (우호).webp',
    },
  );
  assert.deepEqual(target.tokens, [{ _id: 't1', 'texture.src': 'images/늑대 토큰 (우호).webp' }]);
});
