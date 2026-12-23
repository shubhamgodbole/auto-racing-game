/*
 * WebGL renderer, run in Node with the real (vendored) Three.js scene graph
 * and a stand-in for THREE.WebGLRenderer, since there is no GPU here. This
 * builds every location's road, scenery, landmarks, traffic and pickups and
 * walks the same code the browser runs each frame, up to the draw call.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load, INPUT, clearRoad } = require('./helpers');
const fakeDom = require('./fake-dom');

const AAR = load();

// The vendored build prints a deprecation notice when it loads; keep test output clean.
const warn = console.warn;
console.warn = () => {};
const three = require(path.join(__dirname, '..', 'vendor/three.min.js'));
console.warn = warn;

let failRenderer = false;
const renderers = [];

class FakeWebGLRenderer {
  constructor(options) {
    if (failRenderer) throw new Error('Error creating WebGL context.');
    this.domElement = options.canvas;
    this.capabilities = { getMaxAnisotropy: () => 4 };
    this.shadowMap = {};
    this.info = { render: { calls: 0, triangles: 0 }, memory: { geometries: 0, textures: 0 } };
    this.renderLists = { dispose() {} };
    this.frames = 0;
    this.disposed = false;
    this.size = [0, 0];
    renderers.push(this);
  }
  setPixelRatio(v) { this.pixelRatio = v; }
  setSize(w, h) { this.size = [w, h]; }
  getContext() { return { getExtension: () => null, isContextLost: () => false }; }
  render(scene, camera) {
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    let visible = 0;
    scene.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isSprite) visible++; });
    this.info.render.calls = visible;
    this.frames++;
  }
  dispose() { this.disposed = true; }
  forceContextLoss() {}
}

globalThis.THREE = Object.assign({}, three, { WebGLRenderer: FakeWebGLRenderer });

require(path.join(__dirname, '..', 'js/ui/Garage.js'));
for (const file of ['Kit', 'Textures', 'Models', 'Scenery', 'WebGLGameRenderer']) {
  require(path.join(__dirname, '..', 'js/render/webgl', file + '.js'));
}

const STEP = AAR.GameSimulation.STEP;

function setup(locationId, time, quality, hooks) {
  const { doc, host } = fakeDom.install();
  const sim = new AAR.GameSimulation({ seed: 5 });
  const location = AAR.locations.get(locationId);
  sim.start(location, { countdown: 0 });
  const renderer = new AAR.webgl.WebGLGameRenderer();
  renderer.init(host, hooks || {});
  renderer.load({
    location, track: sim.track, theme: AAR.locations.theme(location, time || null),
    skin: AAR.Garage.skins[0], quality: quality || 'high'
  });
  return { doc, host, sim, renderer };
}

function drive(ctx, seconds, input) {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    ctx.sim.state.player.fuel = 100;
    ctx.sim.state.player.damage = 0;
    const alpha = ctx.sim.update(STEP, input || INPUT.gas);
    ctx.renderer.render(ctx.sim.state, alpha, STEP);
    ctx.sim.state.events.length = 0;
  }
}

test.afterEach(() => { failRenderer = false; fakeDom.uninstall(); });

test('webgl renderer follows the renderer contract and cleans up after itself', () => {
  const ctx = setup('cg-road');
  const r = ctx.renderer;
  assert.equal(r.kind, 'webgl');
  for (const method of ['init', 'load', 'render', 'resize', 'dispose']) assert.equal(typeof r[method], 'function');
  assert.equal(ctx.host.childNodes.length, 1);
  const canvas = ctx.host.childNodes[0];
  assert.equal(canvas.tagName, 'CANVAS');
  assert.equal(canvas.listenerCount(), 2, 'context lost and restored listeners');

  drive(ctx, 3);
  const gl = renderers[renderers.length - 1];
  assert.equal(gl.frames, 180, 'one draw per frame');
  assert.ok(r.info().calls > 50, 'the scene holds ' + r.info().calls + ' visible objects');

  r.resize(800, 450);
  assert.deepEqual(gl.size, [800, 450]);
  assert.ok(Math.abs(r.camera.aspect - 800 / 450) < 1e-9);
  drive(ctx, 0.5);

  r.dispose();
  assert.equal(ctx.host.childNodes.length, 0, 'dispose removes the canvas');
  assert.equal(canvas.listenerCount(), 0, 'dispose removes its listeners');
  assert.equal(gl.disposed, true);
  r.dispose();
});

test('webgl renderer that cannot create a context throws and leaves the page clean', () => {
  const { host } = fakeDom.install();
  failRenderer = true;
  const renderer = new AAR.webgl.WebGLGameRenderer();
  assert.throws(() => renderer.init(host, {}), /WebGL context/);
  assert.equal(host.childNodes.length, 0, 'the unused canvas is removed');
});

test('webgl renderer reports context loss and restoration through its hooks', () => {
  const seen = [];
  const ctx = setup('science-city', 'day', 'high', {
    onContextLost: () => seen.push('lost'),
    onContextRestored: () => seen.push('restored')
  });
  const canvas = ctx.host.childNodes[0];
  const event = canvas.dispatch('webglcontextlost');
  assert.equal(event.defaultPrevented, true, 'preventDefault lets the browser restore the context');
  canvas.dispatch('webglcontextrestored');
  assert.deepEqual(seen, ['lost', 'restored']);
  drive(ctx, 0.5);                                  // drawing carries on after a restore
  ctx.renderer.dispose();
});

test('webgl renderer builds every location, time of day and landmark', () => {
  for (const location of AAR.locations.all()) {
    for (const time of ['day', 'evening', 'night']) {
      const ctx = setup(location.id, time, time === 'day' ? 'high' : time === 'evening' ? 'medium' : 'low');
      drive(ctx, 1);
      clearRoad(ctx.sim);
      const kinds = new Set(location.landmarks).size;   // a location may list a landmark more than once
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
      assert.ok(ctx.renderer.info().calls > 30, location.id + ' ' + time);
      ctx.renderer.dispose();
    }
  }
});

test('webgl renderer draws every vehicle kind, pickups, effects and crashes', () => {
  const ctx = setup('lal-darwaja', 'night');
  const state = ctx.sim.state, p = state.player;
  clearRoad(ctx.sim);
  const kinds = Object.keys(AAR.VehicleKinds);
  state.traffic.slice(0, kinds.length * 2).forEach((v, i) => {
    const kind = kinds[i % kinds.length];
    Object.assign(v, {
      active: true, kind, variant: i, dir: i < kinds.length ? 1 : -1, x: (i % 4) - 1.5, z: p.z + 12 + i * 5,
      speed: 0, w: AAR.VehicleKinds[kind].w, l: AAR.VehicleKinds[kind].l, h: AAR.VehicleKinds[kind].h
    });
  });
  ['coin', 'fuel', 'boost', 'shield', 'multiplier'].forEach((type, i) => {
    Object.assign(state.pickups[i], { active: true, type, x: i - 2, z: p.z + 20 + i * 3 });
  });
  drive(ctx, 0.2, INPUT.none);

  state.effects.shield = 5;
  state.effects.boost = 3;
  p.invuln = 1;
  state.shake = 1;
  for (const type of ['crash', 'smash', 'bump', 'scrape']) state.events.push({ type, x: p.x, z: p.z + 2, kind: 'car' });
  for (const kind of ['coin', 'fuel', 'boost', 'shield', 'multiplier']) state.events.push({ type: 'pickup', kind, x: p.x, z: p.z + 1 });
  ctx.renderer.render(state, 0.5, STEP);
  state.events.length = 0;
  drive(ctx, 0.5, INPUT.brake);
  ctx.renderer.dispose();
});

test('webgl renderer recycles scenery instead of growing on a long run', () => {
  const ctx = setup('manek-chowk');
  const p = ctx.sim.state.player;
  const count = () => { let n = 0; ctx.renderer.world.root.traverse(() => { n++; }); return n; };
  for (let i = 0; i < 10; i++) { p.z += 150; drive(ctx, 0.2); }
  const early = count();
  for (let i = 0; i < 40; i++) { p.z += 150; drive(ctx, 0.2); }
  const late = count();
  assert.ok(late < early * 1.5, 'scene graph keeps growing: ' + early + ' -> ' + late);
  ctx.renderer.dispose();
});

test('webgl renderer shifts the menu view to the focus point and back for a race', () => {
  const ctx = setup('riverfront');
  const state = ctx.sim.state, cam = ctx.renderer.camera;
  ctx.sim.startDemo(AAR.locations.get('riverfront'));
  state.focusX = 0.75;
  drive(ctx, 3, INPUT.none);
  assert.ok(cam.view && cam.view.enabled, 'view offset is on');
  assert.ok(Math.abs(cam.view.offsetX - (-0.25 * 1280)) < 2, 'offset is ' + cam.view.offsetX);

  state.focusX = 0;
  drive(ctx, 3, INPUT.none);
  assert.ok(!cam.view || !cam.view.enabled, 'view offset is cleared');
  ctx.renderer.dispose();
});
