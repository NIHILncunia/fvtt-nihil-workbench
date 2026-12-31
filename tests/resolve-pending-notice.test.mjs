import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenHasPendingNotice } from '../scripts/resolve/index.mjs';

const ID = 'nihil-compendium-module';
const flags = (resolve) => ({ [ID]: { resolve } });
const token = (own, extra = {}) => ({
  actorLink: false,
  actorId: 'base',
  _source: { delta: { flags: own ? flags(own) : {} } },
  get delta() { throw new Error('토큰 액터를 만들면 안 된다'); },
  get actor() { throw new Error('토큰 액터를 만들면 안 된다'); },
  ...extra,
});

test('장면의 토큰은 액터를 만들지 않고 저장된 값으로 남은 알림을 가린다', (t) => {
  const previous = globalThis.game;
  t.after(() => { globalThis.game = previous; });
  let base = {};
  globalThis.game = { actors: { get: () => ({ flags: base }) } };

  assert.equal(tokenHasPendingNotice(token(null)), false);
  assert.equal(tokenHasPendingNotice(token({ notices: [{ id: 'a' }] })), true);
  assert.equal(tokenHasPendingNotice(token({ notices: [{ id: 'a' }], notifiedIds: ['a'] })), false);
  assert.equal(tokenHasPendingNotice({ actorLink: true }), false);

  base = flags({ notices: [{ id: 'b' }] });
  assert.equal(tokenHasPendingNotice(token(null)), true, '원본 액터에서 물려받은 알림도 전달한다');
  assert.equal(tokenHasPendingNotice(token({ notices: [] })), false);
  assert.equal(tokenHasPendingNotice(token({ notifiedIds: ['b'] })), false);
});
