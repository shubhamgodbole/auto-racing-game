'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const AAR = load();

/** A requestAnimationFrame stand-in that runs callbacks only when told to. */
function fakeRaf() {
  let next = 1;
  const queue = new Map();
  return {
    raf(cb) { queue.set(next, cb); return next++; },
    caf(id) { queue.delete(id); },
    flush(now) { const cbs = [...queue.values()]; queue.clear(); cbs.forEach((cb) => cb(now)); },
    get size() { return queue.size; }
  };
}

test('starting twice never creates a second loop', () => {
  const f = fakeRaf();
  let frames = 0;
  const loop = new AAR.GameLoop(() => { frames++; }, { raf: f.raf, caf: f.caf });
  assert.equal(loop.start(), true);
  assert.equal(loop.start(), false);
  assert.equal(f.size, 1);
  f.flush(0);
  f.flush(16);
  assert.equal(frames, 2);
  assert.equal(f.size, 1, 'exactly one frame is scheduled at a time');
});

test('stop cancels the scheduled frame and restart works', () => {
  const f = fakeRaf();
  let frames = 0;
  const loop = new AAR.GameLoop(() => { frames++; }, { raf: f.raf, caf: f.caf });
  loop.start();
  loop.stop();
  assert.equal(f.size, 0);
  f.flush(16);
  assert.equal(frames, 0);
  loop.start();
  loop.stop();
  loop.start();
  assert.equal(f.size, 1);
});

test('delta time is in seconds, clamped, and reset after a restart', () => {
  const f = fakeRaf();
  const dts = [];
  const loop = new AAR.GameLoop((dt) => dts.push(dt), { raf: f.raf, caf: f.caf, maxDt: 0.1 });
  loop.start();
  f.flush(1000);
  f.flush(1016);
  f.flush(9000);
  assert.equal(dts[0], 0);
  assert.ok(Math.abs(dts[1] - 0.016) < 1e-9);
  assert.equal(dts[2], 0.1);
  loop.stop();
  loop.start();
  f.flush(60000);
  assert.equal(dts[3], 0, 'no giant step after being stopped');
});

test('an error in a frame is reported and the loop keeps going', () => {
  const f = fakeRaf();
  const errors = [];
  let n = 0;
  const loop = new AAR.GameLoop(() => { if (n++ === 0) throw new Error('bad frame'); },
    { raf: f.raf, caf: f.caf, onError: (e) => errors.push(e.message) });
  loop.start();
  f.flush(0);
  assert.deepEqual(errors, ['bad frame']);
  assert.equal(f.size, 1);
  f.flush(16);
  assert.equal(n, 2);
});

test('the loop stops while the tab is hidden and resumes when visible', () => {
  const f = fakeRaf();
  const listeners = {};
  const doc = {
    hidden: false,
    addEventListener(type, fn) { listeners[type] = fn; },
    removeEventListener(type) { delete listeners[type]; }
  };
  let hidden = 0, visible = 0;
  const loop = new AAR.GameLoop(() => {}, { raf: f.raf, caf: f.caf });
  const unbind = loop.bindVisibility(doc, () => hidden++, () => visible++);
  loop.start();
  doc.hidden = true;
  listeners.visibilitychange();
  assert.equal(loop.running, false);
  assert.equal(hidden, 1);
  doc.hidden = false;
  listeners.visibilitychange();
  assert.equal(loop.running, true);
  assert.equal(visible, 1);
  assert.equal(f.size, 1);
  unbind();
  assert.equal(listeners.visibilitychange, undefined);
});
