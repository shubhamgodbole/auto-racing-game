/*
 * Shared game state: plain data only. The simulation writes it, every
 * renderer and the UI read it. Nothing in here touches the DOM.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};

  /** Player rickshaw footprint in metres (used by physics and collisions). */
  var PLAYER = { width: 1.3, length: 2.7, height: 1.75 };

  var DIFFICULTY = {
    easy:   { id: 'easy',   label: 'Easy',   traffic: 0.7,  damage: 0.65, fuel: 0.8, score: 0.8 },
    medium: { id: 'medium', label: 'Medium', traffic: 1.0,  damage: 1.0,  fuel: 1.0, score: 1.0 },
    hard:   { id: 'hard',   label: 'Hard',   traffic: 1.35, damage: 1.35, fuel: 1.2, score: 1.5 }
  };

  var BASE_TUNING = {
    maxSpeed: 28,        // m/s, about 100 km/h
    accel: 9.5,          // m/s^2 at standstill
    brake: 26,           // m/s^2
    reverseSpeed: 6,     // m/s
    steerSpeed: 8.5,     // lateral m/s at full lock
    boostFactor: 1.45,
    centrifugal: 0.3
  };

  /** Engine upgrade level (0-3) bought in the garage changes the tuning. */
  function tuningFor(upgrades) {
    var level = (upgrades && upgrades.engine) || 0;
    var t = {};
    for (var k in BASE_TUNING) t[k] = BASE_TUNING[k];
    t.maxSpeed = BASE_TUNING.maxSpeed * (1 + 0.06 * level);
    t.accel = BASE_TUNING.accel * (1 + 0.1 * level);
    return t;
  }

  function createPlayer() {
    return {
      x: 0,              // lateral offset from the road centre (m, + is right)
      z: 0,              // distance along the road (m)
      speed: 0,          // m/s, negative when reversing
      steer: 0,          // smoothed steering input, -1..1
      tilt: 0,           // body roll (rad)
      pitch: 0,          // body pitch from accelerating / braking (rad)
      wheelSpin: 0,      // wheel rotation (rad)
      throttle: 0,
      braking: false,
      handbrake: false,
      offroad: false,
      fuel: 100,
      damage: 0,
      invuln: 0          // seconds of post-crash invulnerability left
    };
  }

  function create() {
    return {
      phase: 'menu',     // menu | playing | paused | gameOver
      pauseReason: null, // 'user' | 'graphics' | 'hidden'
      locationId: null,
      difficulty: 'medium',
      clock: 0,          // animation clock, advances whenever the sim steps
      time: 0,           // seconds survived in the current run
      countdown: 0,      // seconds until the run starts
      lerp: 0,           // seconds since the last fixed step (for smooth rendering)
      startZ: 0,
      player: createPlayer(),
      traffic: [],       // pooled vehicles and obstacles, see TrafficManager
      pickups: [],       // pooled pickups, see PickupManager
      score: 0,
      coins: 0,
      distance: 0,
      level: 1,
      nextCheckpoint: 1000,
      checkpointEvery: 1000,
      multiplier: 1,
      effects: { boost: 0, shield: 0, multiplier: 0 },
      nearMisses: 0,
      crashes: 0,
      maxSpeed: 0,
      shake: 0,
      lowFuelWarned: false,
      gameOverReason: null,
      events: []         // transient events for audio / UI / particles
    };
  }

  /** Reset run-specific values while keeping the pooled arrays. */
  function resetRun(state) {
    var fresh = create();
    var traffic = state.traffic, pickups = state.pickups, events = state.events;
    for (var k in fresh) state[k] = fresh[k];
    state.traffic = traffic;
    state.pickups = pickups;
    state.events = events;
    events.length = 0;
    return state;
  }

  AAR.GameState = { create: create, resetRun: resetRun, createPlayer: createPlayer };
  AAR.PLAYER = PLAYER;
  AAR.Difficulty = DIFFICULTY;
  AAR.Tuning = { base: BASE_TUNING, forUpgrades: tuningFor };
})(typeof window !== 'undefined' ? window : globalThis);
