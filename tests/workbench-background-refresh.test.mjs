import assert from 'node:assert/strict';
import test from 'node:test';

import { refreshWorkbenchInBackground } from '../scripts/workbench/workbench-layout.mjs';

function fakeApp(active) {
  const root = new EventTarget();
  root.ownerDocument = { activeElement: active };
  root.contains = (element) => element === active;
  const renders = [];
  return {
    element: root,
    rendered: true,
    renders,
    render: (options) => renders.push(options),
  };
}

test('Background refresh never forces the window to the front', () => {
  const app = fakeApp(null);
  refreshWorkbenchInBackground(app);
  assert.deepEqual(app.renders, [undefined]);
});

test('Checkbox focus does not delay a background refresh', () => {
  const app = fakeApp({ tagName: 'INPUT', type: 'checkbox' });
  refreshWorkbenchInBackground(app);
  assert.equal(app.renders.length, 1);
});

test('Refreshes during typing wait until typing ends and run once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const app = fakeApp({ tagName: 'INPUT', type: 'text' });
  refreshWorkbenchInBackground(app);
  refreshWorkbenchInBackground(app);
  assert.equal(app.renders.length, 0);

  // 다른 입력칸으로 옮겨 계속 입력하면 더 기다린다.
  app.element.dispatchEvent(new Event('focusout'));
  t.mock.timers.tick(300);
  assert.equal(app.renders.length, 0);

  app.element.ownerDocument.activeElement = null;
  app.element.dispatchEvent(new Event('focusout'));
  t.mock.timers.tick(300);
  assert.deepEqual(app.renders, [undefined]);
});

test('A delayed refresh does not reopen a closed window', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const app = fakeApp({ tagName: 'TEXTAREA' });
  refreshWorkbenchInBackground(app);
  app.rendered = false;
  app.element.dispatchEvent(new Event('focusout'));
  t.mock.timers.tick(300);
  assert.equal(app.renders.length, 0);
});
