'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const AAR = load();

/** A renderer that records what happens to it and fails on demand. */
function fakeFactory(kind, log, behaviour) {
  behaviour = behaviour || {};
  return function () {
    const r = {
      kind,
      disposed: false,
      renders: 0,
      init(host, hooks) {
        log.push(kind + ':init');
        r.hooks = hooks;
        if (behaviour.initThrows) throw new Error(kind + ' init failed');
        if (behaviour.initRejects) return Promise.reject(new Error(kind + ' init rejected'));
        return undefined;
      },
      load(scene) {
        log.push(kind + ':load');
        r.scene = scene;
        if (behaviour.loadThrows) throw new Error(kind + ' load failed');
      },
      render() {
        if (behaviour.renderThrows) throw new Error(kind + ' render failed');
        r.renders++;
      },
      resize(w, h) { r.size = [w, h]; },
      dispose() { r.disposed = true; log.push(kind + ':dispose'); }
    };
    behaviour.last = r;
    return r;
  };
}

/** Manual timers so context-loss timeouts are tested without waiting. */
function fakeTimers() {
  let next = 1;
  const timers = new Map();
  return {
    setTimeout(fn) { timers.set(next, fn); return next++; },
    clearTimeout(id) { timers.delete(id); },
    fire() { const fns = [...timers.values()]; timers.clear(); fns.forEach((f) => f()); },
    get pending() { return timers.size; }
  };
}

function make(options) {
  options = options || {};
  const log = [];
  const timers = fakeTimers();
  const changes = [];
  const behaviours = { webgl: options.webgl || {}, canvas2d: options.canvas2d || {}, css: options.css || {} };
  const events = { lost: 0, restored: 0, fatal: 0 };
  const rm = new AAR.RendererManager({
    host: {},
    factories: {
      webgl: fakeFactory('webgl', log, behaviours.webgl),
      canvas2d: fakeFactory('canvas2d', log, behaviours.canvas2d),
      css: fakeFactory('css', log, behaviours.css)
    },
    detect: () => Object.assign({ webgl: true, canvas2d: true, css: true }, options.caps),
    restoreTimeout: 3000,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    onChange: (kind, reason) => changes.push(kind + ':' + reason),
    onContextLost: () => { events.lost++; },
    onContextRestored: () => { events.restored++; },
    onFatal: () => { events.fatal++; }
  });
  return { rm, log, timers, changes, behaviours, events };
}

const SCENE = { location: { id: 'test' } };

test('uses WebGL when everything is supported', async () => {
  const { rm, changes } = make();
  assert.equal(await rm.start(SCENE), 'webgl');
  assert.equal(rm.kind, 'webgl');
  assert.deepEqual(changes, ['webgl:startup']);
  assert.equal(rm.active.scene, SCENE);
});

test('skips WebGL when it is not detected', async () => {
  const { rm, log } = make({ caps: { webgl: false } });
  assert.equal(await rm.start(SCENE), 'canvas2d');
  assert.ok(!log.includes('webgl:init'), 'WebGL is never touched');
});

test('falls back to Canvas 2D when WebGL fails to initialise, and cleans up', async () => {
  const { rm, log, behaviours } = make({ webgl: { initThrows: true } });
  assert.equal(await rm.start(SCENE), 'canvas2d');
  assert.ok(behaviours.webgl.last.disposed, 'the failed renderer is disposed');
  assert.deepEqual(log, ['webgl:init', 'webgl:dispose', 'canvas2d:init', 'canvas2d:load']);
});

test('handles an asynchronous init rejection the same way', async () => {
  const { rm } = make({ webgl: { initRejects: true } });
  assert.equal(await rm.start(SCENE), 'canvas2d');
});

test('falls back when building the scene fails', async () => {
  const { rm, behaviours } = make({ webgl: { loadThrows: true } });
  assert.equal(await rm.start(SCENE), 'canvas2d');
  assert.ok(behaviours.webgl.last.disposed);
});

test('falls back to HTML/CSS when both canvas renderers fail', async () => {
  const { rm } = make({ webgl: { initThrows: true }, canvas2d: { initThrows: true } });
  assert.equal(await rm.start(SCENE), 'css');
});

test('uses HTML/CSS when neither WebGL nor Canvas 2D exists', async () => {
  const { rm, log } = make({ caps: { webgl: false, canvas2d: false } });
  assert.equal(await rm.start(SCENE), 'css');
  assert.deepEqual(log, ['css:init', 'css:load']);
});

test('reports a fatal error instead of throwing when nothing works', async () => {
  const { rm, events } = make({
    webgl: { initThrows: true }, canvas2d: { initThrows: true }, css: { initThrows: true }
  });
  assert.equal(await rm.start(SCENE), null);
  assert.equal(events.fatal, 1);
  assert.equal(rm.render({}, 0, 0), false, 'rendering with no renderer is a safe no-op');
});

test('a forced renderer is tried first, then the rest', async () => {
  const forced = make();
  assert.equal(await forced.rm.start(SCENE, 'css'), 'css');
  const broken = make({ css: { initThrows: true } });
  assert.equal(await broken.rm.start(SCENE, 'css'), 'webgl', 'still shows something');
});

test('a render exception switches to the next renderer without a second loop', async () => {
  const { rm, behaviours, changes } = make();
  await rm.start(SCENE);
  behaviours.webgl.renderThrows = true;
  const webgl = rm.active;
  assert.equal(rm.render({}, 0, 0), false);
  assert.equal(rm.switching, true);
  assert.equal(rm.render({}, 0, 0), false, 'no drawing while switching');
  await rm._pending;
  assert.equal(rm.kind, 'canvas2d');
  assert.ok(webgl.disposed);
  assert.equal(rm.render({}, 0, 0), true);
  assert.equal(rm.active.renders, 1);
  assert.deepEqual(changes, ['webgl:startup', 'canvas2d:render-error']);
});

test('fallback only moves down the list', async () => {
  const { rm, behaviours } = make();
  await rm.start(SCENE, 'canvas2d');
  assert.equal(rm.kind, 'canvas2d');
  behaviours.canvas2d.renderThrows = true;
  rm.render({}, 0, 0);
  await rm._pending;
  assert.equal(rm.kind, 'css', 'does not jump back up to WebGL');
});

test('context loss pauses rendering and recovers if the context returns in time', async () => {
  const { rm, timers, events } = make();
  await rm.start(SCENE);
  const webgl = rm.active;
  webgl.hooks.onContextLost();
  assert.equal(events.lost, 1);
  assert.equal(rm.suspended, true);
  assert.equal(rm.render({}, 0, 0), false);
  assert.equal(timers.pending, 1);
  webgl.hooks.onContextRestored();
  assert.equal(events.restored, 1);
  assert.equal(timers.pending, 0, 'the fallback timer is cancelled');
  assert.equal(rm.kind, 'webgl');
  assert.equal(rm.render({}, 0, 0), true);
  assert.equal(webgl.disposed, false);
});

test('context loss that is not restored falls back to Canvas 2D with the same scene', async () => {
  const { rm, timers, changes } = make();
  await rm.start(SCENE);
  const webgl = rm.active;
  webgl.hooks.onContextLost();
  timers.fire();
  await rm._pending;
  assert.equal(rm.kind, 'canvas2d');
  assert.ok(webgl.disposed, 'WebGL resources are released');
  assert.equal(rm.active.scene, SCENE);
  assert.equal(rm.suspended, false);
  assert.deepEqual(changes, ['webgl:startup', 'canvas2d:context-lost']);
  webgl.hooks.onContextRestored();
  assert.equal(rm.kind, 'canvas2d', 'late events from the old renderer are ignored');
});

test('manual switching disposes the old renderer and ignores repeat requests', async () => {
  const { rm, log } = make();
  await rm.start(SCENE);
  const first = rm.active;
  const a = rm.switchTo('css');
  const b = rm.switchTo('canvas2d');
  assert.strictEqual(a, b, 'a second request while switching joins the first');
  assert.equal(await a, 'css');
  assert.ok(first.disposed);
  assert.equal(log.filter((l) => l === 'css:init').length, 1);
  assert.equal(await rm.switchTo('css'), 'css');
  assert.equal(log.filter((l) => l === 'css:init').length, 1, 'switching to the active kind does nothing');
});

test('load() pushes a new scene to the active renderer and falls back if it fails', async () => {
  const { rm, behaviours } = make();
  await rm.start(SCENE);
  const next = { location: { id: 'other' } };
  assert.equal(await rm.load(next), 'webgl');
  assert.equal(rm.active.scene, next);
  behaviours.webgl.last.load = () => { throw new Error('boom'); };
  assert.equal(await rm.load(SCENE), 'canvas2d');
  assert.equal(rm.active.scene, SCENE);
});

test('resize is remembered and applied to the next renderer', async () => {
  const { rm, behaviours } = make();
  rm.resize(800, 600);
  await rm.start(SCENE);
  assert.deepEqual(rm.active.size, [800, 600]);
  behaviours.webgl.renderThrows = true;
  rm.render({}, 0, 0);
  await rm._pending;
  assert.deepEqual(rm.active.size, [800, 600]);
});

test('dispose releases the renderer and cancels timers', async () => {
  const { rm, timers } = make();
  await rm.start(SCENE);
  const webgl = rm.active;
  webgl.hooks.onContextLost();
  rm.dispose();
  assert.ok(webgl.disposed);
  assert.equal(timers.pending, 0);
  assert.equal(rm.active, null);
});

test('browser detection is safe outside a browser', () => {
  assert.deepEqual(AAR.RendererManager.detect(), { webgl: false, canvas2d: false, css: true });
});
