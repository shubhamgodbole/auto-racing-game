/*
 * The HTML/CSS renderer is plain DOM code, so it can be exercised in Node
 * with a very small stand-in for the document (fake-dom.js). These tests check the
 * renderer contract (init, load, render, resize, dispose), that it never
 * asks for a canvas, and that its element pools stay bounded on long runs.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load, INPUT, clearRoad } = require('./helpers');
const fakeDom = require('./fake-dom');

const AAR = load();
require(path.join(__dirname, '..', 'js/ui/Garage.js'));
require(path.join(__dirname, '..', 'js/render/css/CssGameRenderer.js'));

function setup(locationId, time) {
  const { doc, host } = fakeDom.install();
  const sim = new AAR.GameSimulation({ seed: 7 });
  const location = AAR.locations.get(locationId);
  sim.start(location, { countdown: 0 });
  const renderer = new AAR.css.CssGameRenderer();
  renderer.init(host, {});
  renderer.load({
    location, track: sim.track, theme: AAR.locations.theme(location, time || null),
    skin: AAR.Garage.skins[0], quality: 'auto'
  });
  return { doc, host, sim, renderer };
}

function drive(ctx, seconds, input) {
  const STEP = AAR.GameSimulation.STEP;
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    ctx.sim.state.player.fuel = 100;
    ctx.sim.state.player.damage = 0;
    const alpha = ctx.sim.update(STEP, input || INPUT.gas);
    ctx.renderer.render(ctx.sim.state, alpha, STEP);
    ctx.sim.state.events.length = 0;
  }
}

test.afterEach(() => fakeDom.uninstall());

// -------------------------------------------------------------------- tests

test('css renderer follows the renderer contract and never creates a canvas', () => {
  const ctx = setup('cg-road');
  const r = ctx.renderer;
  assert.equal(r.kind, 'css');
  for (const method of ['init', 'load', 'render', 'resize', 'dispose']) assert.equal(typeof r[method], 'function');
  assert.equal(ctx.host.childNodes.length, 1, 'one stage element is added to the host');

  drive(ctx, 3);
  r.resize(800, 360);
  drive(ctx, 1);
  assert.equal(ctx.doc.created.canvas, 0);
  assert.equal(r.info().canvases, 0);
  assert.ok(r.info().elements > 30, 'road tiles and scenery are in the scene');

  r.dispose();
  assert.equal(ctx.host.childNodes.length, 0, 'dispose removes everything it added');
  r.dispose();                                    // a second dispose is harmless
});

test('css renderer draws every location at every time of day without errors', () => {
  for (const location of AAR.locations.all()) {
    for (const time of ['day', 'evening', 'night']) {
      const ctx = setup(location.id, time);
      drive(ctx, 1.5);
      clearRoad(ctx.sim);
      const kinds = new Set(location.landmarks).size;
      const seen = new Set();
      for (let n = 0; n < 12 && seen.size < kinds; n++) {
        const lm = ctx.sim.track.landmark(n);
        if (seen.has(lm.id)) continue;
        seen.add(lm.id);
        for (const offset of [-120, -40, 5]) {
          ctx.sim.state.player.z = lm.z + offset;
          drive(ctx, 0.1, INPUT.none);
        }
      }
      assert.equal(seen.size, kinds, location.id + ': every landmark was reached');
      const stage = ctx.host.childNodes[0];
      assert.ok(stage.querySelectorAll('.css-tile').length >= 25, location.id + ': road tiles');
      assert.equal(stage.classList.contains('night'), time !== 'day', location.id + ' ' + time + ': lights');
      ctx.renderer.dispose();
    }
  }
});

test('css renderer shows landmarks, including gates over the road', () => {
  const ctx = setup('manek-chowk');
  clearRoad(ctx.sim);
  const lm = ctx.sim.track.landmark(0);
  ctx.sim.state.player.z = lm.z - 60;
  drive(ctx, 0.2, INPUT.none);
  const stage = ctx.host.childNodes[0];
  const gates = stage.querySelectorAll('.css-gate').filter((g) => !g.classList.contains('css-hidden'));
  assert.equal(lm.over, true);
  assert.equal(gates.length, 1, 'Teen Darwaza spans the road');
  ctx.renderer.dispose();
});

test('css renderer recycles its elements instead of creating more and more', () => {
  const ctx = setup('lal-darwaja');
  const p = ctx.sim.state.player;
  const jump = (metres) => { p.z += metres; drive(ctx, 0.5); };
  for (let i = 0; i < 10; i++) jump(120);
  const early = ctx.doc.created.total;
  for (let i = 0; i < 40; i++) jump(120);          // about 5 km more, across several origin moves
  const late = ctx.doc.created.total;
  assert.ok(late < early * 1.6, 'element count keeps growing: ' + early + ' -> ' + late);
  assert.ok(ctx.renderer.info().elements < 1200, 'scene holds ' + ctx.renderer.info().elements + ' elements');
  ctx.renderer.dispose();
});

test('css renderer reflects traffic, pickups and the player state', () => {
  const ctx = setup('sg-highway');
  const state = ctx.sim.state, p = state.player;
  drive(ctx, 4);
  const stage = ctx.host.childNodes[0];
  const visible = (cls) => stage.querySelectorAll(cls).filter((e) => !e.classList.contains('css-hidden')).length;
  const ahead = (list) => list.filter((o) => o.active && o.z > p.z + 2 && o.z < p.z + 110).length;
  assert.ok(visible('.css-veh') >= ahead(state.traffic), 'traffic ahead is drawn');
  assert.ok(visible('.css-pick') >= ahead(state.pickups), 'pickups ahead are drawn');

  const rick = stage.querySelector('.css-rick');
  drive(ctx, 0.3, INPUT.brake);
  assert.ok(rick.classList.contains('braking'), 'brake lights come on');
  state.effects.shield = 5;
  state.effects.boost = 2;
  drive(ctx, 0.1, INPUT.gas);
  assert.ok(rick.classList.contains('shield') && rick.classList.contains('boost'));
  assert.ok(!rick.classList.contains('braking'));
  ctx.renderer.dispose();
});

test('css renderer works in the menu demo and honours the focus hint', () => {
  const ctx = setup('riverfront');
  ctx.sim.startDemo(AAR.locations.get('riverfront'));
  ctx.sim.state.focusX = 0.75;
  drive(ctx, 3, INPUT.none);
  const view = ctx.host.childNodes[0].querySelector('.css-view');
  assert.equal(ctx.sim.state.phase, 'menu');
  assert.ok(Math.abs(parseFloat(view.style.left) - 0.75 * 1280) < 2, 'view centre is ' + view.style.left);
  ctx.renderer.dispose();
});
