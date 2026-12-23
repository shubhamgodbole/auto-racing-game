'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { load, INPUT, startSim, steps, clearRoad } = require('./helpers');

const AAR = load();

/** Put one vehicle on the road at a known place. */
function placeVehicle(sim, props) {
  const v = sim.state.traffic[0];
  Object.assign(v, {
    active: true, kind: 'car', fixed: false, soft: false, dir: 1, lane: 0,
    w: 1.7, l: 4, h: 1.5, speed: 0, cruise: 0, passed: false, hit: false
  }, props);
  return v;
}

test('throttle accelerates and moves the rickshaw forward', () => {
  const sim = startSim();
  clearRoad(sim);
  steps(sim, 120, INPUT.gas);
  const p = sim.state.player;
  assert.ok(p.speed > 10, 'speed should build up, got ' + p.speed);
  assert.ok(p.z > 8, 'should have moved forward');
  assert.ok(sim.state.distance > 8);
  assert.ok(p.speed <= sim.tuning.maxSpeed + 0.001);
});

test('braking stops, then reverses', () => {
  const sim = startSim();
  clearRoad(sim);
  steps(sim, 120, INPUT.gas);
  steps(sim, 120, INPUT.brake);
  assert.ok(sim.state.player.speed <= 0, 'should have stopped');
  steps(sim, 120, INPUT.brake);
  assert.ok(sim.state.player.speed < 0, 'should be reversing');
  assert.ok(sim.state.player.speed >= -sim.tuning.reverseSpeed - 0.001);
});

test('handbrake stops the vehicle quickly', () => {
  const sim = startSim();
  clearRoad(sim);
  steps(sim, 180, INPUT.gas);
  steps(sim, 90, INPUT.handbrake);
  assert.equal(sim.state.player.speed, 0);
});

test('steering moves sideways and stays on the road area', () => {
  const sim = startSim();
  clearRoad(sim);
  steps(sim, 60, INPUT.gas);
  const x0 = sim.state.player.x;
  steps(sim, 30, INPUT.right);
  assert.ok(sim.state.player.x > x0 + 0.5, 'steering right increases x');
  assert.ok(sim.state.player.tilt < 0, 'body rolls when turning');
  steps(sim, 600, INPUT.right);
  const wall = sim.track.halfWidth + sim.track.footpath;
  assert.ok(Math.abs(sim.state.player.x) <= wall, 'never leaves the footpath');
});

test('steering needs speed: a stationary rickshaw does not slide', () => {
  const sim = startSim();
  clearRoad(sim);
  const x0 = sim.state.player.x;
  steps(sim, 60, { throttle: 0, brake: 0, steer: 1, handbrake: false });
  assert.ok(Math.abs(sim.state.player.x - x0) < 0.01);
});

test('countdown blocks driving until it finishes', () => {
  const sim = new AAR.GameSimulation({ seed: 1 });
  sim.start(AAR.locations.get('cg-road'), { countdown: 1 });
  steps(sim, 30, INPUT.gas);
  assert.equal(sim.state.player.speed, 0);
  assert.equal(sim.state.time, 0);
  steps(sim, 60, INPUT.gas);
  assert.ok(sim.state.player.speed > 0);
  assert.ok(sim.state.time > 0);
});

test('hitting a vehicle damages the player and grants brief invulnerability', () => {
  const sim = startSim();
  clearRoad(sim);
  const p = sim.state.player;
  p.speed = 20;
  placeVehicle(sim, { x: p.x, z: p.z + 4 });
  steps(sim, 20, INPUT.none);
  assert.ok(p.damage > 0, 'damage applied');
  assert.ok(p.invuln > 0, 'invulnerable after a crash');
  assert.equal(sim.state.crashes, 1, 'one crash, not one per frame');
  assert.ok(p.speed < 10, 'speed is lost in a crash');
});

test('a vehicle in another lane is not a collision', () => {
  const sim = startSim();
  clearRoad(sim);
  const p = sim.state.player;
  p.speed = 20;
  placeVehicle(sim, { x: p.x + 4, z: p.z + 4 });
  steps(sim, 30, INPUT.none);
  assert.equal(p.damage, 0);
  assert.equal(sim.state.crashes, 0);
});

test('enough damage ends the run as wrecked', () => {
  const sim = startSim();
  clearRoad(sim);
  const p = sim.state.player;
  p.damage = 99;
  p.speed = 25;
  placeVehicle(sim, { x: p.x, z: p.z + 4 });
  steps(sim, 20, INPUT.none);
  assert.equal(sim.state.phase, 'gameOver');
  assert.equal(sim.state.gameOverReason, 'wrecked');
});

test('shield smashes through traffic without damage', () => {
  const sim = startSim();
  clearRoad(sim);
  const p = sim.state.player;
  sim.state.effects.shield = 5;
  p.speed = 20;
  const v = placeVehicle(sim, { x: p.x, z: p.z + 4 });
  steps(sim, 20, INPUT.none);
  assert.equal(p.damage, 0);
  assert.equal(v.active, false);
  assert.ok(sim.state.score > 100);
});

test('coins add to the coin count and the score', () => {
  const sim = startSim();
  clearRoad(sim);
  const p = sim.state.player;
  p.speed = 10;
  const coin = sim.state.pickups[0];
  Object.assign(coin, { active: true, type: 'coin', x: p.x, z: p.z + 3 });
  steps(sim, 40, INPUT.none);
  assert.equal(sim.state.coins, 1);
  assert.equal(coin.active, false);
  assert.ok(sim.state.score >= 25);
});

test('fuel cans refill, power-ups start timed effects', () => {
  const sim = startSim();
  clearRoad(sim);
  const s = sim.state;
  s.player.fuel = 30;
  AAR.CollisionManager.collect(s, { type: 'fuel', x: 0, z: 0 }, sim.diff);
  assert.equal(s.player.fuel, 68);
  AAR.CollisionManager.collect(s, { type: 'boost', x: 0, z: 0 }, sim.diff);
  AAR.CollisionManager.collect(s, { type: 'shield', x: 0, z: 0 }, sim.diff);
  AAR.CollisionManager.collect(s, { type: 'multiplier', x: 0, z: 0 }, sim.diff);
  assert.ok(s.effects.boost > 0 && s.effects.shield > 0 && s.effects.multiplier > 0);
  assert.equal(s.multiplier, 2);
  steps(sim, 60 * 11, INPUT.none);
  assert.equal(s.effects.multiplier, 0);
  assert.equal(s.multiplier, 1);
});

test('boost raises the top speed', () => {
  const sim = startSim();
  clearRoad(sim);
  sim.state.player.fuel = 100;
  steps(sim, 400, INPUT.gas);
  const normalTop = sim.state.player.speed;
  sim.state.effects.boost = 4;
  sim.state.player.fuel = 100;
  steps(sim, 120, INPUT.gas);
  assert.ok(sim.state.player.speed > normalTop + 3);
});

test('fuel drains while driving and running dry ends the run', () => {
  const sim = startSim();
  clearRoad(sim);
  const p = sim.state.player;
  steps(sim, 120, INPUT.gas);
  assert.ok(p.fuel < 100);
  p.fuel = 0.05;
  steps(sim, 60 * 40, INPUT.gas);
  assert.equal(p.fuel, 0);
  assert.equal(sim.state.phase, 'gameOver');
  assert.equal(sim.state.gameOverReason, 'fuel');
});

test('score grows with distance and checkpoints raise the level', () => {
  const sim = startSim();
  clearRoad(sim);
  const s = sim.state;
  steps(sim, 300, INPUT.gas);
  assert.ok(s.score > 0);
  assert.ok(Math.abs(s.score - s.distance) < 1, 'one point per metre on medium');
  s.player.z = s.startZ + 999;
  s.player.fuel = 100;
  steps(sim, 60, INPUT.gas);
  assert.equal(s.level, 2);
  assert.equal(s.nextCheckpoint, 2000);
  assert.ok(s.events.some((e) => e.type === 'checkpoint'));
});

test('pause freezes the run and resume continues it', () => {
  const sim = startSim();
  clearRoad(sim);
  steps(sim, 60, INPUT.gas);
  const z = sim.state.player.z, t = sim.state.time;
  assert.equal(sim.pause(), true);
  assert.equal(sim.state.phase, 'paused');
  for (let i = 0; i < 30; i++) sim.update(1 / 60, INPUT.gas);
  steps(sim, 30, INPUT.gas);
  assert.equal(sim.state.player.z, z);
  assert.equal(sim.state.time, t);
  assert.equal(sim.resume(), true);
  steps(sim, 10, INPUT.gas);
  assert.ok(sim.state.player.z > z);
});

test('restart resets the run but keeps the location and options', () => {
  const sim = startSim('manek-chowk', { difficulty: 'hard' });
  clearRoad(sim);
  steps(sim, 200, INPUT.gas);
  sim.state.coins = 9;
  sim.gameOver('wrecked');
  sim.restart();
  const s = sim.state;
  assert.equal(s.phase, 'playing');
  assert.equal(s.coins, 0);
  assert.equal(s.score, 0);
  assert.equal(s.distance, 0);
  assert.equal(s.player.fuel, 100);
  assert.equal(s.locationId, 'manek-chowk');
  assert.equal(s.difficulty, 'hard');
});

test('update() uses fixed steps and never runs away after a long frame', () => {
  const sim = startSim();
  clearRoad(sim);
  let count = 0;
  const original = sim.step.bind(sim);
  sim.step = function (dt, input) { count++; return original(dt, input); };
  sim.update(5, INPUT.gas);
  assert.ok(count <= 6, 'steps are capped per frame, got ' + count);
  count = 0;
  sim.update(1 / 60, INPUT.gas);
  assert.ok(count <= 1);
});

test('traffic spawns ahead, keeps moving and is recycled from a fixed pool', () => {
  const sim = startSim('lal-darwaja');
  const s = sim.state;
  const poolSize = s.traffic.length;
  assert.ok(s.traffic.some((v) => v.active), 'road is populated at the start');
  for (let i = 0; i < 60 * 60; i++) {
    s.player.fuel = 100;
    s.player.damage = 0;
    sim.step(1 / 60, INPUT.gas);
    if (s.phase !== 'playing') break;
  }
  assert.equal(s.traffic.length, poolSize, 'pool does not grow');
  assert.equal(s.pickups.length, sim.pickups.size, 'pickup pool does not grow');
  const active = s.traffic.filter((v) => v.active);
  assert.ok(active.length > 0);
  active.forEach((v) => {
    assert.ok(v.z > s.player.z - 61 && v.z < s.player.z + 381, 'traffic stays near the player');
  });
});

test('difficulty changes traffic amount and damage', () => {
  const easy = startSim('cg-road', { difficulty: 'easy' });
  const hard = startSim('cg-road', { difficulty: 'hard' });
  assert.ok(hard.traffic.targetCount(hard.state, hard.location, hard.diff) >
    easy.traffic.targetCount(easy.state, easy.location, easy.diff));
  assert.ok(hard.diff.damage > easy.diff.damage);
});

test('engine upgrades raise top speed and acceleration', () => {
  const base = AAR.Tuning.forUpgrades({ engine: 0 });
  const tuned = AAR.Tuning.forUpgrades({ engine: 3 });
  assert.ok(tuned.maxSpeed > base.maxSpeed);
  assert.ok(tuned.accel > base.accel);
});

test('menu demo drives itself and never ends', () => {
  const sim = new AAR.GameSimulation({ seed: 3 });
  sim.startDemo(AAR.locations.get('riverfront'));
  for (let i = 0; i < 600; i++) sim.update(1 / 60, INPUT.none);
  assert.equal(sim.state.phase, 'menu');
  assert.ok(sim.state.player.z > 50);
  assert.equal(sim.state.score, 0);
});

test('a full unattended run always ends in a game over, never an error', () => {
  AAR.locations.all().forEach((loc) => {
    const sim = new AAR.GameSimulation({ seed: 7 });
    sim.start(loc, { countdown: 0, difficulty: 'hard' });
    let n = 0;
    while (sim.state.phase === 'playing' && n++ < 60 * 600) sim.step(1 / 60, INPUT.gas);
    assert.equal(sim.state.phase, 'gameOver', loc.id + ' should finish');
    const sum = sim.summary();
    assert.ok(Number.isFinite(sum.score) && sum.score >= 0);
    assert.ok(Number.isFinite(sim.state.player.x) && Number.isFinite(sim.state.player.z));
  });
});
