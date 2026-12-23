/*
 * GameSimulation: the single owner of gameplay. It advances the shared
 * GameState with a fixed time step and knows nothing about rendering, so
 * the WebGL, Canvas 2D and HTML/CSS renderers all show the same game.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  var U = AAR.util;

  var STEP = 1 / 60;
  var MAX_STEPS = 6;
  var DEMO_SPEED = 11;

  function GameSimulation(opts) {
    opts = opts || {};
    this.state = AAR.GameState.create();
    this.rng = U.mulberry32(opts.seed || 20261222);
    this.traffic = new AAR.TrafficManager(opts.trafficPool);
    this.pickups = new AAR.PickupManager(opts.pickupPool);
    this.location = null;
    this.track = null;
    this.diff = AAR.Difficulty.medium;
    this.tuning = AAR.Tuning.forUpgrades(null);
    this.lastOptions = {};
    this.acc = 0;
    this.traffic.reset(this.state);
    this.pickups.reset(this.state);
  }

  GameSimulation.STEP = STEP;

  GameSimulation.prototype._setLocation = function (location) {
    if (!location) throw new Error('A location is required');
    if (this.location !== location || !this.track) {
      this.location = location;
      this.track = AAR.Track.create(location);
    }
  };

  /** Menu background: the rickshaw cruises through the chosen location on its own. */
  GameSimulation.prototype.startDemo = function (location) {
    var s = this.state;
    this._setLocation(location);
    AAR.GameState.resetRun(s);
    s.phase = 'menu';
    s.locationId = location.id;
    s.player.speed = DEMO_SPEED;
    this.traffic.reset(s);
    this.pickups.reset(s);
    this.acc = 0;
  };

  /**
   * Start a run.
   * options: { difficulty, upgrades: { engine }, countdown (seconds, default 3) }
   */
  GameSimulation.prototype.start = function (location, options) {
    var s = this.state;
    options = options || {};
    this._setLocation(location);
    this.lastOptions = options;
    this.diff = AAR.Difficulty[options.difficulty] || AAR.Difficulty.medium;
    this.tuning = AAR.Tuning.forUpgrades(options.upgrades);

    AAR.GameState.resetRun(s);
    s.phase = 'playing';
    s.locationId = location.id;
    s.difficulty = this.diff.id;
    s.countdown = options.countdown != null ? options.countdown : 3;
    s.player.x = this.track.laneCenter(this.track.lanesFor(1)[0]);
    s.startZ = s.player.z;

    this.traffic.reset(s);
    this.pickups.reset(s);
    this.traffic.populate(s, this.track, location, this.rng, this.diff);
    this.acc = 0;
    s.events.push({ type: 'start' });
  };

  GameSimulation.prototype.restart = function () {
    if (this.location) this.start(this.location, this.lastOptions);
  };

  GameSimulation.prototype.pause = function (reason) {
    var s = this.state;
    if (s.phase !== 'playing') return false;
    s.phase = 'paused';
    s.pauseReason = reason || 'user';
    s.lerp = 0;
    s.events.push({ type: 'pause' });
    return true;
  };

  GameSimulation.prototype.resume = function () {
    var s = this.state;
    if (s.phase !== 'paused') return false;
    s.phase = 'playing';
    s.pauseReason = null;
    this.acc = 0;
    s.events.push({ type: 'resume' });
    return true;
  };

  GameSimulation.prototype.togglePause = function () {
    return this.state.phase === 'paused' ? this.resume() : this.pause('user');
  };

  GameSimulation.prototype.gameOver = function (reason) {
    var s = this.state;
    if (s.phase !== 'playing') return;
    s.phase = 'gameOver';
    s.gameOverReason = reason;
    s.lerp = 0;
    s.events.push({ type: 'gameOver', reason: reason });
  };

  GameSimulation.prototype.summary = function () {
    return AAR.Scoring.summary(this.state, this.location);
  };

  /**
   * Advance by real elapsed time using fixed steps. Call once per frame
   * from the single game loop.
   */
  GameSimulation.prototype.update = function (dt, input) {
    var s = this.state;
    if (!this.track || (s.phase !== 'playing' && s.phase !== 'menu')) {
      s.lerp = 0;
      return 0;
    }
    if (dt > 0.25) dt = 0.25;
    this.acc += dt;
    var n = 0;
    while (this.acc >= STEP && n < MAX_STEPS) {
      this.step(STEP, input);
      this.acc -= STEP;
      n++;
      if (s.phase !== 'playing' && s.phase !== 'menu') break;
    }
    if (n === MAX_STEPS || (s.phase !== 'playing' && s.phase !== 'menu')) this.acc = 0;
    s.lerp = this.acc;
    return this.acc / STEP;
  };

  /** One fixed simulation step. Tests call this directly. */
  GameSimulation.prototype.step = function (dt, input) {
    var s = this.state, p = s.player, track = this.track;
    input = input || AAR.Physics.NO_INPUT;

    if (s.phase === 'menu') {
      s.clock += dt;
      p.speed = DEMO_SPEED;
      p.z += p.speed * dt;
      p.x = U.damp(p.x, Math.sin(s.clock * 0.35) * track.laneWidth * 0.45, 2, dt);
      p.steer = U.damp(p.steer, Math.cos(s.clock * 0.35) * 0.35, 4, dt);
      p.tilt = -p.steer * 0.08;
      p.wheelSpin = (p.wheelSpin + p.speed * dt / 0.26) % (Math.PI * 200);
      return;
    }
    if (s.phase !== 'playing') return;

    s.clock += dt;

    if (s.countdown > 0) {
      var before = Math.ceil(s.countdown);
      s.countdown -= dt;
      if (s.countdown <= 0) {
        s.countdown = 0;
        s.events.push({ type: 'go' });
      } else if (Math.ceil(s.countdown) !== before) {
        s.events.push({ type: 'count', value: Math.ceil(s.countdown) });
      }
      return;
    }

    s.time += dt;

    // Timed effects.
    var fx = s.effects;
    if (fx.boost > 0) fx.boost = Math.max(0, fx.boost - dt);
    if (fx.shield > 0) fx.shield = Math.max(0, fx.shield - dt);
    if (fx.multiplier > 0) fx.multiplier = Math.max(0, fx.multiplier - dt);
    s.multiplier = fx.multiplier > 0 ? 2 : 1;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 2.2);

    AAR.Physics.step(s, track, input, dt, this.tuning);

    // Fuel: faster driving burns more.
    var speedRatio = U.clamp(Math.abs(p.speed) / this.tuning.maxSpeed, 0, 1.5);
    if (p.fuel > 0) {
      p.fuel -= (0.5 + 1.45 * speedRatio + (fx.boost > 0 ? 0.5 : 0)) * this.diff.fuel * dt;
      if (p.fuel <= 0) {
        p.fuel = 0;
        s.events.push({ type: 'fuelEmpty' });
      } else if (p.fuel < 20 && !s.lowFuelWarned) {
        s.lowFuelWarned = true;
        s.events.push({ type: 'lowFuel' });
      }
    }

    // Distance, score and checkpoints.
    var travelled = p.z - s.startZ;
    if (travelled > s.distance) {
      AAR.Scoring.addDistance(s, travelled - s.distance, this.diff);
      s.distance = travelled;
    }
    if (s.distance >= s.nextCheckpoint) {
      s.level++;
      s.nextCheckpoint += s.checkpointEvery;
      var bonus = AAR.Scoring.checkpointBonus(s.level);
      AAR.Scoring.add(s, bonus, this.diff);
      p.fuel = Math.min(100, p.fuel + 10);
      s.events.push({ type: 'checkpoint', level: s.level, bonus: Math.round(bonus * s.multiplier * this.diff.score) });
    }
    if (p.speed > s.maxSpeed) s.maxSpeed = p.speed;

    this.traffic.update(s, track, this.location, dt, this.rng, this.diff);
    this.pickups.update(s, track, dt, this.rng);
    AAR.CollisionManager.check(s, track, this.diff);

    // Game-over conditions.
    if (p.damage >= 100) {
      p.damage = 100;
      this.gameOver('wrecked');
    } else if (p.fuel <= 0 && Math.abs(p.speed) < 0.8) {
      this.gameOver('fuel');
    }
  };

  AAR.GameSimulation = GameSimulation;
})(typeof window !== 'undefined' ? window : globalThis);
