/*
 * Pickups: coins, fuel cans and power-ups, placed ahead of the player in
 * small patterns. Pooled inside state.pickups.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};

  var TYPES = {
    coin:       { label: 'Coin' },
    fuel:       { label: 'Fuel' },
    boost:      { label: 'Nitro boost' },
    shield:     { label: 'Shield' },
    multiplier: { label: 'Score x2' }
  };

  function PickupManager(size) {
    this.size = size || 56;
    this.nextZ = 0;
    this.nextFuelZ = 0;
  }

  PickupManager.prototype.reset = function (state) {
    var list = state.pickups;
    for (var i = 0; i < this.size; i++) {
      if (!list[i]) list[i] = { id: i, active: false, type: 'coin', lane: 0, x: 0, z: 0 };
      list[i].active = false;
    }
    list.length = this.size;
    this.nextZ = state.player.z + 70;
    this.nextFuelZ = state.player.z + 380;
  };

  PickupManager.prototype.place = function (state, track, type, lane, z, xOffset) {
    var list = state.pickups;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.active) continue;
      it.active = true;
      it.type = type;
      it.lane = lane;
      it.x = track.laneCenter(lane) + (xOffset || 0);
      it.z = z;
      return it;
    }
    return null;
  };

  /** Pick a lane, favouring lanes that travel with the player. */
  PickupManager.prototype.pickLane = function (track, rng) {
    var own = track.lanesFor(1);
    if (track.oncoming && rng() < 0.25) {
      var other = track.lanesFor(-1);
      if (other.length) return other[Math.floor(rng() * other.length)];
    }
    return own[Math.floor(rng() * own.length)];
  };

  PickupManager.prototype.spawnPattern = function (state, track, rng, z) {
    var lane = this.pickLane(track, rng);

    if (z >= this.nextFuelZ) {
      this.place(state, track, 'fuel', lane, z);
      this.nextFuelZ = z + 400 + rng() * 160 + Math.min(260, (state.level - 1) * 30);
      return;
    }

    var r = rng();
    if (r < 0.7) {
      var n = 5 + Math.floor(rng() * 4);
      var slalom = rng() < 0.3;
      for (var i = 0; i < n; i++) {
        var l = lane;
        if (slalom && i >= n / 2) {
          var alt = lane + (lane > 0 ? -1 : 1);
          if (alt >= 0 && alt < track.lanes) l = alt;
        }
        this.place(state, track, 'coin', l, z + i * 5);
      }
    } else if (r < 0.8) {
      this.place(state, track, 'boost', lane, z);
    } else if (r < 0.89) {
      this.place(state, track, 'multiplier', lane, z);
    } else if (r < 0.96) {
      this.place(state, track, 'shield', lane, z);
    } else {
      this.place(state, track, 'fuel', lane, z);
    }
  };

  PickupManager.prototype.update = function (state, track, dt, rng) {
    var p = state.player, list = state.pickups;
    var guard = 0;
    while (this.nextZ < p.z + 250 && guard++ < 8) {
      this.spawnPattern(state, track, rng, this.nextZ);
      this.nextZ += 55 + rng() * 70;
    }
    for (var i = 0; i < list.length; i++) {
      if (list[i].active && list[i].z < p.z - 25) list[i].active = false;
    }
  };

  AAR.PickupManager = PickupManager;
  AAR.PickupTypes = TYPES;
})(typeof window !== 'undefined' ? window : globalThis);
