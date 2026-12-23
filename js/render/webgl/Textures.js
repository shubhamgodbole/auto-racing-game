/*
 * Procedural textures for the WebGL renderer, drawn on small 2D canvases.
 * Nothing is downloaded. If a 2D canvas is not available every method
 * returns null and the renderer falls back to flat colours.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  AAR.webgl = AAR.webgl || {};
  var U = AAR.util;

  var GUJARATI_FONT = AAR.GUJARATI_FONT;

  function Textures(THREE, kit, theme, anisotropy) {
    this.THREE = THREE;
    this.kit = kit;
    this.theme = theme;
    this.anisotropy = anisotropy || 1;
    this.rng = U.mulberry32(9001);
    this._cache = {};
    this.ok = true;
    try {
      var c = root.document.createElement('canvas');
      this.ok = !!(c.getContext && c.getContext('2d'));
    } catch (e) { this.ok = false; }
  }

  Textures.prototype._canvas = function (w, h) {
    var c = root.document.createElement('canvas');
    c.width = w; c.height = h;
    return { canvas: c, ctx: c.getContext('2d') };
  };

  Textures.prototype._texture = function (canvas, repeat, filtered) {
    var THREE = this.THREE;
    var t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
    if (filtered !== false) t.anisotropy = this.anisotropy;
    this.kit.own(t);
    return t;
  };

  /** Run a texture builder; any failure yields null instead of breaking the scene. */
  Textures.prototype._make = function (key, fn) {
    if (!this.ok) return null;
    if (key && this._cache[key] !== undefined) return this._cache[key];
    var result = null;
    try { result = fn.call(this); } catch (e) { result = null; }
    if (key) this._cache[key] = result;
    return result;
  };

  Textures.prototype._speckle = function (ctx, w, h, count, light, dark) {
    var rng = this.rng;
    for (var i = 0; i < count; i++) {
      ctx.fillStyle = rng() < 0.5 ? light : dark;
      var s = 1 + rng() * 2;
      ctx.fillRect(rng() * w, rng() * h, s, s);
    }
  };

  /** Road surface: one tile is the full road width by 12 m of length. */
  Textures.prototype.road = function (track) {
    return this._make('road', function () {
      var S = 512, o = this._canvas(S, S), ctx = o.ctx;
      var road = track.location.road;
      ctx.fillStyle = this.theme.road;
      ctx.fillRect(0, 0, S, S);
      this._speckle(ctx, S, S, 5000, 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.10)');
      var lanes = track.lanes, i, x;
      // Slightly darker wheel tracks in each lane.
      for (i = 0; i < lanes; i++) {
        x = (i + 0.5) / lanes * S;
        var g = ctx.createLinearGradient(x - S / lanes / 2, 0, x + S / lanes / 2, 0);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, 'rgba(0,0,0,0.10)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - S / lanes / 2, 0, S / lanes, S);
      }
      for (i = 1; i < lanes; i++) {
        x = i / lanes * S;
        if (i === lanes / 2 && road.oncoming) {
          // Two-way road: double yellow line, oncoming traffic beyond it.
          ctx.fillStyle = '#e2b024';
          ctx.fillRect(x - 7, 0, 4, S);
          ctx.fillRect(x + 3, 0, 4, S);
        } else if (i === lanes / 2 && road.divider) {
          // One-way road: a solid white line splits slow and fast lanes.
          ctx.fillStyle = 'rgba(240,240,235,0.92)';
          ctx.fillRect(x - 2.5, 0, 5, S);
        } else {
          ctx.fillStyle = 'rgba(240,240,235,0.92)';
          ctx.fillRect(x - 2.5, 0, 5, S * 0.4);
        }
      }
      ctx.fillStyle = 'rgba(240,240,235,0.9)';
      ctx.fillRect(7, 0, 4, S);
      ctx.fillRect(S - 11, 0, 4, S);
      return this._texture(o.canvas, true);
    });
  };

  Textures.prototype.footpath = function () {
    return this._make('footpath', function () {
      var S = 128, o = this._canvas(S, S), ctx = o.ctx;
      ctx.fillStyle = this.theme.footpath;
      ctx.fillRect(0, 0, S, S);
      this._speckle(ctx, S, S, 500, 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.08)');
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2;
      for (var y = 0; y <= S; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
        for (var x = (y / 32) % 2 ? 0 : 32; x <= S; x += 64) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke();
        }
      }
      return this._texture(o.canvas, true);
    });
  };

  /** Painted kerb: alternating yellow and black blocks along the road. */
  Textures.prototype.kerb = function () {
    return this._make('kerb', function () {
      var o = this._canvas(8, 64), ctx = o.ctx;
      ctx.fillStyle = '#e8c21a'; ctx.fillRect(0, 0, 8, 32);
      ctx.fillStyle = '#1d1d1f'; ctx.fillRect(0, 32, 8, 32);
      return this._texture(o.canvas, true, false);
    });
  };

  Textures.prototype.ground = function (type) {
    return this._make('ground:' + type, function () {
      var S = 128, o = this._canvas(S, S), ctx = o.ctx, th = this.theme;
      var base = type === 'grass' ? th.grass : type === 'water' ? th.water : th.ground;
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, S, S);
      if (type === 'water') {
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        for (var i = 0; i < 26; i++) {
          var x = this.rng() * S, y = this.rng() * S, w = 10 + this.rng() * 26;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + w / 2, y - 4, x + w, y);
          ctx.stroke();
        }
      } else if (type === 'grass') {
        this._speckle(ctx, S, S, 1400, 'rgba(190,230,120,0.22)', 'rgba(0,40,0,0.22)');
      } else {
        this._speckle(ctx, S, S, 900, 'rgba(255,255,255,0.07)', 'rgba(0,0,0,0.09)');
      }
      return this._texture(o.canvas, true);
    });
  };

  /** Railing with alpha. Canvas x maps to height, canvas y runs along the road. */
  Textures.prototype.railing = function () {
    return this._make('railing', function () {
      var S = 64, o = this._canvas(S, S), ctx = o.ctx;
      ctx.clearRect(0, 0, S, S);
      ctx.fillStyle = '#d9dde2';
      ctx.fillRect(S - 8, 0, 8, S);      // top rail
      ctx.fillRect(S * 0.45, 0, 4, S);   // middle rail
      ctx.fillRect(0, 0, 5, S);          // bottom rail
      ctx.fillStyle = '#aeb4bb';
      ctx.fillRect(0, 0, S, 7);          // post
      ctx.fillRect(0, S / 2, S, 3);      // thin baluster
      return this._texture(o.canvas, true);
    });
  };

  /** Soft radial blob used for light pools and particles. */
  Textures.prototype.glow = function () {
    return this._make('glow', function () {
      var S = 64, o = this._canvas(S, S), ctx = o.ctx;
      var g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
      return this._texture(o.canvas, false, false);
    });
  };

  /** Text panel: shop signs, number plates, bus boards. */
  Textures.prototype.label = function (text, bg, fg, w, h, options) {
    options = options || {};
    return this._make('label:' + [text, bg, fg, w, h, options.border || ''].join('|'), function () {
      var o = this._canvas(w, h), ctx = o.ctx;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      if (options.border) {
        ctx.strokeStyle = options.border;
        ctx.lineWidth = Math.max(3, h * 0.07);
        ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
      }
      var size = Math.floor(h * (options.scale || 0.56));
      ctx.font = 'bold ' + size + 'px ' + GUJARATI_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var tw = ctx.measureText(text).width;
      if (tw > w * 0.9) {
        size = Math.floor(size * w * 0.9 / tw);
        ctx.font = 'bold ' + size + 'px ' + GUJARATI_FONT;
      }
      ctx.fillStyle = fg;
      ctx.fillText(text, w / 2, h / 2 + size * 0.04);
      return this._texture(o.canvas, false);
    });
  };

  /** Large advertising hoarding with a Gujarati headline. */
  Textures.prototype.billboard = function (text, variant) {
    var combos = [['#d62246', '#ffe066'], ['#0b6e4f', '#ffffff'], ['#1d3557', '#ffd166'],
      ['#f77f00', '#1d1d1d'], ['#6a0572', '#ffe8a3'], ['#0077b6', '#ffffff']];
    var c = combos[variant % combos.length];
    return this._make('billboard:' + text + variant, function () {
      var w = 512, h = 256, o = this._canvas(w, h), ctx = o.ctx;
      var g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, c[0]);
      g.addColorStop(1, U.shade(c[0], -0.35));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath(); ctx.arc(w * 0.85, h * 0.2, 120, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c[1];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var size = 96;
      ctx.font = 'bold ' + size + 'px ' + GUJARATI_FONT;
      var tw = ctx.measureText(text).width;
      if (tw > w * 0.86) { size = Math.floor(size * w * 0.86 / tw); ctx.font = 'bold ' + size + 'px ' + GUJARATI_FONT; }
      ctx.fillText(text, w / 2, h * 0.42);
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('AHMEDABAD', w / 2, h * 0.8);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      return this._texture(o.canvas, false);
    });
  };

  /**
   * Building facade tiles (4 x 4 window cells). Returns { map, emissive }:
   * `map` is light so the material colour tints the wall; `emissive` has
   * randomly lit windows for evening and night.
   */
  Textures.prototype.facade = function (style) {
    return this._make('facade:' + style, function () {
      var S = 256, cells = 4, cs = S / cells;
      var a = this._canvas(S, S), b = this._canvas(S, S);
      var ctx = a.ctx, em = b.ctx, rng = this.rng, cx, cy;
      ctx.fillStyle = style === 'tower' ? '#dfe6ec' : '#f4f1ea';
      ctx.fillRect(0, 0, S, S);
      em.fillStyle = '#000';
      em.fillRect(0, 0, S, S);
      for (cy = 0; cy < cells; cy++) {
        for (cx = 0; cx < cells; cx++) {
          var x = cx * cs, y = cy * cs;
          var lit = rng() < (style === 'tower' ? 0.34 : 0.48);
          var warm = rng() < 0.75 ? '#ffd9a0' : '#d6ecff';
          var lum = 0.55 + rng() * 0.45;
          if (style === 'tower') {
            var g = ctx.createLinearGradient(0, y, 0, y + cs);
            g.addColorStop(0, '#8fb0c8');
            g.addColorStop(1, '#55728c');
            ctx.fillStyle = g;
            ctx.fillRect(x + 3, y + 5, cs - 6, cs - 10);
            ctx.fillStyle = 'rgba(255,255,255,0.18)';
            ctx.fillRect(x + 3, y + 5, (cs - 6) * 0.45, cs - 10);
            if (lit) { em.globalAlpha = lum; em.fillStyle = warm; em.fillRect(x + 3, y + 5, cs - 6, cs - 10); }
          } else if (style === 'apartment') {
            ctx.fillStyle = '#41505e';
            ctx.fillRect(x + 10, y + 10, cs * 0.42, cs * 0.5);
            ctx.fillStyle = '#cfd4d8';
            ctx.fillRect(x + 6, y + cs * 0.66, cs - 12, cs * 0.2);      // balcony
            ctx.fillStyle = 'rgba(0,0,0,0.25)';
            ctx.fillRect(x + 6, y + cs * 0.86, cs - 12, 3);
            ctx.fillStyle = '#5c4632';
            ctx.fillRect(x + cs * 0.62, y + cs * 0.28, cs * 0.22, cs * 0.38); // door
            if (lit) { em.globalAlpha = lum; em.fillStyle = warm; em.fillRect(x + 10, y + 10, cs * 0.42, cs * 0.5); }
          } else {
            // Old-city house: arched window with wooden shutters and a carved band.
            ctx.fillStyle = '#7a4f2a';
            ctx.fillRect(x, y + cs - 9, cs, 9);
            ctx.fillStyle = '#5a3a20';
            for (var k = 0; k < 6; k++) ctx.fillRect(x + 3 + k * (cs / 6), y + cs - 7, 4, 5);
            ctx.fillStyle = '#4a3020';
            ctx.beginPath();
            ctx.moveTo(x + cs * 0.27, y + cs * 0.78);
            ctx.lineTo(x + cs * 0.27, y + cs * 0.38);
            ctx.arc(x + cs * 0.5, y + cs * 0.38, cs * 0.23, Math.PI, 0);
            ctx.lineTo(x + cs * 0.73, y + cs * 0.78);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#8a5e36';
            ctx.fillRect(x + cs * 0.3, y + cs * 0.42, cs * 0.17, cs * 0.33);
            ctx.fillRect(x + cs * 0.53, y + cs * 0.42, cs * 0.17, cs * 0.33);
            if (lit) {
              em.globalAlpha = lum;
              em.fillStyle = '#ffc878';
              em.fillRect(x + cs * 0.47, y + cs * 0.3, cs * 0.06, cs * 0.46);
              em.beginPath();
              em.arc(x + cs * 0.5, y + cs * 0.38, cs * 0.2, Math.PI, 0);
              em.fill();
            }
          }
          em.globalAlpha = 1;
        }
      }
      return { map: this._texture(a.canvas, true), emissive: this._texture(b.canvas, true) };
    });
  };

  /** Distant skyline silhouette with alpha, tiled around the horizon. */
  Textures.prototype.skyline = function (backdrop) {
    return this._make('skyline:' + backdrop, function () {
      var w = 1024, h = 128, o = this._canvas(w, h), ctx = o.ctx, rng = this.rng, th = this.theme;
      var base = U.mixHex(th.fog, th.time === 'night' ? '#0a0f26' : '#4a5568', th.time === 'day' ? 0.35 : 0.6);
      var x = 0;
      ctx.clearRect(0, 0, w, h);
      while (x < w) {
        var bw, bh;
        ctx.fillStyle = U.mixHex(base, th.fog, rng() * 0.25);
        if (backdrop === 'green') {
          bw = 30 + rng() * 50; bh = 18 + rng() * 26;
          ctx.fillStyle = U.mixHex(U.mixHex(th.grass, '#1c3a1c', 0.45), th.fog, 0.35 + rng() * 0.2);
          ctx.beginPath();
          ctx.ellipse(x + bw / 2, h, bw * 0.7, bh, 0, Math.PI, 0);
          ctx.fill();
          x += bw * 0.8;
          continue;
        }
        var old = backdrop === 'old' || (backdrop === 'mixed' && rng() < 0.4);
        if (old) {
          bw = 18 + rng() * 34; bh = 14 + rng() * 26;
          ctx.fillRect(x, h - bh, bw, bh);
          var r = rng();
          if (r < 0.16) {           // dome
            ctx.beginPath(); ctx.arc(x + bw / 2, h - bh, bw * 0.32, Math.PI, 0); ctx.fill();
          } else if (r < 0.3) {     // minaret
            ctx.fillRect(x + bw / 2 - 2, h - bh - 34, 4, 34);
            ctx.beginPath(); ctx.arc(x + bw / 2, h - bh - 34, 4, 0, Math.PI * 2); ctx.fill();
          }
        } else {
          bw = 16 + rng() * 30;
          bh = (backdrop === 'river' ? 26 : 30) + rng() * (backdrop === 'modern' ? 80 : 60);
          ctx.fillRect(x, h - bh, bw, bh);
          if (rng() < 0.2) ctx.fillRect(x + bw / 2 - 1, h - bh - 12, 2, 12);
        }
        if (th.lightsOn) {
          ctx.fillStyle = 'rgba(255,214,140,0.85)';
          for (var wy = h - bh + 4; wy < h - 4; wy += 6) {
            for (var wx = x + 3; wx < x + bw - 3; wx += 5) {
              if (rng() < 0.3) ctx.fillRect(wx, wy, 2, 2);
            }
          }
        }
        x += bw + (rng() < 0.3 ? rng() * 14 : 0);
      }
      var t = this._texture(o.canvas, true, false);
      t.wrapT = this.THREE.ClampToEdgeWrapping;
      return t;
    });
  };

  /** Vertical sky gradient used as the scene background. */
  Textures.prototype.sky = function () {
    return this._make('sky', function () {
      var o = this._canvas(4, 256), ctx = o.ctx, th = this.theme;
      var g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, th.skyTop);
      g.addColorStop(0.5, U.mixHex(th.skyTop, th.skyBottom, 0.72));
      g.addColorStop(0.62, th.skyBottom);
      g.addColorStop(1, th.fog);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 256);
      return this._texture(o.canvas, false, false);
    });
  };

  AAR.webgl.Textures = Textures;
})(typeof window !== 'undefined' ? window : globalThis);
