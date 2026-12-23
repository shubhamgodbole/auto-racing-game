/*
 * Track: the road expressed in "track space".
 *   z      = distance along the road (m)
 *   offset = lateral distance from the road centre (m, + is right)
 * World position of a point is (centerX(z) + offset, height(z), z).
 * The road is endless and fully deterministic for a location, so the
 * simulation and all three renderers see exactly the same road, scenery
 * and landmarks.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  var U = AAR.util;

  var SLOT = 10;            // metres of road per scenery slot
  var TWO_PI = Math.PI * 2;

  function mod(n, m) { return ((n % m) + m) % m; }

  function Track(location) {
    var road = location.road;
    var rng = U.mulberry32((location.seed | 0) * 7919 + 13);
    var c = road.curviness || 0;
    var h = road.hills || 0;

    this.location = location;
    this.seed = location.seed | 0;
    this.lanes = road.lanes;
    this.width = road.width;
    this.halfWidth = road.width / 2;
    this.laneWidth = road.width / road.lanes;
    this.footpath = road.footpath || 3;
    this.oncoming = !!road.oncoming;
    this.slot = SLOT;

    this._curves = [
      { a: 30 * c, k: TWO_PI / 600, p: rng() * TWO_PI },
      { a: 10 * c, k: TWO_PI / 240, p: rng() * TWO_PI },
      { a: 3 * c,  k: TWO_PI / 110, p: rng() * TWO_PI }
    ];
    this._hills = [
      { a: 7 * h,   k: TWO_PI / 420, p: rng() * TWO_PI },
      { a: 2.5 * h, k: TWO_PI / 170, p: rng() * TWO_PI }
    ];

    var sc = location.scenery || {};
    this._rules = {
      back: { '-1': sideRules(sc.back, 'left'), '1': sideRules(sc.back, 'right') },
      front: { '-1': sideRules(sc.front, 'left'), '1': sideRules(sc.front, 'right') }
    };
    this._streetlightEvery = sc.streetlightEvery || 0;
    this._signalEvery = sc.signalEvery || 0;
    this._billboardEvery = sc.billboardEvery || 0;

    this._landmarks = location.landmarks || [];
    this.landmarkSpacing = location.landmarkSpacing || 400;
    this.landmarkFirst = Math.min(260, this.landmarkSpacing);
    this._landmarkCache = {};
    this._cache = new Map();
  }

  function sideRules(rules, sideName) {
    var out = [];
    if (!rules) return out;
    for (var i = 0; i < rules.length; i++) {
      if (!rules[i].side || rules[i].side === 'both' || rules[i].side === sideName) out.push(rules[i]);
    }
    return out;
  }

  function sumWaves(waves, z) {
    var s = 0;
    for (var i = 0; i < waves.length; i++) {
      var w = waves[i];
      s += w.a * (Math.sin(w.k * z + w.p) - Math.sin(w.p));
    }
    return s;
  }

  /** The first stretch is straight and flat so every run starts calmly. */
  function ramp(z) { return U.smoothstep(40, 240, z); }

  Track.prototype.centerX = function (z) { return (ramp(z) * sumWaves(this._curves, z)) || 0; };
  Track.prototype.height = function (z) { return (ramp(z) * sumWaves(this._hills, z)) || 0; };
  /** Sideways slope of the road centre line (dx/dz). */
  Track.prototype.slope = function (z) { return (this.centerX(z + 1) - this.centerX(z - 1)) * 0.5; };
  /** Second derivative of the centre line; sign gives the turn direction. */
  Track.prototype.curvature = function (z) { return this.centerX(z + 1) - 2 * this.centerX(z) + this.centerX(z - 1); };
  Track.prototype.grade = function (z) { return (this.height(z + 1) - this.height(z - 1)) * 0.5; };

  Track.prototype.laneCenter = function (lane) { return -this.halfWidth + this.laneWidth * (lane + 0.5); };
  Track.prototype.laneAt = function (offset) {
    return U.clamp(Math.floor((offset + this.halfWidth) / this.laneWidth), 0, this.lanes - 1);
  };
  /** +1 for lanes that travel with the player, -1 for oncoming lanes. */
  Track.prototype.laneDir = function (lane) {
    return (this.oncoming && lane >= this.lanes / 2) ? -1 : 1;
  };
  /** Lanes travelling in a direction (India drives on the left). */
  Track.prototype.lanesFor = function (dir) {
    var out = [];
    for (var i = 0; i < this.lanes; i++) if (this.laneDir(i) === dir) out.push(i);
    return out;
  };

  /** Landmark number n along the road, or null. */
  Track.prototype.landmark = function (n) {
    if (n < 0 || !this._landmarks.length) return null;
    var cached = this._landmarkCache[n];
    if (cached) return cached;
    var id = this._landmarks[n % this._landmarks.length];
    var def = AAR.Landmarks[id];
    if (!def) return null;
    var slot = Math.round((this.landmarkFirst + n * this.landmarkSpacing) / SLOT);
    var side = 0;
    if (!def.over) {
      var ground = this.location.ground || {};
      side = U.hash(this.seed, n, 5) < 0.5 ? -1 : 1;
      var name = side < 0 ? 'left' : 'right';
      var other = side < 0 ? 'right' : 'left';
      if (ground[name] === 'water' && !def.onWater && ground[other] !== 'water') side = -side;
    }
    cached = { n: n, id: id, def: def, slot: slot, z: slot * SLOT + SLOT / 2, over: !!def.over, side: side };
    this._landmarkCache[n] = cached;
    return cached;
  };

  /** Landmark nearest to distance z (used by the HUD to name what is ahead). */
  Track.prototype.landmarkNear = function (z) {
    return this.landmark(Math.round((z - this.landmarkFirst) / this.landmarkSpacing));
  };

  /**
   * Roadside objects for scenery slot i (both sides). Items are plain
   * objects: { type, z, x, side, w, h, d, variant, color, sign, seed, ... }.
   * The returned array is cached and must not be modified.
   */
  Track.prototype.scenery = function (i) {
    var cached = this._cache.get(i);
    if (cached) return cached;
    var items = this._build(i);
    if (this._cache.size > 900) this._cache.clear();
    this._cache.set(i, items);
    return items;
  };

  Track.prototype._build = function (i) {
    var items = [];
    var loc = this.location;
    var palette = loc.palette || {};
    var colors = palette.buildings || ['#c9b79c'];
    var signs = loc.signs || [];
    var ground = loc.ground || {};
    var zMid = i * SLOT + SLOT / 2;
    var edge = this.halfWidth + this.footpath;

    var lm = this.landmarkNear(zMid);
    var blockSide = 0, blockFront = false;
    if (lm) {
      var ds = i - lm.slot;
      if (lm.over) {
        if (ds === 0) blockFront = true;
      } else if (Math.abs(ds) <= (lm.def.slots - 1) / 2) {
        blockSide = lm.side;
      }
      if (ds === 0) {
        items.push({
          type: 'landmark', id: lm.id, name: lm.def.name, over: lm.over, z: lm.z, side: lm.side,
          x: lm.over ? 0 : lm.side * (edge + lm.def.setback + lm.def.d / 2),
          w: lm.def.w || (this.width + this.footpath * 2), h: lm.def.h, d: lm.def.d || 2,
          variant: lm.n, seed: U.hash(this.seed, lm.n, 9)
        });
      }
    }

    for (var s = 0; s < 2; s++) {
      var side = s === 0 ? -1 : 1;
      var sideName = side < 0 ? 'left' : 'right';
      var key = side * 17;

      // Back layer: buildings, parks, walls, billboards.
      if (blockSide !== side && ground[sideName] !== 'water') {
        var type = null;
        if (this._billboardEvery && mod(i + (side < 0 ? 3 : 11), this._billboardEvery) === 0) {
          type = 'billboard';
        } else {
          var rule = U.weightedPick(this._rules.back[side], U.hash(this.seed, i, key + 1));
          if (rule && rule.type !== 'none') type = rule.type;
        }
        if (type) {
          var def = AAR.Scenery[type];
          var variant = Math.floor(U.hash(this.seed, i, key + 2) * 8);
          items.push({
            type: type, z: zMid, side: side,
            x: side * (edge + def.setback + def.d / 2),
            w: def.w, d: def.d,
            h: U.lerp(def.h[0], def.h[1], variant / 7),
            variant: variant,
            color: colors[variant % colors.length],
            sign: signs.length ? signs[variant % signs.length] : '',
            seed: U.hash(this.seed, i, key + 4)
          });
        }
      }

      // Front layer: things standing on the footpath.
      if (blockFront) continue;
      var ftype = null, fx = side * (this.halfWidth + this.footpath * 0.62);
      if (this._streetlightEvery && mod(i, this._streetlightEvery) === 0) {
        ftype = 'streetlight';
        fx = side * (this.halfWidth + 0.5);
      } else if (this._signalEvery && side < 0 && mod(i, this._signalEvery) === this._signalEvery - 1) {
        ftype = 'signal';
        fx = side * (this.halfWidth + 0.7);
      } else {
        var frule = U.weightedPick(this._rules.front[side], U.hash(this.seed, i, key + 5));
        if (frule && frule.type !== 'none') ftype = frule.type;
      }
      if (ftype) {
        var fdef = AAR.Scenery[ftype];
        var fvariant = Math.floor(U.hash(this.seed, i, key + 6) * 8);
        var fixed = ftype === 'streetlight' || ftype === 'signal';
        items.push({
          type: ftype, side: side, x: fx,
          z: zMid + (fixed ? 0 : (U.hash(this.seed, i, key + 7) - 0.5) * 6),
          w: fdef.w, d: fdef.d,
          h: U.lerp(fdef.h[0], fdef.h[1], fvariant / 7),
          variant: fvariant,
          color: colors[fvariant % colors.length],
          sign: signs.length ? signs[(fvariant + 3) % signs.length] : '',
          seed: U.hash(this.seed, i, key + 9)
        });
      }
    }
    return items;
  };

  AAR.Track = {
    SLOT: SLOT,
    create: function (location) { return new Track(location); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
