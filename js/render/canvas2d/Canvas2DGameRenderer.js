/*
 * Canvas2DGameRenderer: the first fallback. A pseudo-3D ("2.5D") view drawn
 * with the plain Canvas 2D API, used when WebGL or Three.js is unavailable
 * or fails at run time.
 *
 * It reads the same GameState and Track as the WebGL renderer, so the road,
 * traffic, pickups, scenery and landmarks are the same ones. Every point is
 * projected from track space with a simple pinhole camera that sits behind
 * the rickshaw; the road is drawn far-to-near as short segments and
 * everything else as scaled sprites or textured walls in the same pass.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  AAR.canvas2d = AAR.canvas2d || {};
  var U = AAR.util;

  var NEAR = 1.4;            // metres: nothing closer than this is drawn
  var SEG = 3, NEAR_SEGS = 34;      // short road segments close to the camera
  var FAR_SEG = 6, FAR_SEGS = 22;   // longer ones in the distance
  var NSEG = NEAR_SEGS + FAR_SEGS;
  var NEAR_LEN = SEG * NEAR_SEGS;
  var FOG = 12;              // number of fog shades
  var FOG_NEAR = 55, FOG_FAR = 226;
  var BACK = 7.6, UP = 3.3;  // camera position relative to the rickshaw
  var TIERS = [1.5, 1, 0.75, 0.6];   // canvas pixels per CSS pixel
  var BUILDINGS = { shop: 1, oldHouse: 1, tower: 1, apartment: 1, wall: 1 };
  var PARTICLES = 70;

  function byDepth(a, b) { return b.z - a.z; }

  function Canvas2DGameRenderer() {
    this.kind = 'canvas2d';
    this.host = null;
    this.canvas = null;
    this.ctx = null;
    this.cssW = 1; this.cssH = 1;
    this.W = 1; this.H = 1;
    this.world = null;
    this.tier = 0;
    this.tierLocked = false;
    this.frameAvg = 1 / 60;
    this.slowTime = 0;
    this.drawn = 0;
  }

  Canvas2DGameRenderer.prototype.init = function (host) {
    var doc = root.document;
    var canvas = doc.createElement('canvas');
    var ctx = canvas.getContext && canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available');
    canvas.className = 'game-canvas game-canvas-2d';
    host.appendChild(canvas);
    this.host = host;
    this.canvas = canvas;
    this.ctx = ctx;
    this.resize(host.clientWidth || root.innerWidth, host.clientHeight || root.innerHeight);
  };

  /** Build everything for a scene: { location, track, theme, skin, quality }. */
  Canvas2DGameRenderer.prototype.load = function (cfg) {
    if (this.world) this.world.sprites.dispose();
    var track = cfg.track, theme = cfg.theme;
    var w = this.world = {
      cfg: cfg, track: track, theme: theme,
      sprites: new AAR.canvas2d.Sprites(theme, root.document),
      tables: {}, wallCols: {},
      buckets: [], recs: [], recCount: 0,
      rz: new Float64Array(NSEG + 1), rs: new Float64Array(NSEG + 1),
      rx: new Float64Array(NSEG + 1), ry: new Float64Array(NSEG + 1),
      cam: { x: 0, y: 0, z: 0, shear: 0, pitch: 0, f: 1, cx: 0, cy: 0 },
      out: { x: 0, y: 0, s: 0 },
      fov: 1, cxFrac: 0.5, ready: false,
      stars: []
    };
    for (var i = 0; i < NSEG; i++) w.buckets.push([]);
    w.player = w.sprites.player(cfg.skin || AAR.Garage.skins[0]);
    w.fogRgb = U.hexToRgb(theme.fog);
    w.white = this._table(w, '#e8e8e2');
    w.yellow = this._table(w, '#e2b024');
    this._buildStrips(w);

    var rng = U.mulberry32(77);
    if (theme.stars) for (i = 0; i < 90; i++) w.stars.push(rng(), rng() * 0.9, rng() < 0.2 ? 2 : 1);

    w.particles = {
      x: new Float32Array(PARTICLES), y: new Float32Array(PARTICLES), z: new Float32Array(PARTICLES),
      vx: new Float32Array(PARTICLES), vy: new Float32Array(PARTICLES), vz: new Float32Array(PARTICLES),
      life: new Float32Array(PARTICLES), max: new Float32Array(PARTICLES), size: new Float32Array(PARTICLES),
      spr: [], next: 0
    };
    w.glows = {
      spark: w.sprites.glow('#ffb03a'), dust: w.sprites.glow('#b9ab94'), coin: w.sprites.glow('#ffe14d'),
      cyan: w.sprites.glow('#8fe6ff'), green: w.sprites.glow('#7dff9a'), lamp: w.sprites.glow('#ffe9a8'),
      head: w.sprites.glow('#fff6d8'), red: w.sprites.glow('#ff3a2a'), amber: w.sprites.glow('#ffc21a'),
      sun: w.sprites.glow(theme.time === 'night' ? '#dfe8ff' : theme.sunColor)
    };

    var q = cfg.quality;
    this.tierLocked = !!q && q !== 'auto';
    this.tier = q === 'low' ? 2 : q === 'medium' ? 1 : 0;
    this.probe = null;
    this.frameAvg = 1 / 60;
    this.slowTime = 0;
    this.resize(this.cssW, this.cssH);
  };

  /** FOG+1 shades of a colour, from clear to fully fogged. */
  Canvas2DGameRenderer.prototype._table = function (w, hex) {
    var t = w.tables[hex];
    if (t) return t;
    var base = w.theme.lit(hex);
    t = [];
    for (var i = 0; i <= FOG; i++) t.push(U.mixHex(base, w.theme.fog, i / FOG));
    w.tables[hex] = t;
    return t;
  };

  /** Flat colours for a building: { wall, end } fog tables. */
  Canvas2DGameRenderer.prototype._wallColors = function (w, it) {
    var key = it.type + it.color, c = w.wallCols[key];
    if (!c) {
      var tower = it.type === 'tower';
      c = w.wallCols[key] = {
        wall: this._table(w, tower ? U.mixHex(it.color, '#2f5f9a', 0.6) : it.color),
        end: this._table(w, U.shade(tower ? '#2a4a72' : it.color, -0.3))
      };
    }
    return c;
  };

  /** The road cross-section as flat strips: lateral offsets and heights in metres. */
  Canvas2DGameRenderer.prototype._buildStrips = function (w) {
    var track = w.track, th = w.theme, loc = track.location, self = this;
    var hw = track.halfWidth, fp = track.footpath, kerb = 0.16, far = 170;
    var ground = loc.ground || {}, edge = loc.edge || {}, road = loc.road || {};
    var strips = [], rails = [];
    function T(hex) { return self._table(w, hex); }
    function strip(x0, y0, x1, y1, a, b) { strips.push({ x0: x0, y0: y0, x1: x1, y1: y1, a: T(a), b: T(b || a) }); }

    [['left', -1], ['right', 1]].forEach(function (s) {
      var type = ground[s[0]] || 'pavement', sign = s[1];
      var col = type === 'grass' ? th.grass : type === 'water' ? th.water : th.ground;
      var inner = sign * (hw + fp), outer = sign * (hw + fp + far), gy = type === 'water' ? -2.4 : 0.1;
      strip(outer, gy, inner, gy, col, U.shade(col, type === 'water' ? 0.05 : -0.05));
      if (type === 'water') strip(inner, gy, inner, kerb, U.shade(th.footpath, -0.3));
      strip(inner, kerb, sign * hw, kerb, th.footpath, U.shade(th.footpath, -0.07));
      if (edge[s[0]] === 'railing') rails.push(sign * (hw + fp - 0.18));
    });
    strip(-hw, 0, hw, 0, th.road, U.shade(th.road, 0.04));
    strip(-hw - 0.34, kerb, -hw, 0, '#d8b21c', '#24272e');
    strip(hw, 0, hw + 0.34, kerb, '#d8b21c', '#24272e');
    w.strips = strips;
    w.rails = rails;
    w.railTable = T('#dfe3e8');

    // Painted lines: { x, w, table, dashed }.
    var lines = [], lw = track.laneWidth;
    lines.push({ x: -hw + 0.3, w: 0.14, t: w.white, dashed: false });
    lines.push({ x: hw - 0.3, w: 0.14, t: w.white, dashed: false });
    for (var i = 1; i < track.lanes; i++) {
      var x = -hw + i * lw;
      if (i === track.lanes / 2 && road.oncoming) {
        lines.push({ x: x - 0.17, w: 0.12, t: w.yellow, dashed: false });
        lines.push({ x: x + 0.17, w: 0.12, t: w.yellow, dashed: false });
      } else if (i === track.lanes / 2 && road.divider) {
        lines.push({ x: x, w: 0.16, t: w.white, dashed: false });
      } else {
        lines.push({ x: x, w: 0.14, t: w.white, dashed: true });
      }
    }
    w.lines = lines;
  };

  Canvas2DGameRenderer.prototype.resize = function (width, height) {
    this.cssW = Math.max(1, Math.floor(width));
    this.cssH = Math.max(1, Math.floor(height));
    if (!this.canvas) return;
    var dpr = root.devicePixelRatio || 1;
    var scale = Math.min(dpr, TIERS[this.tier]);
    if (this.tier > 1) scale = TIERS[this.tier];
    var W = Math.max(2, Math.round(this.cssW * scale)), H = Math.max(2, Math.round(this.cssH * scale));
    if (this.canvas.width !== W) this.canvas.width = W;
    if (this.canvas.height !== H) this.canvas.height = H;
    this.W = W;
    this.H = H;
    this.sky = null;
  };

  /** Lower the canvas resolution when frames stay slow (never raised again). */
  Canvas2DGameRenderer.prototype._adapt = function (dt) {
    if (this.tierLocked || dt <= 0) return;
    this.frameAvg += (dt - this.frameAvg) * 0.05;
    var probe = this.probe;
    if (probe) {
      // A tier was just dropped. If that did not help, the slowdown is not
      // caused by drawing (e.g. the browser caps the frame rate): go back.
      probe.time += dt;
      if (probe.time > 2.5) {
        if (this.frameAvg > probe.before * 0.88) {
          this.tier = probe.tier;
          this.tierLocked = true;
          this.resize(this.cssW, this.cssH);
        }
        this.probe = null;
        this.slowTime = 0;
      }
      return;
    }
    if (this.frameAvg > 1 / 40) this.slowTime += dt; else this.slowTime = Math.max(0, this.slowTime - dt * 2);
    if (this.slowTime > 2.5) {
      if (this.tier < TIERS.length - 1) {
        this.probe = { tier: this.tier, before: this.frameAvg, time: 0 };
        this.tier++;
        this.resize(this.cssW, this.cssH);
      }
      this.slowTime = 0;
    }
  };

  // --------------------------------------------------------------- projection

  /** Project a track-space point. Returns false when it is behind the camera. */
  Canvas2DGameRenderer.prototype._project = function (w, z, off, yoff) {
    var c = w.cam, dz = z - c.z;
    if (dz < NEAR) return false;
    var s = c.f / dz, o = w.out;
    o.s = s;
    o.x = c.cx + (w.track.centerX(z) + off - c.x - c.shear * dz) * s;
    o.y = c.cy - (w.track.height(z) + yoff - c.y - c.pitch * dz) * s;
    return true;
  };

  function fogLevel(dz) {
    var t = (dz - FOG_NEAR) / (FOG_FAR - FOG_NEAR);
    return t <= 0 ? 0 : t >= 1 ? FOG : Math.round(t * FOG);
  }

  function segmentOf(z, base) {
    var d = z - base;
    if (d < 0) return -1;
    if (d < NEAR_LEN) return Math.floor(d / SEG);
    var k = NEAR_SEGS + Math.floor((d - NEAR_LEN) / FAR_SEG);
    return k < NSEG ? k : -1;
  }

  Canvas2DGameRenderer.prototype._add = function (w, base, z, type, a, b) {
    var k = segmentOf(z, base);
    if (k < 0 || z - w.cam.z < NEAR + 0.1) return;
    var r = w.recs[w.recCount] || (w.recs[w.recCount] = { z: 0, type: 0, a: null, b: 0 });
    w.recCount++;
    r.z = z; r.type = type; r.a = a; r.b = b;
    w.buckets[k].push(r);
  };

  // ------------------------------------------------------------------ drawing

  Canvas2DGameRenderer.prototype.render = function (state, alpha, dt) {
    var w = this.world, ctx = this.ctx;
    if (!w || !ctx) return;
    dt = dt || 0;
    var W = this.W, H = this.H, track = w.track, p = state.player;
    var menu = state.phase === 'menu';
    var live = menu || state.phase === 'playing';
    var i, k;

    // Camera.
    var pz = p.z + p.speed * state.lerp;
    var slope = track.slope(pz), grade = track.grade(pz);
    var speedRatio = U.clamp(Math.abs(p.speed) / 28, 0, 1.5);
    var back = menu ? 9.5 : BACK, up = menu ? 3.0 : UP + speedRatio * 0.3;
    var fovTarget = 1 + 0.1 * Math.min(1, speedRatio) + (state.effects.boost > 0 ? 0.08 : 0);
    var cxTarget = menu ? (state.focusX || 0.66) : 0.5;
    if (!w.ready) { w.fov = fovTarget; w.cxFrac = cxTarget; w.ready = true; }
    w.fov += (fovTarget - w.fov) * (1 - Math.exp(-5 * (dt || 0.016)));
    w.cxFrac += (cxTarget - w.cxFrac) * (1 - Math.exp(-4 * (dt || 0.016)));

    var c = w.cam;
    c.f = 0.866 * Math.min(H, W * 0.75) / w.fov;
    c.cx = W * w.cxFrac;
    c.cy = H * 0.4;
    if (state.shake > 0 && live) {
      c.cx += (Math.random() - 0.5) * state.shake * 0.02 * H;
      c.cy += (Math.random() - 0.5) * state.shake * 0.015 * H;
    }
    c.shear = slope;
    c.pitch = grade;
    c.z = pz - back;
    c.x = track.centerX(pz) + p.x * 0.88 - slope * back;
    c.y = track.height(pz) + up - grade * back;

    // Road rows, far to near. Rows are aligned to the world so stripes do not swim.
    var base = Math.floor(c.z / 6) * 6;
    var rz = w.rz, rs = w.rs, rx = w.rx, ry = w.ry;
    for (k = 0; k <= NSEG; k++) {
      var z = k <= NEAR_SEGS ? base + k * SEG : base + NEAR_LEN + (k - NEAR_SEGS) * FAR_SEG;
      var dz = z - c.z;
      if (dz < NEAR) { dz = NEAR; z = c.z + NEAR; }
      var s = c.f / dz;
      rz[k] = z; rs[k] = s;
      rx[k] = c.cx + (track.centerX(z) - c.x - c.shear * dz) * s;
      ry[k] = c.cy - (track.height(z) - c.y - c.pitch * dz) * s;
    }

    this._background(w, state, ry[NSEG], slope);
    this._collect(w, state, base, pz);

    this.drawn = 0;
    for (k = NSEG - 1; k >= 0; k--) {
      if (rz[k + 1] - c.z > NEAR + 0.01) this._segment(w, k);
      var bucket = w.buckets[k];
      if (bucket.length) {
        if (bucket.length > 1) bucket.sort(byDepth);
        for (i = 0; i < bucket.length; i++) this._object(w, state, bucket[i], pz);
        bucket.length = 0;
      }
    }
    ctx.globalAlpha = 1;

    if (live) this._particles(w, state, dt, pz);
    if (state.phase === 'playing') this._adapt(dt);
  };

  Canvas2DGameRenderer.prototype._background = function (w, state, horizon, slope) {
    var ctx = this.ctx, W = this.W, H = this.H, th = w.theme, c = w.cam, i;
    horizon = U.clamp(horizon, H * 0.12, H * 0.75);
    if (!this.sky) {
      this.sky = ctx.createLinearGradient(0, 0, 0, H * 0.46);
      this.sky.addColorStop(0, th.skyTop);
      this.sky.addColorStop(1, th.skyBottom);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.sky;
    ctx.fillRect(0, 0, W, H);

    var heading = Math.atan(slope);
    if (w.stars.length) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (i = 0; i < w.stars.length; i += 3) {
        var sx = ((w.stars[i] * W * 1.6 - heading * c.f * 0.5) % W + W) % W;
        ctx.fillRect(sx, w.stars[i + 1] * horizon, w.stars[i + 2], w.stars[i + 2]);
      }
    }
    // Sun or moon, when it is in front of the camera.
    var sd = th.sunDir, fwd = -sd[2];
    if (fwd > 0.1) {
      var size = (th.time === 'night' ? 0.16 : 0.7) * H;
      var sunX = c.cx + (sd[0] / fwd - heading) * c.f, sunY = horizon - (sd[1] / fwd) * c.f;
      if (sunX > -size && sunX < W + size && sunY > -size) {
        ctx.drawImage(w.glows.sun.img, sunX - size / 2, sunY - size / 2, size, size);
      }
    }

    var sky = w.sprites.skyline();
    var sh = H * 0.17, sw = sh * sky.img.width / sky.img.height;
    var off = -(((heading * c.f * 0.9) % sw) + sw) % sw;
    for (var x = off; x < W; x += sw - 1) ctx.drawImage(sky.img, x, horizon - sh + 2, sw, sh);

    ctx.fillStyle = th.fog;
    ctx.fillRect(0, horizon, W, H - horizon);
  };

  /** One slice of road between row k (near) and row k + 1 (far). */
  Canvas2DGameRenderer.prototype._segment = function (w, k) {
    var ctx = this.ctx, rz = w.rz, rs = w.rs, rx = w.rx, ry = w.ry, c = w.cam;
    var sn = rs[k], xn = rx[k], yn = ry[k] + 0.7, sf = rs[k + 1], xf = rx[k + 1], yf = ry[k + 1];
    if (yn < -50 && yf < -50) return;
    var zMid = (rz[k] + rz[k + 1]) * 0.5;
    var fog = fogLevel(zMid - c.z);
    var far = k >= NEAR_SEGS;
    var band = Math.floor(zMid / 6) & 1, band3 = Math.floor(zMid / 3) & 1;
    var strips = w.strips, i, st;

    for (i = 0; i < strips.length; i++) {
      st = strips[i];
      // The last two strips are the kerb stones, which alternate every 3 m.
      var alt = i >= strips.length - 2 ? (far ? 0 : band3) : band;
      ctx.fillStyle = (alt ? st.b : st.a)[fog];
      ctx.beginPath();
      ctx.moveTo(xf + st.x0 * sf, yf - st.y0 * sf);
      ctx.lineTo(xf + st.x1 * sf, yf - st.y1 * sf);
      ctx.lineTo(xn + st.x1 * sn, yn - st.y1 * sn);
      ctx.lineTo(xn + st.x0 * sn, yn - st.y0 * sn);
      ctx.fill();
    }

    // Painted lines.
    var lines = w.lines;
    for (i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (ln.w * sn < 0.5) continue;
      if (ln.dashed) {
        if (far) { if (fog >= FOG - 2) continue; ctx.globalAlpha = 0.5; }
        else if (band3) continue;
      }
      var h0 = ln.w * 0.5;
      ctx.fillStyle = ln.t[fog];
      ctx.beginPath();
      ctx.moveTo(xf + (ln.x - h0) * sf, yf);
      ctx.lineTo(xf + (ln.x + h0) * sf, yf);
      ctx.lineTo(xn + (ln.x + h0) * sn, yn);
      ctx.lineTo(xn + (ln.x - h0) * sn, yn);
      ctx.fill();
      if (ln.dashed && far) ctx.globalAlpha = 1;
    }

    // Riverside railings: two rails and a post per segment.
    for (i = 0; i < w.rails.length; i++) {
      var rxo = w.rails[i], col = w.railTable[fog];
      var ax = xf + rxo * sf, bx = xn + rxo * sn;
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, 0.07 * sn);
      ctx.beginPath();
      ctx.moveTo(ax, yf - 1.3 * sf); ctx.lineTo(bx, yn - 1.3 * sn);
      ctx.moveTo(ax, yf - 0.75 * sf); ctx.lineTo(bx, yn - 0.75 * sn);
      ctx.moveTo(bx, yn - 0.16 * sn); ctx.lineTo(bx, yn - 1.3 * sn);
      ctx.stroke();
    }
  };

  /** Sort everything that stands on the road into the segment it belongs to. */
  Canvas2DGameRenderer.prototype._collect = function (w, state, base, pz) {
    var track = w.track, c = w.cam, i, k;
    w.recCount = 0;
    var view = NEAR_LEN + FAR_SEG * FAR_SEGS;
    var first = Math.floor((c.z - 6) / track.slot), last = Math.floor((base + view - 1) / track.slot);
    for (i = first; i <= last; i++) {
      var items = track.scenery(i);
      for (k = 0; k < items.length; k++) {
        var it = items[k], z = it.z;
        if (it.type === 'pedestrian') {
          var t = (state.clock * 0.07 + it.seed) % 1;
          z = it.z + (t < 0.5 ? t * 2 : 2 - t * 2) * 9 - 4.5;
        } else if (BUILDINGS[it.type]) {
          // A wall is sorted by its far end so everything nearer is drawn over it.
          z = it.z + it.w * 0.5 - 0.05;
          if (z < c.z + NEAR + 0.3) continue;
        }
        this._add(w, base, z, 1, it, z);
      }
    }
    var list = state.traffic;
    for (i = 0; i < list.length; i++) {
      var v = list[i];
      if (v.active) this._add(w, base, v.z + v.dir * v.speed * state.lerp, 2, v, i);
    }
    list = state.pickups;
    for (i = 0; i < list.length; i++) if (list[i].active) this._add(w, base, list[i].z, 3, list[i], i);
    this._add(w, base, pz, 4, state.player, 0);
  };

  Canvas2DGameRenderer.prototype._sprite = function (spr, x, y, s, alpha, flip) {
    var ctx = this.ctx, sw = spr.w * s, sh = spr.h * s;
    if (sh < 1 || x + sw * 0.5 < 0 || x - sw * 0.5 > this.W || y < 0 || y - sh > this.H) return;
    ctx.globalAlpha = alpha;
    if (flip) {
      ctx.save();
      ctx.translate(x, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(spr.img, -sw * 0.5, y - sh, sw, sh);
      ctx.restore();
    } else {
      ctx.drawImage(spr.img, x - sw * 0.5, y - sh, sw, sh);
    }
    this.drawn++;
  };

  Canvas2DGameRenderer.prototype._glow = function (spr, x, y, size, alpha) {
    if (size < 1) return;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(spr.img, x - size * 0.5, y - size * 0.5, size, size);
  };

  Canvas2DGameRenderer.prototype._object = function (w, state, rec, pz) {
    var ctx = this.ctx, c = w.cam, o = w.out, th = w.theme, spr;
    var dz = rec.z - c.z;
    var fogT = U.clamp((dz - FOG_NEAR) / (FOG_FAR - FOG_NEAR), 0, 1);
    var alpha = 1 - fogT * fogT;

    if (rec.type === 1) {                                   // scenery and landmarks
      var it = rec.a;
      if (BUILDINGS[it.type]) { this._building(w, it); return; }
      if (it.type === 'landmark') {
        if (!this._project(w, it.z, it.over ? 0 : it.x, 0)) return;
        this._sprite(w.sprites.landmark(it, w.track), o.x, o.y, o.s, alpha);
        return;
      }
      spr = w.sprites.scenery(it);
      if (!spr) return;
      var x = it.x, y = 0.16;
      if (it.type === 'streetlight') x = it.x - it.side * 1.22;
      if (it.type === 'billboard' || it.type === 'park') y = 0.1;
      if (!this._project(w, rec.b, x, y)) return;
      var bob = it.type === 'pedestrian' ? Math.abs(Math.sin(state.clock * 7 + it.seed * 10)) * 0.04 * o.s : 0;
      this._sprite(spr, o.x, o.y - bob, o.s, alpha, it.type === 'streetlight' && it.side > 0);
      if (it.type === 'streetlight' && th.lightsOn) {
        this._glow(w.glows.lamp, o.x - it.side * 0.9 * o.s, o.y - 7.75 * o.s, 4.2 * o.s, alpha * 0.9);
      } else if (it.type === 'signal') {
        var ph = state.clock % 12;
        var g = ph < 6 ? w.glows.green : ph < 7.5 ? w.glows.amber : w.glows.red;
        var gy = ph < 6 ? 4.35 : ph < 7.5 ? 4.75 : 5.15;
        this._glow(g, o.x, o.y - gy * o.s, 0.8 * o.s, alpha);
      }
      return;
    }

    if (rec.type === 2) {                                   // traffic
      var v = rec.a;
      if (!this._project(w, rec.z, v.x, 0)) return;
      var front = v.dir < 0;
      spr = w.sprites.vehicle(v.kind, v.variant, front);
      if (v.kind !== 'cone') {
        ctx.globalAlpha = 0.3 * alpha;
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.ellipse(o.x, o.y, v.w * 0.62 * o.s, Math.max(1, v.w * 0.16 * o.s), 0, 0, 6.2832);
        ctx.fill();
      }
      this._sprite(spr, o.x, o.y, o.s, alpha);
      if (front && th.lightsOn && !v.fixed) {
        var hy = o.y - 0.75 * o.s, hx = Math.min(0.62, v.w * 0.36) * o.s;
        this._glow(w.glows.head, o.x - hx, hy, 1.7 * o.s, alpha * 0.9);
        if (v.w > 1) this._glow(w.glows.head, o.x + hx, hy, 1.7 * o.s, alpha * 0.9);
      }
      return;
    }

    if (rec.type === 3) {                                   // pickups
      var pk = rec.a;
      if (!this._project(w, pk.z, pk.x, 0.45 + Math.sin(state.clock * 3 + rec.b) * 0.12)) return;
      spr = w.sprites.pickup(pk.type);
      var sw = spr.w * o.s, shh = spr.h * o.s;
      if (o.x + sw < 0 || o.x - sw > this.W) return;
      var spin = pk.type === 'coin' ? Math.max(0.16, Math.abs(Math.cos(state.clock * 2.6 + rec.b * 0.7))) : 1;
      ctx.globalAlpha = alpha;
      if (pk.type !== 'coin') this._glow(w.glows[pk.type === 'fuel' ? 'green' : pk.type === 'boost' ? 'spark' : 'cyan'], o.x, o.y - shh * 0.5, sw * 2.2, alpha * 0.6);
      ctx.globalAlpha = alpha;
      ctx.drawImage(spr.img, o.x - sw * spin * 0.5, o.y - shh, sw * spin, shh);
      this.drawn++;
      return;
    }

    this._player(w, state, pz);
  };

  /** A building: a camera-facing end wall plus the textured wall beside the road. */
  Canvas2DGameRenderer.prototype._building = function (w, it) {
    var ctx = this.ctx, c = w.cam, o = w.out, W = this.W, H = this.H;
    var side = it.side, xFace = it.x - side * it.d * 0.5, h = it.h;
    var zA = it.z - it.w * 0.5, zB = it.z + it.w * 0.5;
    var zNear = Math.max(zA, c.z + NEAR);
    if (zB <= zNear + 0.2) return;
    if (!this._project(w, zNear, xFace, 0.1)) return;
    var XA = o.x, YA = o.y, sA = o.s, dzA = zNear - c.z;
    if (!this._project(w, zB, xFace, 0.1)) return;
    var XB = o.x, YB = o.y, sB = o.s, dzB = zB - c.z;
    var fog = fogLevel((dzA + dzB) * 0.5);
    var fogT = U.clamp(((dzA + dzB) * 0.5 - FOG_NEAR) / (FOG_FAR - FOG_NEAR), 0, 1);
    var cols = this._wallColors(w, it);
    ctx.globalAlpha = 1;

    // End wall facing the camera (hidden when the next building is as tall).
    if (zA === zNear) {
      var X2 = XA + side * it.d * sA, top = YA - h * sA;
      var l = Math.min(XA, X2), r = Math.max(XA, X2);
      if (r > 0 && l < W && top < H) {
        ctx.fillStyle = cols.end[fog];
        ctx.fillRect(l, top, r - l, YA - top + 1);
      }
    }

    var left = Math.min(XA, XB), right = Math.max(XA, XB), wpx = right - left;
    if (right < 0 || left > W || wpx < 0.5) return;
    var tA = YA - h * sA, tB = YB - h * sB;
    if (Math.min(tA, tB) > H) return;

    ctx.beginPath();
    ctx.moveTo(XA, YA + 1); ctx.lineTo(XB, YB + 1); ctx.lineTo(XB, tB); ctx.lineTo(XA, tA);
    ctx.closePath();

    if (wpx < 9 || fog >= FOG - 1) {
      ctx.fillStyle = cols.wall[fog];
      ctx.fill();
      this.drawn++;
      return;
    }

    // Textured wall, drawn as vertical slices (perspective-correct along the wall).
    var tex = w.sprites.facade(it), img = tex.img, tw = img.width, thh = img.height;
    var n = U.clamp(Math.ceil(wpx / 7), 2, 30);
    var uA = (zNear - zA) / (zB - zA);
    ctx.save();
    ctx.clip();
    for (var i = 0; i < n; i++) {
      var l0 = i / n, l1 = (i + 1) / n;
      var t0 = l0 * dzA / ((1 - l0) * dzB + l0 * dzA), t1 = l1 * dzA / ((1 - l1) * dzB + l1 * dzA);
      var u0 = uA + (1 - uA) * t0, u1 = uA + (1 - uA) * t1;
      if (side > 0) { var tmp = 1 - u1; u1 = 1 - u0; u0 = tmp; }
      var x0 = XA + (XB - XA) * l0, x1 = XA + (XB - XA) * l1;
      var dx = Math.min(x0, x1), dw = Math.abs(x1 - x0) + 0.7;
      if (dx > W || dx + dw < 0) continue;
      var yb = Math.max(YA + (YB - YA) * l0, YA + (YB - YA) * l1) + 1;
      var yt = Math.min(tA + (tB - tA) * l0, tA + (tB - tA) * l1);
      var sx = U.clamp(u0 * tw, 0, tw - 0.5), swd = U.clamp((u1 - u0) * tw, 0.5, tw - sx);
      ctx.drawImage(img, sx, 0, swd, thh, dx, yt, dw, yb - yt);
    }
    if (fogT > 0.04) {
      ctx.globalAlpha = fogT;
      ctx.fillStyle = w.theme.fog;
      ctx.fillRect(left, Math.min(tA, tB), wpx + 1, Math.max(YA, YB) - Math.min(tA, tB) + 2);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    this.drawn++;
  };

  Canvas2DGameRenderer.prototype._player = function (w, state, pz) {
    var ctx = this.ctx, o = w.out, p = state.player, fx = state.effects, th = w.theme;
    if (!this._project(w, pz, p.x, 0)) return;
    var x = o.x, y = o.y, s = o.s, spr = w.player;
    var speedRatio = U.clamp(Math.abs(p.speed) / 28, 0, 1.5);
    var bob = (Math.sin(state.clock * 26) * 0.012 * Math.min(1, speedRatio * 2) +
      (p.offroad ? Math.sin(state.clock * 47) * 0.03 * Math.min(1, speedRatio * 3) : 0)) * s;

    // Headlight pool on the road ahead.
    if (th.lightsOn && state.phase !== 'menu') {
      var fz = pz + 26;
      var nx = x, ny = y;
      if (this._project(w, fz, p.x, 0)) {
        var g = ctx.createLinearGradient(0, ny, 0, o.y);
        g.addColorStop(0, 'rgba(255,240,200,0.30)');
        g.addColorStop(1, 'rgba(255,240,200,0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(nx - 0.5 * s, ny); ctx.lineTo(nx + 0.5 * s, ny);
        ctx.lineTo(o.x + 4.2 * o.s, o.y); ctx.lineTo(o.x - 4.2 * o.s, o.y);
        ctx.fill();
      }
    }

    ctx.globalAlpha = 0.34;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.ellipse(x, y, 0.95 * s, 0.2 * s, 0, 0, 6.2832);
    ctx.fill();

    if (p.invuln > 0 && Math.floor(state.clock * 14) % 2 === 1) { ctx.globalAlpha = 1; return; }

    ctx.save();
    ctx.translate(x, y - bob);
    ctx.rotate(p.tilt * 0.9 + p.steer * 0.02);
    ctx.globalAlpha = 1;
    var sw = spr.w * s, sh = spr.h * s;
    ctx.drawImage(spr.img, -sw * 0.5, -sh, sw, sh);
    if (p.braking || p.handbrake) {
      this._glow(w.glows.red, -0.5 * s, -0.84 * s, 0.9 * s, 0.95);
      this._glow(w.glows.red, 0.5 * s, -0.84 * s, 0.9 * s, 0.95);
    }
    var blink = Math.floor(state.clock * 5) % 2 === 0;
    if (blink && Math.abs(p.steer) > 0.4) this._glow(w.glows.amber, (p.steer < 0 ? -0.5 : 0.5) * s, -0.96 * s, 0.6 * s, 0.95);
    if (fx.boost > 0) {
      var fl = (0.9 + Math.random() * 0.6) * s;
      this._glow(w.glows.spark, 0, -0.35 * s, fl * 1.4, 0.9);
      this._glow(w.glows.head, 0, -0.35 * s, fl * 0.7, 0.9);
    }
    if (fx.shield > 0 && (fx.shield > 1.5 || blink)) {
      var pulse = 1 + Math.sin(state.clock * 8) * 0.04;
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#3dff9a';
      ctx.beginPath();
      ctx.ellipse(0, -1.0 * s, 1.25 * s * pulse, 1.3 * s * pulse, 0, 0, 6.2832);
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#8dffc4';
      ctx.lineWidth = Math.max(1.5, 0.05 * s);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    this.drawn++;
  };

  // ---------------------------------------------------------------- particles

  Canvas2DGameRenderer.prototype._emit = function (w, spr, x, y, z, vx, vy, vz, life, size) {
    var P = w.particles, i = P.next;
    P.next = (P.next + 1) % PARTICLES;
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz;
    P.life[i] = life; P.max[i] = life; P.size[i] = size; P.spr[i] = spr;
  };

  Canvas2DGameRenderer.prototype._burst = function (w, spr, x, z, count, speed) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * 6.2832, sp = speed * (0.4 + Math.random() * 0.6);
      this._emit(w, spr, x, 1, z, Math.cos(a) * sp, 1 + Math.random() * speed * 0.6, Math.sin(a) * sp * 0.5, 0.4 + Math.random() * 0.4, 0.5);
    }
  };

  Canvas2DGameRenderer.prototype._particles = function (w, state, dt, pz) {
    var P = w.particles, G = w.glows, p = state.player, ev = state.events, o = w.out, c = w.cam, i;
    for (i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.x == null) continue;
      if (e.type === 'crash') this._burst(w, G.spark, e.x, e.z, 14, 7);
      else if (e.type === 'smash') this._burst(w, G.green, e.x, e.z, 14, 8);
      else if (e.type === 'bump') this._burst(w, G.spark, e.x, e.z, 7, 5);
      else if (e.type === 'pickup') this._burst(w, e.kind === 'coin' ? G.coin : G.cyan, e.x, e.z, e.kind === 'coin' ? 5 : 10, 4);
    }
    var sp = Math.abs(p.speed);
    if ((p.offroad && sp > 3) || (p.handbrake && sp > 5)) {
      this._emit(w, G.dust, p.x + (Math.random() - 0.5) * 1.2, 0.2, pz + 1.0, (Math.random() - 0.5) * 2, 1 + Math.random(), -2, 0.7, 1.3);
    }
    if (state.effects.boost > 0) {
      this._emit(w, G.spark, p.x + (Math.random() - 0.5) * 0.4, 0.45, pz + 1.2, (Math.random() - 0.5) * 2, Math.random() * 2, -6, 0.35, 0.7);
    }
    var ctx = this.ctx;
    for (i = 0; i < PARTICLES; i++) {
      if (P.life[i] <= 0) continue;
      P.life[i] -= dt;
      if (P.life[i] <= 0) continue;
      P.vy[i] -= 3.5 * dt;
      P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
      if (P.z[i] - c.z < NEAR || !this._project(w, P.z[i], P.x[i], Math.max(0, P.y[i]))) continue;
      var size = P.size[i] * o.s;
      ctx.globalAlpha = Math.min(1, P.life[i] / P.max[i] * 1.2);
      ctx.drawImage(P.spr[i].img, o.x - size * 0.5, o.y - size * 0.5, size, size);
    }
    ctx.globalAlpha = 1;
  };

  /** Diagnostics for the debug indicator and for tests. */
  Canvas2DGameRenderer.prototype.info = function () {
    return {
      sprites: this.world ? this.world.sprites.count : 0,
      objects: this.drawn, width: this.W, height: this.H, tier: this.tier
    };
  };

  Canvas2DGameRenderer.prototype.dispose = function () {
    if (this.world) this.world.sprites.dispose();
    this.world = null;
    this.sky = null;
    if (this.canvas) {
      this.canvas.width = this.canvas.height = 1;
      if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
    }
    this.canvas = null;
    this.ctx = null;
    this.host = null;
  };

  AAR.canvas2d.Canvas2DGameRenderer = Canvas2DGameRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
