/*
 * Collisions between the player and traffic, obstacles and pickups.
 * Everything is an axis-aligned box in track space, and only objects close
 * to the player along the road are tested.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  var U = AAR.util;
  var Scoring = AAR.Scoring;

  function check(state, track, diff) {
    var p = state.player, P = AAR.PLAYER;
    var list = state.traffic, i, v;
    var shield = state.effects.shield > 0;

    for (i = 0; i < list.length; i++) {
      v = list[i];
      if (!v.active) continue;
      var dz = v.z - p.z;
      if (dz > 14 || dz < -14) continue;

      var dx = v.x - p.x;
      var reachZ = (v.l + P.length) / 2;
      var reachX = (v.w + P.width) / 2 * 0.92;
      var overlap = Math.abs(dz) < reachZ && Math.abs(dx) < reachX;

      if (overlap) {
        if (shield) {
          v.active = false;
          Scoring.add(state, 150, diff);
          state.shake = Math.max(state.shake, 0.4);
          state.events.push({ type: 'smash', kind: v.kind, x: v.x, z: v.z });
        } else if (v.soft) {
          // Cones get knocked away: a small penalty, no crash.
          v.active = false;
          p.speed *= 0.85;
          p.damage += 3 * diff.damage;
          state.shake = Math.max(state.shake, 0.3);
          state.events.push({ type: 'bump', kind: v.kind, x: v.x, z: v.z });
        } else if (p.invuln <= 0) {
          var rel = v.dir > 0 ? Math.max(0, p.speed - v.speed)
            : v.dir < 0 ? Math.abs(p.speed) + v.speed
            : Math.abs(p.speed);
          var dmg = U.clamp(8 + rel * 1.15, 8, 42) * diff.damage;
          p.damage = Math.min(100, p.damage + dmg);
          p.invuln = 1.6;
          if (v.dir > 0) {
            p.speed = Math.min(p.speed * 0.35, Math.max(0, v.speed * 0.7));
            v.speed += 3;
          } else {
            p.speed = v.dir < 0 ? -1.5 : Math.min(p.speed, 0) - 1;
            if (v.dir < 0) v.speed *= 0.4;
          }
          p.x += (dx > 0 ? -1 : 1) * 0.5;
          v.hit = true;
          v.passed = true;
          state.crashes++;
          state.shake = 1;
          state.events.push({ type: 'crash', kind: v.kind, severity: dmg / 42, x: v.x, z: v.z });
        }
        continue;
      }

      // Near miss: squeezing past a moving vehicle at speed.
      if (!v.passed && !v.fixed) {
        var passedNow = v.dir > 0 ? (p.z - v.z > reachZ) : (v.z - p.z < -reachZ);
        if (passedNow) {
          v.passed = true;
          if (!v.hit && Math.abs(dx) < reachX + 0.9 && p.speed > 15 && p.invuln <= 0) {
            state.nearMisses++;
            Scoring.add(state, 100, diff);
            state.events.push({ type: 'nearMiss', points: Math.round(100 * state.multiplier * diff.score) });
          }
        }
      }
    }

    // Pickups.
    var pickups = state.pickups;
    for (i = 0; i < pickups.length; i++) {
      var it = pickups[i];
      if (!it.active) continue;
      var pz = it.z - p.z;
      if (pz > 3 || pz < -3) continue;
      if (Math.abs(pz) < 1.9 && Math.abs(it.x - p.x) < 1.35) {
        it.active = false;
        collect(state, it, diff);
      }
    }
  }

  function collect(state, it, diff) {
    var p = state.player;
    switch (it.type) {
      case 'coin':
        state.coins++;
        Scoring.add(state, 25, diff);
        break;
      case 'fuel':
        p.fuel = Math.min(100, p.fuel + 38);
        if (p.fuel > 25) state.lowFuelWarned = false;
        break;
      case 'boost':
        state.effects.boost = 4.5;
        break;
      case 'shield':
        state.effects.shield = 7;
        break;
      case 'multiplier':
        state.effects.multiplier = 10;
        state.multiplier = 2;
        break;
    }
    state.events.push({ type: 'pickup', kind: it.type, x: it.x, z: it.z });
  }

  AAR.CollisionManager = { check: check, collect: collect };
})(typeof window !== 'undefined' ? window : globalThis);
