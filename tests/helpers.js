/*
 * Loads the same plain-script game files the browser uses. Each file
 * attaches to globalThis.AAR, so requiring them in order is all it takes.
 */
'use strict';

const path = require('node:path');

const FILES = [
  'js/core/util.js',
  'js/locations/registry.js',
  'js/locations/CGRoad.js',
  'js/locations/ManekChowk.js',
  'js/locations/LawGarden.js',
  'js/locations/SGHighway.js',
  'js/locations/Riverfront.js',
  'js/locations/Kankaria.js',
  'js/locations/LalDarwaja.js',
  'js/locations/ScienceCity.js',
  'js/locations/EllisBridge.js',
  'js/locations/Bopal.js',
  'js/game/GameState.js',
  'js/game/Track.js',
  'js/game/Physics.js',
  'js/game/Scoring.js',
  'js/game/TrafficManager.js',
  'js/game/PickupManager.js',
  'js/game/CollisionManager.js',
  'js/game/GameSimulation.js',
  'js/game/GameLoop.js',
  'js/render/RendererManager.js'
];

function load() {
  if (!globalThis.AAR || !globalThis.AAR.GameSimulation) {
    for (const file of FILES) require(path.join(__dirname, '..', file));
  }
  return globalThis.AAR;
}

const INPUT = {
  none: { throttle: 0, brake: 0, steer: 0, handbrake: false },
  gas: { throttle: 1, brake: 0, steer: 0, handbrake: false },
  brake: { throttle: 0, brake: 1, steer: 0, handbrake: false },
  left: { throttle: 1, brake: 0, steer: -1, handbrake: false },
  right: { throttle: 1, brake: 0, steer: 1, handbrake: false },
  handbrake: { throttle: 0, brake: 0, steer: 0, handbrake: true }
};

/** A running simulation with the countdown skipped. */
function startSim(locationId, options) {
  const AAR = load();
  const sim = new AAR.GameSimulation({ seed: 42 });
  sim.start(AAR.locations.get(locationId || 'science-city'), Object.assign({ countdown: 0 }, options));
  return sim;
}

function steps(sim, n, input) {
  for (let i = 0; i < n; i++) sim.step(AAR_STEP(), input);
}
function AAR_STEP() { return globalThis.AAR.GameSimulation.STEP; }

/** Remove all traffic and pickups so a test controls exactly what is on the road. */
function clearRoad(sim) {
  sim.state.traffic.forEach((v) => { v.active = false; });
  sim.state.pickups.forEach((p) => { p.active = false; });
  sim.traffic.update = function () {};
  sim.pickups.update = function () {};
}

module.exports = { load, INPUT, startSim, steps, clearRoad };
