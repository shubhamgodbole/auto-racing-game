/*
 * Canvas 2D renderer, run in Node against a fake canvas that accepts every
 * drawing call. Checks the renderer contract and that every location,
 * landmark, vehicle and effect can be drawn without an error.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load, INPUT, clearRoad } = require('./helpers');
const fakeDom = require('./fake-dom');

const AAR = load();
require(path.join(__dirname, '..', 'js/ui/Garage.js'));
require(path.join(__dirname, '..', 'js/render/canvas2d/Sprites.js'));
require(path.join(__dirname, '..', 'js/render/canvas2d/Canvas2DGameRenderer.js'));

const STEP = AAR.GameSimulation.STEP;

function setup(locationId, time, quality) {
  const { doc, host } = fakeDom.install();
  const sim = new AAR.GameSimulation({ seed: 11 });
  const location = AAR.locations.get(locationId);
  sim.start(location, { countdown: 0 });
  const renderer = new AAR.canvas2d.Canvas2DGameRenderer();
  renderer.init(host, {});
  renderer.load({
    location, track: sim.track, theme: AAR.locations.theme(location, time || null),
    skin: AAR.Garage.skins[0], quality: quality || 'auto'
  });
  return { doc, host, sim, renderer };
}

function drive(ctx, seconds, input) {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    ctx.sim.state.player.fuel = 100;
    ctx.sim.state.player.damage = 0;
    const alpha = ctx.sim.update(STEP, input || INPUT.gas);
    ctx.renderer.render(ctx.sim.state, alpha, STEP);   // events are still in the state, as in the game
    ctx.sim.state.events.length = 0;
  }
}

test.afterEach(() => fakeDom.uninstall());

test('canvas renderer follows the renderer contract', () => {
  const ctx = setup('cg-road');
  const r = ctx.renderer;
  assert.equal(r.kind, 'canvas2d');
  for (const method of ['init', 'load', 'render', 'resize', 'dispose']) assert.equal(typeof r[method], 'function');
  assert.equal(ctx.host.childNodes.length, 1);
  const canvas = ctx.host.childNodes[0];
  assert.equal(canvas.tagName, 'CANVAS');

  drive(ctx, 3);
  const calls = canvas.getContext('2d').calls;
  assert.ok(calls.drawImage > 100, 'sprites are drawn');
  assert.ok(calls.fill > 100, 'the road is drawn');
  assert.ok(r.info().objects > 0);

  r.resize(640, 360);
  assert.ok(canvas.width >= 320 && canvas.width <= 1280, 'canvas follows the host size: ' + canvas.width);
  drive(ctx, 0.5);

  r.dispose();
  assert.equal(ctx.host.childNodes.length, 0, 'dispose removes the canvas');
  r.dispose();
});

test('canvas renderer refuses to start without a 2D context and leaves nothing behind', () => {
  const { host } = fakeDom.install({ no2d: true });
  const renderer = new AAR.canvas2d.Canvas2DGameRenderer();
  assert.throws(() => renderer.init(host, {}), /Canvas 2D/);
  assert.equal(host.childNodes.length, 0);
});

test('canvas renderer draws every location, time of day and landmark', () => {
  for (const location of AAR.locations.all()) {
    for (const time of ['day', 'evening', 'night']) {
      const ctx = setup(location.id, time);
      drive(ctx, 1.5);
      clearRoad(ctx.sim);
      // Visit each kind of landmark this location has, approaching and passing it.
      const kinds = new Set(location.landmarks).size;   // a location may list a landmark more than once
      const seen = new Set();
      for (let n = 0; n < 12 && seen.size < kinds; n++) {
        const lm = ctx.sim.track.landmark(n);
        if (seen.has(lm.id)) continue;
        seen.add(lm.id);
        for (const offset of [-120, -45, -8, 6]) {
          ctx.sim.state.player.z = lm.z + offset;
          drive(ctx, 0.1, INPUT.none);
        }
      }
      assert.equal(seen.size, kinds, location.id + ': every landmark was reached');
      assert.ok(ctx.renderer.info().objects > 0, location.id + ' ' + time);
      ctx.renderer.dispose();
    }
  }
});

test('canvas renderer has a sprite for every vehicle, pickup and quality setting', () => {
  const ctx = setup('lal-darwaja', 'night', 'low');
  const sprites = ctx.renderer.world.sprites;
  for (const kind of Object.keys(AAR.VehicleKinds)) {
    const variants = AAR.canvas2d.Sprites.variantsOf(kind);
    assert.ok(variants >= 1, kind);
    for (let v = 0; v < variants; v++) {
      for (const front of [false, true]) {
        const s = sprites.vehicle(kind, v, front);
        assert.ok(s && s.img && s.w > 0 && s.h > 0, kind + ' variant ' + v);
      }
    }
  }
  for (const type of ['coin', 'fuel', 'boost', 'shield', 'multiplier']) {
    assert.ok(sprites.pickup(type).img, type);
  }
  for (const skin of AAR.Garage.skins) assert.ok(sprites.player(skin).img, skin.id);
  assert.equal(ctx.renderer.tier, 2, 'the low quality setting is honoured');
  drive(ctx, 2);
  ctx.renderer.dispose();
});

test('canvas renderer draws crashes, power-ups and the menu demo', () => {
  const ctx = setup('sg-highway', 'evening');
  const state = ctx.sim.state;
  drive(ctx, 2);
  state.effects.shield = 5;
  state.effects.boost = 3;
  state.effects.multiplier = 5;
  state.player.invuln = 1;
  state.shake = 1;
  for (const type of ['crash', 'smash', 'bump', 'scrape', 'nearMiss', 'checkpoint']) {
    state.events.push({ type, x: state.player.x, z: state.player.z + 2, kind: 'car', points: 10, level: 2, bonus: 100 });
  }
  for (const kind of ['coin', 'fuel', 'boost', 'shield', 'multiplier']) {
    state.events.push({ type: 'pickup', kind, x: state.player.x, z: state.player.z + 1 });
  }
  ctx.renderer.render(state, 0.5, STEP);
  state.events.length = 0;
  drive(ctx, 1, INPUT.brake);
  drive(ctx, 1, INPUT.left);

  ctx.sim.startDemo(AAR.locations.get('sg-highway'));
  state.focusX = 0.7;
  drive(ctx, 2, INPUT.none);
  assert.equal(state.phase, 'menu');
  assert.ok(Math.abs(ctx.renderer.world.cxFrac - 0.7) < 0.01, 'the menu view is centred on the focus point');
  ctx.renderer.dispose();
});

test('canvas renderer keeps a bounded sprite cache on a long run', () => {
  const ctx = setup('manek-chowk');
  const p = ctx.sim.state.player;
  for (let i = 0; i < 12; i++) { p.z += 150; drive(ctx, 0.3); }
  const early = ctx.renderer.info().sprites;
  for (let i = 0; i < 50; i++) { p.z += 150; drive(ctx, 0.3); }
  const late = ctx.renderer.info().sprites;
  assert.ok(late <= early + 40, 'sprite cache keeps growing: ' + early + ' -> ' + late);
  assert.ok(late < 400, 'sprite cache holds ' + late + ' sprites');
  ctx.renderer.dispose();
});
