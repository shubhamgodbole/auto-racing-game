/*
 * Player vehicle physics in track space. Arcade handling: quick to respond,
 * with a little roll, pitch and road-curve pull for feel.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  var U = AAR.util;

  var NO_INPUT = { throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false };

  /**
   * Advance the player by dt seconds.
   * @param state  shared GameState
   * @param track  AAR.Track instance
   * @param input  { throttle 0..1, brake 0..1, steer -1..1, handbrake }
   * @param tuning AAR.Tuning values for this run
   */
  function step(state, track, input, dt, tuning) {
    var p = state.player;
    input = input || NO_INPUT;

    var boosting = state.effects.boost > 0;
    var maxSpeed = tuning.maxSpeed * (boosting ? tuning.boostFactor : 1);
    var hasFuel = p.fuel > 0;
    var throttle = hasFuel ? U.clamp(input.throttle || 0, 0, 1) : 0;
    var brake = U.clamp(input.brake || 0, 0, 1);
    var handbrake = !!input.handbrake;
    var before = p.speed;

    // Steering is smoothed so keyboard taps feel analogue.
    var steerTarget = U.clamp(input.steer || 0, -1, 1);
    p.steer += (steerTarget - p.steer) * Math.min(1, dt * (steerTarget === 0 ? 10 : 7));
    if (Math.abs(p.steer) < 0.001) p.steer = 0;

    // Longitudinal motion.
    if (throttle > 0) {
      if (p.speed < 0) {
        p.speed = Math.min(0, p.speed + tuning.brake * throttle * dt);
      } else if (p.speed < maxSpeed) {
        var ratio = p.speed / maxSpeed;
        p.speed += tuning.accel * throttle * (1 - ratio * ratio * 0.85) * dt;
      }
    }
    if (brake > 0) {
      if (p.speed > 0.4) {
        p.speed = Math.max(0, p.speed - tuning.brake * brake * dt);
      } else if (hasFuel) {
        p.speed = Math.max(-tuning.reverseSpeed, p.speed - 5 * brake * dt);
      }
    }
    if (boosting && hasFuel && p.speed < maxSpeed) {
      p.speed = Math.min(maxSpeed, p.speed + 16 * dt);
    }
    if (throttle === 0 && brake === 0) {
      // Rolling resistance and drag. With an empty tank the rickshaw slows
      // down faster, so a run that has run dry ends within a few seconds.
      p.speed = U.approach(p.speed, 0, (1.4 + (hasFuel ? 0 : 2.4) + 0.05 * Math.abs(p.speed)) * dt);
    }
    if (handbrake) p.speed = U.approach(p.speed, 0, 30 * dt);
    if (p.speed > maxSpeed) p.speed = Math.max(maxSpeed, p.speed - 9 * dt);

    // Off the carriageway: the footpath slows the rickshaw down.
    var roadLimit = track.halfWidth - AAR.PLAYER.width * 0.35;
    p.offroad = Math.abs(p.x) > roadLimit;
    if (p.offroad && p.speed > 9) p.speed = Math.max(9, p.speed - 18 * dt);

    // Lateral motion: steering authority needs some forward speed.
    var abs = Math.abs(p.speed);
    var authority = U.clamp(abs / 6, 0, 1) * (p.speed < 0 ? -1 : 1);
    var lateral = p.steer * tuning.steerSpeed * authority * (handbrake ? 1.25 : 1);
    // The road curving away underneath pulls the vehicle to the outside.
    lateral -= track.curvature(p.z) * p.speed * abs * tuning.centrifugal;
    p.x += lateral * dt;

    var wall = track.halfWidth + track.footpath - AAR.PLAYER.width * 0.5 - 0.15;
    if (p.x > wall || p.x < -wall) {
      p.x = U.clamp(p.x, -wall, wall);
      if (abs > 4) {
        p.speed *= Math.max(0, 1 - 2.2 * dt);
        state.shake = Math.max(state.shake, 0.25);
        if (!p._scrapeCd || p._scrapeCd <= 0) {
          state.events.push({ type: 'scrape' });
          p._scrapeCd = 0.35;
        }
      }
    }
    if (p._scrapeCd > 0) p._scrapeCd -= dt;

    p.z += p.speed * dt;

    // Cosmetic values shared by every renderer.
    var speedRatio = U.clamp(abs / tuning.maxSpeed, 0, 1.4);
    var accel = dt > 0 ? (p.speed - before) / dt : 0;
    p.tilt = U.damp(p.tilt, -p.steer * Math.min(1, speedRatio * 1.4) * 0.15, 9, dt);
    p.pitch = U.damp(p.pitch, U.clamp(-accel * 0.0035, -0.07, 0.07), 7, dt);
    p.wheelSpin = (p.wheelSpin + p.speed * dt / 0.26) % (Math.PI * 200);
    p.throttle = throttle;
    p.braking = brake > 0 && before > 0.4;
    p.handbrake = handbrake;
  }

  AAR.Physics = { step: step, NO_INPUT: NO_INPUT };
})(typeof window !== 'undefined' ? window : globalThis);
