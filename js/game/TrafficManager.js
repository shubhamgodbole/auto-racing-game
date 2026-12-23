/*
 * Traffic and road obstacles. Vehicles live in a fixed pool inside
 * state.traffic and are recycled, so long runs never allocate.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  var U = AAR.util;

  /** Footprints in metres. `speed` scales the location's cruise speed. */
  var KINDS = {
    car:     { w: 1.7,  l: 4.0, h: 1.5,  speed: 1.0 },
    bus:     { w: 2.5,  l: 9.5, h: 3.1,  speed: 0.8 },
    truck:   { w: 2.4,  l: 7.2, h: 3.0,  speed: 0.75 },
    bike:    { w: 0.8,  l: 2.0, h: 1.6,  speed: 1.1 },
    scooter: { w: 0.8,  l: 1.8, h: 1.5,  speed: 0.9 },
    auto:    { w: 1.35, l: 2.7, h: 1.75, speed: 0.85 },
    barrier: { w: 2.2,  l: 0.6, h: 1.1,  fixed: true },
    cow:     { w: 1.0,  l: 2.0, h: 1.5,  fixed: true },
    cone:    { w: 0.5,  l: 0.5, h: 0.7,  fixed: true, soft: true }
  };

  function blank(id) {
    return {
      id: id, active: false, kind: 'car', fixed: false, soft: false,
      lane: 0, dir: 1, x: 0, z: 0, speed: 0, cruise: 0,
      w: 1.7, l: 4, h: 1.5, variant: 0, laneOffset: 0,
      indicator: 0, indTimer: 0, changeCd: 0, hornCd: 0, braking: false,
      passed: false, hit: false
    };
  }

  function TrafficManager(size) {
    this.size = size || 36;
    this.spawnTimer = 0;
  }

  TrafficManager.prototype.reset = function (state) {
    var list = state.traffic;
    for (var i = 0; i < this.size; i++) {
      if (!list[i]) list[i] = blank(i);
      list[i].active = false;
    }
    list.length = this.size;
    this.spawnTimer = 0;
  };

  TrafficManager.prototype.targetCount = function (state, loc, diff) {
    var ramp = Math.min(1.8, 1 + 0.1 * (state.level - 1));
    var n = Math.round(loc.traffic.density * 16 * diff.traffic * ramp);
    return U.clamp(n, 2, this.size - 4);
  };

  TrafficManager.prototype.count = function (state) {
    var n = 0, list = state.traffic;
    for (var i = 0; i < list.length; i++) if (list[i].active) n++;
    return n;
  };

  /** Fill the road ahead at the start of a run. */
  TrafficManager.prototype.populate = function (state, track, loc, rng, diff) {
    var target = this.targetCount(state, loc, diff);
    var tries = target * 4;
    while (tries-- > 0 && this.count(state) < target) {
      this.spawn(state, track, loc, rng, 70, 300);
    }
  };

  /** Try to place one vehicle or obstacle between zMin and zMax ahead of the player. */
  TrafficManager.prototype.spawn = function (state, track, loc, rng, zMin, zMax) {
    var list = state.traffic, v = null, i;
    for (i = 0; i < list.length; i++) if (!list[i].active) { v = list[i]; break; }
    if (!v) return null;

    var cfg = loc.traffic;
    var lane = Math.floor(rng() * track.lanes);
    var dir = track.laneDir(lane);
    var obstacle = cfg.obstacles && rng() < (cfg.obstacleShare || 0);
    var kind = obstacle ? U.weightedPick(cfg.obstacles, rng()) : U.weightedPick(cfg.mix, rng());
    var k = KINDS[kind];
    if (!k) return null;
    var z = state.player.z + zMin + rng() * (zMax - zMin);

    // Keep a gap in the same lane, and never wall off the whole road.
    var near = 0;
    for (i = 0; i < list.length; i++) {
      var o = list[i];
      if (!o.active) continue;
      var dz = Math.abs(o.z - z);
      if (o.lane === lane && dz < (o.l + k.l) / 2 + 22) return null;
      if (dz < 20) near++;
    }
    if (near >= track.lanes - 1) return null;

    v.active = true;
    v.kind = kind;
    v.fixed = !!k.fixed;
    v.soft = !!k.soft;
    v.lane = lane;
    v.dir = v.fixed ? 0 : dir;
    v.w = k.w; v.l = k.l; v.h = k.h;
    v.variant = Math.floor(rng() * 8);
    v.laneOffset = (k.w < 1 && !v.fixed) ? (rng() - 0.5) * (track.laneWidth - 1.4) : 0;
    if (kind === 'cone') v.laneOffset = (rng() - 0.5) * (track.laneWidth - 1);
    v.x = track.laneCenter(lane) + v.laneOffset;
    v.z = z;
    v.cruise = v.fixed ? 0 : U.lerp(cfg.speedRange[0], cfg.speedRange[1], rng()) * k.speed;
    v.speed = v.cruise;
    v.indicator = 0; v.indTimer = 0;
    v.changeCd = 2 + rng() * 4;
    v.hornCd = 1 + rng() * 3;
    v.braking = false;
    v.passed = false;
    v.hit = false;
    return v;
  };

  TrafficManager.prototype.update = function (state, track, loc, dt, rng, diff) {
    var list = state.traffic, p = state.player, i, j, v, o;
    var P = AAR.PLAYER;

    // Spawning.
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 0.18;
      if (this.count(state) < this.targetCount(state, loc, diff)) {
        this.spawn(state, track, loc, rng, 190, 300);
      }
    }

    for (i = 0; i < list.length; i++) {
      v = list[i];
      if (!v.active) continue;

      if (v.z < p.z - 60 || v.z > p.z + 380) { v.active = false; continue; }
      if (v.fixed) continue;

      // Find the nearest thing ahead in this lane (in the vehicle's own direction).
      var gap = Infinity, leadSpeed = v.cruise, leadIsPlayer = false, g;
      for (j = 0; j < list.length; j++) {
        o = list[j];
        if (!o.active || o === v || o.lane !== v.lane) continue;
        g = (o.z - v.z) * v.dir - (o.l + v.l) / 2;
        if (g > -1 && g < gap) { gap = g; leadSpeed = o.dir === v.dir ? o.speed : 0; leadIsPlayer = false; }
      }
      if (p.invuln <= 0 && Math.abs(p.x - v.x) < (v.w + P.width) / 2 + 0.25) {
        g = (p.z - v.z) * v.dir - (P.length + v.l) / 2;
        if (g > -1 && g < gap) { gap = g; leadSpeed = Math.max(0, p.speed * v.dir); leadIsPlayer = true; }
      }

      var target = v.cruise;
      var safe = 5 + v.speed * 0.9;
      if (gap < safe) {
        target = Math.min(target, gap < 2.5 ? 0 : Math.max(0, leadSpeed - 0.5));
        if (leadIsPlayer && gap < 9 && v.hornCd <= 0) {
          state.events.push({ type: 'trafficHorn', kind: v.kind });
          v.hornCd = 2.5 + rng() * 3;
        }
      }
      v.braking = target < v.speed - 0.5;
      v.speed = U.approach(v.speed, target, (target < v.speed ? 11 : 3) * dt);
      if (v.hornCd > 0) v.hornCd -= dt;

      // Lane changes when stuck behind something slower.
      if (v.changeCd > 0) v.changeCd -= dt;
      if (gap < safe && target < v.cruise * 0.7 && v.changeCd <= 0) {
        v.changeCd = 3 + rng() * 3;
        var step = rng() < 0.5 ? -1 : 1;
        for (var t = 0; t < 2; t++, step = -step) {
          var cand = v.lane + step;
          if (cand < 0 || cand >= track.lanes || track.laneDir(cand) !== v.dir) continue;
          var free = true;
          for (j = 0; j < list.length && free; j++) {
            o = list[j];
            if (o.active && o !== v && o.lane === cand && Math.abs(o.z - v.z) < (o.l + v.l) / 2 + 9) free = false;
          }
          if (free && track.laneAt(p.x) === cand && Math.abs(p.z - v.z) < 16) free = false;
          if (free) {
            v.lane = cand;
            v.indicator = step;
            v.indTimer = 1.8;
            break;
          }
        }
      }
      if (v.indTimer > 0) { v.indTimer -= dt; if (v.indTimer <= 0) v.indicator = 0; }

      v.x = U.approach(v.x, track.laneCenter(v.lane) + v.laneOffset, 2.6 * dt);
      v.z += v.dir * v.speed * dt;
    }
  };

  AAR.TrafficManager = TrafficManager;
  AAR.VehicleKinds = KINDS;
})(typeof window !== 'undefined' ? window : globalThis);
