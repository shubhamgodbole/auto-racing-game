/*
 * Sprites: every picture the Canvas 2D renderer needs (vehicles, pickups,
 * roadside objects, landmarks, signs, skyline), drawn procedurally onto
 * offscreen canvases the first time it is used and cached after that.
 * No image files are loaded.
 *
 * Drawing code uses a small "Pen" that works in metres: x is measured from
 * the sprite's centre line, y from the ground up.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  AAR.canvas2d = AAR.canvas2d || {};
  var U = AAR.util;

  var CAR_COLORS = ['#f2f2f0', '#c9ccd1', '#b01e28', '#1f4e8c', '#3b3f45', '#7a1f2b', '#e6e1d3', '#2f6b4f'];
  var SHIRTS = ['#d94f4f', '#3f7fd9', '#e8e2d0', '#f0a030', '#4caf50', '#8e5bd1', '#f06292', '#ffffff'];
  var SKIN = '#a8734e';
  var DARK = '#1b1b1d';
  var VARIANTS = { car: 8, truck: 4, bike: 8, scooter: 8, cow: 3 };
  var TWO_PI = Math.PI * 2;

  // ------------------------------------------------------------------- pen

  function Pen(ctx, w, h, s) { this.c = ctx; this.w = w; this.h = h; this.s = s; }
  Pen.prototype.X = function (x) { return (x + this.w / 2) * this.s; };
  Pen.prototype.Y = function (y) { return (this.h - y) * this.s; };

  /** Rectangle with its left edge at x and its bottom at y; r rounds the corners. */
  Pen.prototype.rect = function (x, y, w, h, color, r) {
    var c = this.c, s = this.s, px = this.X(x), py = this.Y(y + h), pw = w * s, ph = h * s;
    c.fillStyle = color;
    if (!r) { c.fillRect(px, py, pw, ph); return; }
    var rr = Math.min(r * s, pw / 2, ph / 2);
    c.beginPath();
    c.moveTo(px + rr, py);
    c.arcTo(px + pw, py, px + pw, py + ph, rr);
    c.arcTo(px + pw, py + ph, px, py + ph, rr);
    c.arcTo(px, py + ph, px, py, rr);
    c.arcTo(px, py, px + pw, py, rr);
    c.closePath();
    c.fill();
  };
  Pen.prototype.ell = function (cx, cy, rx, ry, color) {
    var c = this.c;
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(this.X(cx), this.Y(cy), rx * this.s, (ry == null ? rx : ry) * this.s, 0, 0, TWO_PI);
    c.fill();
  };
  Pen.prototype.ring = function (cx, cy, r, width, color) {
    var c = this.c;
    c.strokeStyle = color;
    c.lineWidth = Math.max(1, width * this.s);
    c.beginPath();
    c.arc(this.X(cx), this.Y(cy), r * this.s, 0, TWO_PI);
    c.stroke();
  };
  /** Filled polygon from [x0, y0, x1, y1, ...]. */
  Pen.prototype.poly = function (pts, color) {
    var c = this.c;
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(this.X(pts[0]), this.Y(pts[1]));
    for (var i = 2; i < pts.length; i += 2) c.lineTo(this.X(pts[i]), this.Y(pts[i + 1]));
    c.closePath();
    c.fill();
  };
  Pen.prototype.line = function (x0, y0, x1, y1, width, color) {
    var c = this.c;
    c.strokeStyle = color;
    c.lineWidth = Math.max(1, width * this.s);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(this.X(x0), this.Y(y0));
    c.lineTo(this.X(x1), this.Y(y1));
    c.stroke();
  };
  /** Arc of a circle (angles in radians, 0 = right, counter-clockwise as seen on screen). */
  Pen.prototype.arc = function (cx, cy, r, a0, a1, width, color) {
    var c = this.c;
    c.strokeStyle = color;
    c.lineWidth = Math.max(1, width * this.s);
    c.lineCap = 'butt';
    c.beginPath();
    c.arc(this.X(cx), this.Y(cy), r * this.s, -a0, -a1, true);
    c.stroke();
  };
  /** Half disc (dome) sitting on y. */
  Pen.prototype.dome = function (cx, y, rx, ry, color) {
    var c = this.c;
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(this.X(cx), this.Y(y), rx * this.s, ry * this.s, 0, Math.PI, TWO_PI);
    c.closePath();
    c.fill();
  };
  /** Arched opening: a rectangle with a round (or pointed) top, bottom at y. */
  Pen.prototype.arch = function (cx, y, w, h, color, pointed) {
    var c = this.c, s = this.s, l = this.X(cx - w / 2), r = this.X(cx + w / 2), b = this.Y(y);
    var spring = this.Y(y + h - w * (pointed ? 0.7 : 0.5)), top = this.Y(y + h);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(l, b);
    c.lineTo(l, spring);
    if (pointed) {
      c.quadraticCurveTo(l, top + (spring - top) * 0.3, (l + r) / 2, top);
      c.quadraticCurveTo(r, top + (spring - top) * 0.3, r, spring);
    } else {
      c.ellipse((l + r) / 2, spring, (r - l) / 2, Math.max(1, spring - top), 0, Math.PI, TWO_PI);
    }
    c.lineTo(r, b);
    c.closePath();
    c.fill();
    return s;
  };
  Pen.prototype.text = function (str, cx, cy, size, color, opts) {
    var c = this.c;
    opts = opts || {};
    c.fillStyle = color;
    c.font = (opts.weight || '800') + ' ' + Math.max(4, size * this.s) + 'px ' + (opts.font || 'Arial, Helvetica, sans-serif');
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    var max = opts.maxW ? opts.maxW * this.s : undefined;
    if (max) c.fillText(str, this.X(cx), this.Y(cy), max); else c.fillText(str, this.X(cx), this.Y(cy));
  };
  /** Erase instead of paint for the duration of fn (cuts openings into walls). */
  Pen.prototype.cut = function (fn) {
    var c = this.c;
    c.globalCompositeOperation = 'destination-out';
    fn();
    c.globalCompositeOperation = 'source-over';
  };

  // --------------------------------------------------------------- sprites

  function Sprites(theme, doc) {
    this.theme = theme;
    this.doc = doc || root.document;
    this.cache = {};
    this.count = 0;
    this.night = !!theme.lightsOn;
    var lit = theme.lit;
    this.L = function (hex) { return lit(hex); };
    /** Colour of something that emits light: unaffected by darkness once lights are on. */
    this.G = this.night ? function (hex) { return hex; } : function (hex) { return lit(hex); };
  }

  /** Create (once) a sprite that is w by h metres. draw(pen) paints it. */
  Sprites.prototype.make = function (key, w, h, draw, maxPx) {
    var hit = this.cache[key];
    if (hit) return hit;
    var limit = maxPx || 256;
    var s = Math.min(96, limit / Math.max(w, h));
    var canvas = this.doc.createElement('canvas');
    canvas.width = Math.max(2, Math.ceil(w * s));
    canvas.height = Math.max(2, Math.ceil(h * s));
    var ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.lineJoin = 'round';
      draw.call(this, new Pen(ctx, w, h, s), ctx);
    }
    hit = this.cache[key] = { img: canvas, w: w, h: h };
    this.count++;
    return hit;
  };

  Sprites.prototype.dispose = function () {
    for (var k in this.cache) {
      var c = this.cache[k].img;
      c.width = c.height = 1;     // release the backing store promptly
    }
    this.cache = {};
    this.count = 0;
  };

  Sprites.variantsOf = function (kind) { return VARIANTS[kind] || 1; };

  // -------------------------------------------------------------- vehicles

  Sprites.prototype._rickshaw = function (p, skin, front) {
    var L = this.L, G = this.G;
    var body = L(skin.body), can = L(skin.canopy), stripe = L(skin.stripe || skin.canopy), dark = L(DARK);
    p.rect(-0.7, 0, 0.17, 0.54, dark, 0.05);
    p.rect(0.53, 0, 0.17, 0.54, dark, 0.05);
    if (front) p.rect(-0.08, 0, 0.16, 0.56, dark, 0.05);
    p.rect(-0.62, 0.3, 1.24, 0.14, dark);
    p.rect(-0.65, 0.4, 1.3, 0.66, body, 0.09);
    p.rect(-0.65, 0.4, 1.3, 0.12, U.shade(body, -0.25));
    p.rect(-0.66, 0.9, 1.32, 0.07, stripe);
    p.rect(-0.67, 1.03, 1.34, 0.76, can, 0.05);
    p.rect(-0.7, 1.72, 1.4, 0.15, can, 0.07);
    p.rect(-0.7, 1.72, 1.4, 0.035, U.shade(can, -0.28));
    if (front) {
      p.rect(-0.52, 1.1, 1.04, 0.58, L('#27323c'), 0.04);
      p.rect(-0.2, 1.12, 0.4, 0.44, L('#b59a6a'), 0.08);
      p.ell(0, 1.6, 0.11, 0.11, L(SKIN));
      p.rect(-0.45, 0.62, 0.9, 0.4, body, 0.16);
      p.ell(0, 0.92, 0.12, 0.12, G('#fff3c2'));
      p.rect(-0.47, 0.86, 0.1, 0.07, G('#ff9d1a'));
      p.rect(0.37, 0.86, 0.1, 0.07, G('#ff9d1a'));
    } else {
      p.rect(-0.37, 1.32, 0.74, 0.3, L('#1d2228'), 0.04);
      p.rect(-0.58, 0.79, 0.16, 0.1, G(this.night ? '#ff3a2a' : '#a01818'));
      p.rect(0.42, 0.79, 0.16, 0.1, G(this.night ? '#ff3a2a' : '#a01818'));
      p.rect(-0.55, 0.92, 0.1, 0.07, L('#8a5a10'));
      p.rect(0.45, 0.92, 0.1, 0.07, L('#8a5a10'));
      p.rect(-0.28, 0.55, 0.56, 0.16, L('#f4c20d'), 0.02);
      p.text('GJ 01 AR 2026', 0, 0.63, 0.085, L('#111111'), { maxW: 0.52 });
    }
  };

  /** The player's rickshaw seen from behind. */
  Sprites.prototype.player = function (skin) {
    return this.make('player:' + skin.id, 1.6, 1.95, function (p) { this._rickshaw(p, skin, false); }, 300);
  };

  Sprites.prototype._lights = function (p, x, y, w, h, front) {
    var col = front ? this.G('#fff3c2') : this.G(this.night ? '#ff3a2a' : '#a01818');
    p.rect(-x - w / 2, y, w, h, col, h * 0.3);
    p.rect(x - w / 2, y, w, h, col, h * 0.3);
  };

  Sprites.prototype._rider = function (p, y, shirt, helmet, front) {
    var L = this.L;
    p.rect(-0.23, y, 0.46, 0.58, L(shirt), 0.1);
    p.rect(-0.33, y + 0.2, 0.12, 0.34, L(shirt), 0.05);
    p.rect(0.21, y + 0.2, 0.12, 0.34, L(shirt), 0.05);
    p.ell(0, y + 0.7, 0.13, 0.14, L(SKIN));
    if (helmet) { p.dome(0, y + 0.68, 0.16, 0.19, L(helmet)); if (front) p.rect(-0.11, y + 0.62, 0.22, 0.08, L('#20262e')); }
    else p.dome(0, y + 0.74, 0.14, 0.12, L('#151515'));
  };

  /** Traffic seen from behind (front = false) or head-on (oncoming lanes). */
  Sprites.prototype.vehicle = function (kind, variant, front) {
    var n = VARIANTS[kind] || 1, v = variant % n, L = this.L, G = this.G, self = this;
    var key = 'v:' + kind + ':' + v + (front ? 'f' : 'r');
    switch (kind) {
      case 'auto':
        return this.make(key, 1.6, 1.95, function (p) { self._rickshaw(p, AAR.Garage.skins[0], front); });
      case 'car':
        return this.make(key, 1.9, 1.6, function (p) {
          var c = L(CAR_COLORS[v]), d = U.shade(c, -0.3);
          p.rect(-0.85, 0.02, 0.24, 0.6, L(DARK), 0.06);
          p.rect(0.61, 0.02, 0.24, 0.6, L(DARK), 0.06);
          p.rect(-0.85, 0.3, 1.7, 0.66, c, 0.14);
          p.rect(-0.85, 0.3, 1.7, 0.18, d, 0.08);
          p.poly([-0.78, 0.92, -0.62, 1.46, 0.62, 1.46, 0.78, 0.92], c);
          p.poly([-0.66, 0.96, -0.54, 1.38, 0.54, 1.38, 0.66, 0.96], L(front ? '#3a4a5a' : '#1c2530'));
          self._lights(p, 0.62, 0.68, 0.3, 0.14, front);
          p.rect(-0.26, 0.4, 0.52, 0.15, L(front ? '#f4f4f4' : '#f4c20d'), 0.02);
          if (front) p.rect(-0.4, 0.6, 0.8, 0.1, L('#15171a'), 0.03);
        });
      case 'bus':
        return this.make(key, 2.7, 3.2, function (p) {
          var c = L('#c62828'), cream = L('#f3e9d2');
          p.rect(-1.2, 0, 0.34, 0.6, L(DARK), 0.06);
          p.rect(0.86, 0, 0.34, 0.6, L(DARK), 0.06);
          p.rect(-1.25, 0.34, 2.5, 2.76, c, 0.16);
          p.rect(-1.25, 1.3, 2.5, 0.34, cream);
          p.rect(-1.08, front ? 1.7 : 1.9, 2.16, front ? 1.1 : 0.8, L(front ? '#3a4a5a' : '#1c2530'), 0.08);
          p.rect(-0.8, 2.86, 1.6, 0.2, L('#15171a'), 0.04);
          p.text(front ? 'AMTS 45' : 'AMTS', 0, 2.96, 0.17, G('#ffb300'));
          p.text('એ.એમ.ટી.એસ.', 0, 1.47, 0.22, L('#8a1414'), { font: AAR.GUJARATI_FONT });
          self._lights(p, 0.98, 0.78, 0.3, 0.2, front);
          p.rect(-0.34, 0.5, 0.68, 0.18, L('#f4c20d'), 0.02);
          p.rect(-1.25, 0.34, 2.5, 0.14, L('#2a2a2e'));
        });
      case 'truck':
        return this.make(key, 2.6, 3.1, function (p) {
          var cols = ['#e07a1f', '#2f6db0', '#b8342a', '#3d8a4a'], c = L(cols[v]);
          p.rect(-1.16, 0, 0.36, 0.66, L(DARK), 0.06);
          p.rect(0.8, 0, 0.36, 0.66, L(DARK), 0.06);
          if (front) {
            p.rect(-1.2, 0.4, 2.4, 2.3, c, 0.14);
            p.rect(-1.04, 1.5, 2.08, 0.9, L('#3a4a5a'), 0.06);
            p.rect(-1.2, 2.5, 2.4, 0.45, L('#f2c014'), 0.1);
            p.text('જય માતાજી', 0, 2.72, 0.24, L('#8a1414'), { font: AAR.GUJARATI_FONT });
            p.rect(-0.7, 0.66, 1.4, 0.5, L('#20242c'), 0.05);
          } else {
            p.rect(-1.2, 0.7, 2.4, 2.3, L('#6b4a2a'), 0.05);
            p.rect(-1.12, 0.8, 2.24, 2.1, c, 0.04);
            for (var i = -3; i <= 3; i++) p.rect(i * 0.32 - 0.02, 0.8, 0.04, 2.1, U.shade(c, -0.25));
            p.rect(-1.12, 1.55, 2.24, 0.5, L('#f2c014'));
            p.text('HORN OK PLEASE', 0, 1.8, 0.2, L('#8a1414'), { maxW: 2.1 });
            p.ell(-0.75, 2.45, 0.22, 0.22, L('#f2c014'));
            p.ell(0.75, 2.45, 0.22, 0.22, L('#f2c014'));
            p.rect(-1.2, 0.44, 2.4, 0.3, L('#2a2a2e'));
          }
          self._lights(p, 0.95, 0.5, 0.26, 0.16, front);
          p.rect(-0.3, 0.46, 0.6, 0.16, L('#f4c20d'), 0.02);
        });
      case 'bike':
        return this.make(key, 1.0, 1.75, function (p) {
          p.rect(-0.07, 0, 0.14, 0.66, L(DARK), 0.06);
          p.rect(-0.16, 0.5, 0.32, 0.4, L(CAR_COLORS[(v + 2) % 8]), 0.08);
          p.rect(-0.34, 0.92, 0.68, 0.05, L('#9aa0a8'));
          self._rider(p, 0.82, SHIRTS[v], v % 2 ? '#2a2a2e' : null, front);
          p.rect(-0.07, 0.6, 0.14, 0.1, front ? G('#fff3c2') : G(self.night ? '#ff3a2a' : '#a01818'), 0.03);
          p.rect(-0.2, 0.32, 0.12, 0.4, L('#2b2f3a'), 0.05);
          p.rect(0.08, 0.32, 0.12, 0.4, L('#2b2f3a'), 0.05);
        });
      case 'scooter':
        return this.make(key, 1.0, 1.7, function (p) {
          var c = L(['#e8e2d0', '#3fa7d6', '#d94f4f', '#8e5bd1', '#f0a030', '#4caf50', '#f06292', '#9aa0a8'][v]);
          p.rect(-0.07, 0, 0.14, 0.46, L(DARK), 0.06);
          p.rect(-0.3, 0.26, 0.6, 0.56, c, 0.16);
          p.rect(-0.3, 0.76, 0.6, 0.1, L('#2a2a2e'), 0.04);
          if (v % 3 === 1 && !front) p.rect(-0.3, 0.9, 0.6, 0.6, L(SHIRTS[(v + 5) % 8]), 0.16);
          self._rider(p, 0.78, SHIRTS[(v + 3) % 8], v % 3 === 0 ? '#c0392b' : null, front);
          p.rect(-0.08, 0.5, 0.16, 0.1, front ? G('#fff3c2') : G(self.night ? '#ff3a2a' : '#a01818'), 0.03);
        });
      case 'cow':
        return this.make(key, 2.3, 1.7, function (p) {
          var coat = L(['#efe9dc', '#8a5a3a', '#d8d2c4'][v]), spot = L(['#5a4030', '#4a2d1c', '#9a8f7c'][v]);
          [-0.7, -0.45, 0.4, 0.66].forEach(function (x) { p.rect(x, 0, 0.13, 0.72, coat, 0.04); });
          p.rect(-0.85, 0.6, 1.6, 0.66, coat, 0.3);
          p.ell(-0.55, 1.28, 0.26, 0.16, coat);
          p.ell(-0.2, 0.98, 0.26, 0.17, spot);
          p.ell(0.4, 0.84, 0.18, 0.13, spot);
          p.rect(0.6, 0.9, 0.36, 0.5, coat, 0.14);
          p.rect(0.7, 0.72, 0.4, 0.36, coat, 0.13);
          p.ell(1.02, 0.82, 0.1, 0.09, L('#d99a9a'));
          p.line(0.74, 1.4, 0.66, 1.58, 0.05, L('#d8cdb0'));
          p.line(0.9, 1.4, 1.0, 1.56, 0.05, L('#d8cdb0'));
          p.ell(0.88, 0.98, 0.035, 0.035, L('#111111'));
          p.line(-0.85, 1.1, -1.0, 0.5, 0.04, coat);
        });
      case 'barrier':
        return this.make(key, 2.4, 1.2, function (p, ctx) {
          p.rect(-1.0, 0, 0.1, 1.1, L('#8a8f98'));
          p.rect(0.9, 0, 0.1, 1.1, L('#8a8f98'));
          p.rect(-1.1, 0.55, 2.2, 0.5, L('#ffd21f'), 0.03);
          ctx.save();
          ctx.beginPath();
          ctx.rect(p.X(-1.1), p.Y(1.05), 2.2 * p.s, 0.5 * p.s);
          ctx.clip();
          for (var i = -6; i < 8; i += 2) p.poly([i * 0.2, 0.55, i * 0.2 + 0.2, 0.55, i * 0.2 + 0.5, 1.05, i * 0.2 + 0.3, 1.05], L('#20242c'));
          ctx.restore();
          p.ell(-0.95, 1.12, 0.07, 0.07, G('#ff5a1a'));
          p.ell(0.95, 1.12, 0.07, 0.07, G('#ff5a1a'));
        });
      default:
        return this.make('v:cone', 0.6, 0.75, function (p) {
          p.rect(-0.27, 0, 0.54, 0.07, L('#20242c'));
          p.poly([-0.2, 0.07, 0.2, 0.07, 0.05, 0.72, -0.05, 0.72], L('#ff6a1a'));
          p.poly([-0.145, 0.3, 0.145, 0.3, 0.105, 0.46, -0.105, 0.46], L('#ffffff'));
        });
    }
  };

  // --------------------------------------------------------------- pickups

  Sprites.prototype.pickup = function (type) {
    var G = this.G;
    return this.make('p:' + type, 1.2, 1.2, function (p, ctx) {
      var cx = p.X(0), cy = p.Y(0.6), r = 0.46 * p.s;
      function disc(inner, outer, rim) {
        var g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
        g.addColorStop(0, inner);
        g.addColorStop(1, outer);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, TWO_PI); ctx.fill();
        ctx.strokeStyle = rim; ctx.lineWidth = Math.max(1, r * 0.1); ctx.stroke();
      }
      if (type === 'coin') {
        disc('#fff6b0', '#f2b90f', '#b37f00');
        p.text('₹', 0, 0.58, 0.56, '#8a5a00');
      } else if (type === 'fuel') {
        p.rect(-0.3, 0.16, 0.6, 0.78, G('#1fae54'), 0.08);
        p.rect(-0.14, 0.92, 0.28, 0.12, G('#d8dde2'), 0.03);
        p.rect(-0.22, 0.46, 0.44, 0.26, '#ffffff', 0.04);
        p.text('CNG', 0, 0.59, 0.17, '#0f7a37');
      } else if (type === 'boost') {
        disc('#fff1c2', '#ff7a1a', '#c74a00');
        p.poly([0.06, 0.96, -0.2, 0.56, -0.02, 0.56, -0.1, 0.22, 0.2, 0.66, 0.02, 0.66], '#ffffff');
      } else if (type === 'shield') {
        disc('#e6fbff', '#2fa8f0', '#1470b8');
        p.poly([0, 0.92, 0.24, 0.8, 0.22, 0.52, 0, 0.3, -0.22, 0.52, -0.24, 0.8], '#ffffff');
      } else {
        disc('#ffe1f8', '#f03fc4', '#a8178a');
        p.text('x2', 0, 0.6, 0.44, '#ffffff');
      }
    }, 128);
  };

  /** Soft round glow used for lamps, headlights and particles. */
  Sprites.prototype.glow = function (color) {
    return this.make('glow:' + color, 1, 1, function (p, ctx) {
      var s = p.s, g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, U.rgba(color, 1));
      g.addColorStop(0.25, U.rgba(color, 0.55));
      g.addColorStop(1, U.rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }, 64);
  };

  // --------------------------------------------------------------- scenery

  /** Shop sign / name board with Gujarati lettering. */
  Sprites.prototype.sign = function (text, variant) {
    var neon = this.theme.neon, col = neon[variant % neon.length], night = this.night, L = this.L;
    return this.make('sign:' + text + ':' + (variant % neon.length), 4, 1, function (p, ctx) {
      var bg = night ? U.shade(col, -0.78) : L(U.shade(col, -0.35));
      p.rect(-2, 0, 4, 1, night ? col : L('#f4f1e8'), 0.1);
      p.rect(-1.9, 0.1, 3.8, 0.8, bg, 0.07);
      if (night) { ctx.shadowColor = col; ctx.shadowBlur = p.s * 0.12; }
      p.text(text || 'દુકાન', 0, 0.48, 0.56, night ? U.shade(col, 0.45) : '#ffffff', { font: AAR.GUJARATI_FONT, maxW: 3.6 });
      ctx.shadowBlur = 0;
    }, 256);
  };

  Sprites.prototype._tree = function (p, x, base, h, spread, tone) {
    var L = this.L;
    p.rect(x - h * 0.03, base, h * 0.06, h * 0.5, L('#5d4126'));
    var g1 = L(U.shade('#2f7d32', tone)), g2 = L(U.shade('#3f9a3c', tone)), g3 = L(U.shade('#58b04a', tone));
    p.ell(x, base + h * 0.62, spread * 0.5, h * 0.3, g1);
    p.ell(x - spread * 0.22, base + h * 0.56, spread * 0.3, h * 0.2, g2);
    p.ell(x + spread * 0.2, base + h * 0.7, spread * 0.3, h * 0.2, g2);
    p.ell(x - spread * 0.05, base + h * 0.8, spread * 0.26, h * 0.16, g3);
  };

  Sprites.prototype._person = function (p, x, y, v, scale) {
    var L = this.L, s = scale || 1, shirt = L(SHIRTS[v % 8]);
    var sari = v % 3 === 0;
    p.rect(x - 0.13 * s, y, 0.11 * s, 0.82 * s, L(sari ? SHIRTS[(v + 3) % 8] : '#2b2f3a'), 0.03 * s);
    p.rect(x + 0.02 * s, y, 0.11 * s, 0.82 * s, L(sari ? SHIRTS[(v + 3) % 8] : '#2b2f3a'), 0.03 * s);
    if (sari) p.poly([x - 0.2 * s, y + 0.02 * s, x + 0.2 * s, y + 0.02 * s, x + 0.14 * s, y + 0.86 * s, x - 0.14 * s, y + 0.86 * s], L(SHIRTS[(v + 3) % 8]));
    p.rect(x - 0.19 * s, y + 0.78 * s, 0.38 * s, 0.6 * s, shirt, 0.08 * s);
    p.rect(x - 0.27 * s, y + 0.84 * s, 0.09 * s, 0.5 * s, shirt, 0.04 * s);
    p.rect(x + 0.18 * s, y + 0.84 * s, 0.09 * s, 0.5 * s, shirt, 0.04 * s);
    p.ell(x, y + 1.52 * s, 0.12 * s, 0.13 * s, L(SKIN));
    p.dome(x, y + 1.55 * s, 0.13 * s, 0.12 * s, L('#17120f'));
  };

  /** Footpath and parkland objects, drawn as upright sprites. */
  Sprites.prototype.scenery = function (item) {
    var L = this.L, G = this.G, self = this, v = item.variant, theme = this.theme, night = this.night;
    switch (item.type) {
      case 'tree':
        return this.make('tree:' + (v % 3), 6, 9, function (p) { self._tree(p, 0, 0, 8.8, 5.6, (v % 3 - 1) * 0.12); });
      case 'palm':
        return this.make('palm:' + (v % 2), 5, 10.5, function (p) {
          p.poly([-0.16, 0, 0.16, 0, 0.1 + (v % 2) * 0.3, 8.6, -0.06 + (v % 2) * 0.3, 8.6], L('#7a6248'));
          var cx = (v % 2) * 0.3, cy = 8.6, frond = L('#3f8f3a'), frond2 = L('#2f7431');
          for (var i = 0; i < 9; i++) {
            var a = Math.PI * (0.05 + i / 8 * 0.9), len = 2.1 + (i % 3) * 0.25;
            var ex = cx + Math.cos(a) * len, ey = cy + Math.sin(a) * len * 0.6 - 0.5 * Math.abs(Math.cos(a));
            p.poly([cx, cy, cx + Math.cos(a) * len * 0.5, cy + Math.sin(a) * len * 0.62 + 0.3, ex, ey,
              cx + Math.cos(a) * len * 0.5, cy + Math.sin(a) * len * 0.3], i % 2 ? frond : frond2);
          }
          p.ell(cx, cy, 0.3, 0.26, L('#6b4a2a'));
        });
      case 'stall':
        return this.make('stall:' + (v % 4), 3, 3, function (p) {
          var c = L(['#e53935', '#1e88e5', '#fdd835', '#43a047'][v % 4]);
          p.ring(-0.85, 0.34, 0.3, 0.07, L('#2a2a2e'));
          p.ring(0.85, 0.34, 0.3, 0.07, L('#2a2a2e'));
          p.rect(-1.25, 0.6, 2.5, 0.5, L('#8a6238'), 0.04);
          p.rect(-1.25, 1.0, 2.5, 0.1, L('#a87c48'));
          p.rect(-1.2, 1.1, 0.07, 1.4, L('#6b6f78'));
          p.rect(1.13, 1.1, 0.07, 1.4, L('#6b6f78'));
          for (var i = 0; i < 6; i++) p.ell(-0.95 + i * 0.38, 1.22, 0.16, 0.14, L(['#ff9800', '#8bc34a', '#f44336', '#ffeb3b', '#795548', '#ffffff'][(i + v) % 6]));
          p.poly([-1.45, 2.4, 1.45, 2.4, 1.25, 2.85, -1.25, 2.85], c);
          for (i = 0; i < 4; i++) p.poly([-1.45 + i * 0.73 + 0.36, 2.4, -1.45 + i * 0.73 + 0.72, 2.4, -1.25 + i * 0.625 + 0.62, 2.85, -1.25 + i * 0.625 + 0.31, 2.85], L('#ffffff'));
          if (night) p.ell(0, 2.3, 0.1, 0.1, G('#fff1b8'));
          self._person(p, 0.1, 0.95, v + 2, 0.82);
        });
      case 'pedestrian':
        return this.make('ped:' + v, 0.9, 1.75, function (p) { self._person(p, 0, 0, v, 1); }, 128);
      case 'bench':
        return this.make('bench', 2, 1, function (p) {
          p.rect(-0.8, 0, 0.08, 0.45, L('#3a3d44'));
          p.rect(0.72, 0, 0.08, 0.45, L('#3a3d44'));
          p.rect(-0.9, 0.4, 1.8, 0.09, L('#8a5a2c'), 0.02);
          p.rect(-0.9, 0.58, 1.8, 0.1, L('#9a6a36'), 0.02);
          p.rect(-0.9, 0.74, 1.8, 0.1, L('#9a6a36'), 0.02);
        }, 128);
      case 'streetlight':
        // Drawn for the left side of the road; the renderer mirrors it on the right.
        return this.make('lamp', 2.8, 8.2, function (p) {
          p.rect(-1.3, 0, 0.16, 7.8, L('#5a6170'));
          p.rect(-1.36, 0, 0.28, 0.6, L('#474c58'));
          p.line(-1.22, 7.75, 1.0, 7.95, 0.1, L('#5a6170'));
          p.rect(0.55, 7.78, 0.7, 0.16, L('#3c4049'), 0.05);
          p.rect(0.6, 7.72, 0.6, 0.08, G('#fff1b8'), 0.03);
        });
      case 'signal':
        return this.make('signal', 1.4, 5.6, function (p) {
          p.rect(-0.08, 0, 0.16, 4.2, L('#3c4049'));
          p.rect(-0.3, 4.0, 0.6, 1.5, L('#20242c'), 0.08);
          p.ell(0, 5.15, 0.17, 0.17, L('#3a0d0d'));
          p.ell(0, 4.75, 0.17, 0.17, L('#3a2a08'));
          p.ell(0, 4.35, 0.17, 0.17, L('#0d3a17'));
        }, 200);
      case 'billboard':
        return this.make('bb:' + item.sign + ':' + (v % 4), 9.4, 12, function (p, ctx) {
          var c = theme.neon[v % theme.neon.length], bg = ['#14315e', '#5e1431', '#0f4d3a', '#4a2a0f'][v % 4];
          p.rect(-2.6, 0, 0.3, 8, L('#4a4f5a'));
          p.rect(2.3, 0, 0.3, 8, L('#4a4f5a'));
          p.rect(-4.6, 7.6, 9.2, 4.3, L('#2a2e36'), 0.1);
          p.rect(-4.4, 7.8, 8.8, 3.9, G(bg), 0.06);
          p.rect(-4.4, 7.8, 8.8, 0.9, G(c));
          if (night) { ctx.shadowColor = c; ctx.shadowBlur = p.s * 0.3; }
          p.text(item.sign || 'અમદાવાદ', 0, 10.3, 1.7, G('#ffffff'), { font: AAR.GUJARATI_FONT, maxW: 8.2 });
          ctx.shadowBlur = 0;
          p.text('AHMEDABAD', 0, 8.25, 0.55, G('#16181c'), { maxW: 8 });
        }, 320);
      case 'park':
        return this.make('park:' + (v % 3), 10.4, 12, function (p) {
          self._tree(p, -3.1, 0, 9 + (v % 3), 5.4, -0.1);
          self._tree(p, 2.6, 0, 11 - (v % 3), 6, 0.08);
          self._tree(p, 0, 0, 7.5, 4.6, 0);
          p.ell(-4, 0.7, 1.3, 0.8, L('#3f8f3a'));
          p.ell(4.1, 0.6, 1.2, 0.7, L('#4fa046'));
          p.rect(-5.2, 1.0, 10.4, 0.08, L('#2a2e36'));
          p.rect(-5.2, 0.3, 10.4, 0.06, L('#2a2e36'));
          for (var i = 0; i <= 26; i++) p.rect(-5.2 + i * 0.4 - 0.025, 0, 0.05, 1.15, L('#2a2e36'));
        }, 320);
    }
    return null;
  };

  /** Road-facing wall of a building (w by h metres), used as a wall texture. */
  Sprites.prototype.facade = function (item) {
    var L = this.L, G = this.G, night = this.night, self = this, theme = this.theme;
    var v = item.variant, type = item.type, w = item.w, h = item.h;
    var limit = type === 'tower' ? 520 : type === 'apartment' ? 420 : type === 'oldHouse' ? 300 : 230;
    return this.make('f:' + type + ':' + v, w, h, function (p, ctx) {
      var c = L(item.color), dark = U.shade(c, -0.25), lit = G('#ffd98a'), glass = L('#35506b');
      var x0 = -w / 2, i, j, fl, y;
      function win(x, yy, ww, hh, seed) { p.rect(x, yy, ww, hh, night && U.hash(v, seed, 7) < 0.55 ? lit : glass); }
      p.rect(x0, 0, w, h, c);
      switch (type) {
        case 'shop':
          for (i = 0; i < 2; i++) {
            var bx = x0 + 0.4 + i * 4.8, open = (v + i) % 3 !== 0;
            p.rect(bx, 0, 4.4, 2.9, open ? (night ? lit : L('#2a2f38')) : L('#8a8f98'));
            if (open) {
              for (j = 0; j < 4; j++) p.rect(bx + 0.3 + j * 1.0, 0.2, 0.7, 0.9 + ((v + j) % 3) * 0.4, L(SHIRTS[(v + i * 3 + j) % 8]));
            } else {
              for (j = 1; j < 8; j++) p.rect(bx, j * 0.36, 4.4, 0.05, L('#6b6f78'));
            }
          }
          p.rect(x0, 2.9, w, 0.35, L(theme.neon[v % theme.neon.length]));
          ctx.drawImage(self.sign(item.sign, v).img, p.X(-3.2), p.Y(4.55), 6.4 * p.s, 1.25 * p.s);
          if (h > 5.6) for (j = 0; j < 4; j++) win(x0 + 0.9 + j * 2.3, 5.0, 1.3, Math.min(1.5, h - 5.5), j);
          p.rect(x0, h - 0.25, w, 0.25, dark);
          break;
        case 'oldHouse':
          var wood = L('#5a3a22'), shutter = L(['#2f6b5a', '#2a5a8a', '#7a3a2a', '#3a6b3a'][v % 4]);
          p.rect(x0, 0, w, 0.5, L('#8a7f70'));
          for (i = 0; i < 3; i++) p.arch(x0 + 1.7 + i * 3.3, 0.5, 1.5, 2.5, i === 1 && night ? lit : wood);
          for (i = 0; i < 10; i++) p.rect(x0 + 0.3 + i * 1.0, 3.0, 0.16, 0.4, wood);
          p.rect(x0, 3.4, w, 0.3, wood);
          p.rect(x0, 4.5, w, 0.09, wood);
          for (i = 0; i < 24; i++) p.rect(x0 + i * 0.42, 3.7, 0.08, 0.85, wood);
          for (j = 0; 5.0 + j * 3 + 2.3 < h; j++) {
            for (i = 0; i < 3; i++) {
              var wx = x0 + 1.0 + i * 3.2, wy = 5.0 + j * 3;
              p.rect(wx - 0.12, wy - 0.12, 1.94, 2.04, wood);
              p.rect(wx, wy, 0.8, 1.8, shutter);
              p.rect(wx + 0.9, wy, 0.8, 1.8, night && U.hash(v, j * 8 + i, 7) < 0.6 ? lit : shutter);
            }
          }
          p.rect(x0, h - 0.4, w, 0.4, wood);
          break;
        case 'tower':
          var g1 = L(U.mixHex(item.color, '#2f5f9a', 0.6));
          p.rect(x0, 0, w, h, L('#1f3550'));
          fl = Math.floor((h - 5.2) / 3.2);
          for (j = 0; j < fl; j++) {
            for (i = 0; i < 5; i++) {
              var on = night && U.hash(v * 31 + j, i, 3) < 0.45;
              p.rect(x0 + 0.25 + i * 1.92, 4.6 + j * 3.2, 1.68, 2.5, on ? lit : ((i + j + v) % 5 === 0 ? U.shade(g1, 0.18) : g1));
            }
          }
          p.rect(x0, 0, w, 4.2, L('#20303f'));
          p.rect(x0 + 3, 0, 4, 3.2, night ? lit : L('#6f93b5'));
          p.rect(x0, 4.0, w, 0.3, L('#c9ccd1'));
          p.rect(x0, h - 0.6, w, 0.6, L('#15253a'));
          break;
        case 'apartment':
          fl = Math.floor((h - 1.1) / 3);
          for (j = 0; j < fl; j++) {
            y = 0.6 + j * 3;
            for (i = 0; i < 3; i++) {
              var ax = x0 + 0.5 + i * 3.2;
              win(ax, y + 0.9, 1.3, 1.5, j * 8 + i);
              p.rect(ax + 1.5, y + 0.4, 1.4, 2.0, L('#3a3028'));
              p.rect(ax + 1.35, y + 0.3, 1.7, 0.9, dark);
              if ((v + i + j) % 4 === 0) p.rect(ax + 1.5, y + 0.65, 0.9, 0.5, L(SHIRTS[(i + j + v) % 8]));
            }
            p.rect(x0, y + 2.85, w, 0.15, dark);
          }
          p.rect(x0, 0, w, 0.6, L('#7a7468'));
          p.rect(x0, h - 0.5, w, 0.5, dark);
          break;
        default: // compound wall
          p.rect(x0, 0, w, h, L('#d8d2c4'));
          p.rect(x0, h - 0.22, w, 0.22, L('#9a3a2a'));
          p.rect(x0, 0, w, 0.3, L('#8a8478'));
          if (v % 2 === 0) {
            p.rect(x0 + 1.5, 0.45, 7, 1.4, L(['#1f4e8c', '#b8342a', '#2f6b4f', '#e07a1f'][(v >> 1) % 4]));
            p.text(item.sign || 'અમદાવાદ', 0, 1.13, 0.95, L('#ffffff'), { font: AAR.GUJARATI_FONT, maxW: 6.4 });
          } else {
            for (i = 0; i < 5; i++) p.rect(x0 + i * 2, 0.3, 0.12, h - 0.52, L('#b9b3a4'));
          }
      }
    }, limit);
  };

  // ------------------------------------------------------------- landmarks

  /**
   * Landmarks as flat, camera-facing pictures. Gateways and bridges span
   * the road, with a transparent opening the player drives through.
   */
  Sprites.prototype.landmark = function (item, track) {
    var L = this.L, G = this.G, self = this, night = this.night, theme = this.theme;
    var hw = track.halfWidth, fp = track.footpath, id = item.id, h = item.h;
    var lit = G('#ffd98a'), glass = L('#35506b');
    var GU = { font: AAR.GUJARATI_FONT };

    function windows(p, x, y, w, hh, cols, rows, seed) {
      var cw = w / cols, rh = hh / rows;
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
        var on = night && U.hash(seed, r, c) < 0.55;
        p.rect(x + c * cw + cw * 0.18, y + r * rh + rh * 0.22, cw * 0.64, rh * 0.56, on ? lit : glass);
      }
    }

    if (item.over) {
      var span = hw + fp, W = span * 2 + 6, pier = 2.4;
      return this.make('lm:' + id, W, h + 1, function (p, ctx) {
        var stone, i;
        switch (id) {
          case 'teenDarwaza':
            stone = L('#c79a63');
            p.rect(-span - pier, 0, W - 1.2, h * 0.86, stone);
            p.rect(-span - pier, h * 0.8, W - 1.2, h * 0.08, L('#a97e4c'));
            for (i = 0; i < 13; i++) p.rect(-span - pier + i * (W - 1.2) / 13 + 0.2, h * 0.86, (W - 1.2) / 13 - 0.6, h * 0.1, stone);
            p.cut(function () {
              p.arch(0, 0, hw * 2 - 1.4, h * 0.68, '#000', true);
              p.arch(-hw - fp / 2 - 0.4, 0, fp + 0.2, h * 0.5, '#000', true);
              p.arch(hw + fp / 2 + 0.4, 0, fp + 0.2, h * 0.5, '#000', true);
            });
            [-hw + 0.1, hw - 0.1].forEach(function (x) {
              p.rect(x - 0.45, 0, 0.9, h * 0.82, L('#b58a56'));
              p.rect(x - 0.6, h * 0.6, 1.2, 0.3, L('#a97e4c'));
            });
            p.text('ત્રણ દરવાજા', 0, h * 0.75, 0.9, L('#5a3a1a'), GU);
            break;
          case 'kankariaGate':
            stone = L('#e8cfa8');
            p.rect(-span - pier, 0, W - 1.2, h * 0.8, stone);
            p.rect(-span - pier, h * 0.72, W - 1.2, h * 0.08, L('#c4564a'));
            p.cut(function () { p.arch(0, 0, span * 2 - 0.6, h * 0.62, '#000'); });
            [-span - 0.9, span + 0.9].forEach(function (x) {
              p.rect(x - 1.1, h * 0.8, 2.2, h * 0.08, L('#c4564a'));
              p.rect(x - 0.8, h * 0.8, 0.2, h * 0.14, stone); p.rect(x + 0.6, h * 0.8, 0.2, h * 0.14, stone);
              p.dome(x, h * 0.92, 1.1, h * 0.1, L('#d8745e'));
              p.rect(x - 0.05, h * 1.0, 0.1, 0.6, L('#d9b23a'));
            });
            p.dome(0, h * 0.8, 2.4, h * 0.14, L('#d8745e'));
            p.text('KANKARIA LAKEFRONT', 0, h * 0.68, 0.85, L('#7a2a22'), { maxW: span * 1.7 });
            break;
          case 'gardenGate':
            p.rect(-span - 1.3, 0, 1.3, h * 0.78, L('#2f6b3a'));
            p.rect(span, 0, 1.3, h * 0.78, L('#2f6b3a'));
            p.rect(-span - 1.5, h * 0.7, 1.7, 0.4, L('#d9b23a')); p.rect(span - 0.2, h * 0.7, 1.7, 0.4, L('#d9b23a'));
            ctx.strokeStyle = L('#2f6b3a'); ctx.lineWidth = 0.9 * p.s; ctx.beginPath();
            ctx.moveTo(p.X(-span - 0.6), p.Y(h * 0.74)); ctx.quadraticCurveTo(p.X(0), p.Y(h * 1.16), p.X(span + 0.6), p.Y(h * 0.74)); ctx.stroke();
            for (i = -5; i <= 5; i++) p.ell(i * span / 5.2, h * 0.92 - Math.abs(i) * Math.abs(i) * h * 0.007 + 0.5, 0.9, 0.6, L(i % 2 ? '#3f9a3c' : '#58b04a'));
            p.rect(-4.6, h * 0.74, 9.2, 1.5, L('#f4f1e8'), 0.2);
            p.text('LAW GARDEN', 0, h * 0.74 + 0.78, 1.0, L('#1f5a2c'), { maxW: 8.6 });
            break;
          case 'societyGate':
            p.rect(-span - 1.6, 0, 1.6, h * 0.86, L('#efe3c8'));
            p.rect(span, 0, 1.6, h * 0.86, L('#efe3c8'));
            p.rect(-span - 1.6, 0, 1.6, 1.0, L('#8a2f2a')); p.rect(span, 0, 1.6, 1.0, L('#8a2f2a'));
            p.rect(-span - 2.0, h * 0.72, W - 2, h * 0.22, L('#8a2f2a'), 0.2);
            p.rect(-span - 1.6, h * 0.76, W - 2.8, h * 0.14, L('#efe3c8'), 0.1);
            p.text('શ્રીજી રેસિડેન્સી', 0, h * 0.83, h * 0.1, L('#8a2f2a'), { font: AAR.GUJARATI_FONT, maxW: span * 1.8 });
            p.ell(-span - 0.8, h * 0.98, 0.35, 0.35, G('#fff1b8')); p.ell(span + 0.8, h * 0.98, 0.35, 0.35, G('#fff1b8'));
            break;
          case 'flyover':
            stone = L('#b9bbc0');
            p.rect(-span - 2.2, 0, 2.0, h * 0.66, L('#a4a7ad'));
            p.rect(span + 0.2, 0, 2.0, h * 0.66, L('#a4a7ad'));
            p.rect(-W / 2, h * 0.62, W, h * 0.2, stone);
            p.rect(-W / 2, h * 0.62, W, 0.3, L('#8e9197'));
            p.rect(-W / 2, h * 0.82, W, h * 0.1, L('#d2d4d8'));
            for (i = 0; i < 24; i++) p.rect(-W / 2 + i * W / 24, h * 0.82, 0.12, h * 0.1, L('#8e9197'));
            p.rect(-5.2, h * 0.36, 10.4, h * 0.24, L('#0f6b3a'), 0.15);
            p.rect(-5.0, h * 0.38, 10.0, h * 0.2, L('#128447'), 0.1);
            p.text('SG HIGHWAY  ↑  GANDHINAGAR', 0, h * 0.515, 0.62, G('#ffffff'), { maxW: 9.4 });
            p.text('એસ.જી. હાઇવે', 0, h * 0.425, 0.6, G('#ffe98a'), { font: AAR.GUJARATI_FONT, maxW: 9 });
            break;
          case 'atalBridge':
            p.rect(-span - 1.8, 0, 1.4, h * 0.56, L('#8e9197'));
            p.rect(span + 0.4, 0, 1.4, h * 0.56, L('#8e9197'));
            p.rect(-W / 2, h * 0.52, W, h * 0.09, L('#d8dade'));
            ['#e53935', '#fdd835', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa'].forEach(function (c, n) {
              var x0 = -W / 2 + n * W / 6, x1 = x0 + W / 6;
              p.poly([x0, h * 0.61, x1, h * 0.61, x1 - W / 24, h * (0.8 + (n % 2) * 0.14), x0 + W / 24, h * (0.94 - (n % 2) * 0.14)], G(c));
            });
            ctx.strokeStyle = L('#f4f4f4'); ctx.lineWidth = 0.35 * p.s; ctx.beginPath();
            ctx.moveTo(p.X(-W / 2), p.Y(h * 0.61)); ctx.quadraticCurveTo(p.X(0), p.Y(h * 1.3), p.X(W / 2), p.Y(h * 0.61)); ctx.stroke();
            p.text('ATAL BRIDGE', 0, h * 0.565, 0.6, L('#3a3d44'), { maxW: 9 });
            break;
          default: // ellisTruss
            stone = L('#4a5a52');
            p.rect(-span - 1.0, 0, 0.9, h * 0.9, stone);
            p.rect(span + 0.1, 0, 0.9, h * 0.9, stone);
            ctx.strokeStyle = stone; ctx.lineWidth = 0.7 * p.s; ctx.beginPath();
            ctx.moveTo(p.X(-span - 0.55), p.Y(h * 0.6)); ctx.quadraticCurveTo(p.X(0), p.Y(h * 1.32), p.X(span + 0.55), p.Y(h * 0.6)); ctx.stroke();
            p.rect(-span - 1.0, h * 0.58, W - 4, 0.5, stone);
            for (i = -4; i <= 4; i++) {
              var top = h * 0.6 + (1 - (i / 4.6) * (i / 4.6)) * h * 0.35;
              p.line(i * span / 4.6, h * 0.6, i * span / 4.6, top, 0.16, stone);
              if (i < 4) p.line(i * span / 4.6, h * 0.6, (i + 1) * span / 4.6, h * 0.6 + (1 - ((i + 1) / 4.6) * ((i + 1) / 4.6)) * h * 0.35, 0.1, stone);
            }
            p.rect(-3.4, h * 0.63, 6.8, 1.0, L('#1d3b5a'), 0.1);
            p.text('ELLIS BRIDGE · 1892', 0, h * 0.63 + 0.52, 0.55, G('#ffffff'), { maxW: 6.4 });
        }
      }, 640);
    }

    var w = item.w;
    return this.make('lm:' + id, w + 2, h + 2, function (p, ctx) {
      var i, c;
      switch (id) {
        case 'mall':
          p.rect(-w / 2, 0, w, h * 0.9, L('#dfe5ec'));
          p.rect(-w / 2, 0, w * 0.34, h, L('#2f4f7a'));
          windows(p, -w / 2 + 0.6, 4.2, w * 0.34 - 1.2, h - 5.2, 4, 6, 11);
          windows(p, -w / 2 + w * 0.36, 4.2, w * 0.62, h * 0.9 - 9.5, 8, 3, 12);
          p.rect(-w / 2 + w * 0.36, h * 0.9 - 5.2, w * 0.62, 4.4, G('#b3122e'), 0.3);
          p.text('CG SQUARE', -w / 2 + w * 0.67, h * 0.9 - 2.6, 2.4, G('#ffffff'), { maxW: w * 0.58 });
          p.text('MALL · CINEMA · FOOD', -w / 2 + w * 0.67, h * 0.9 - 4.4, 0.9, G('#ffe98a'), { maxW: w * 0.56 });
          p.rect(-w / 2, 0, w, 4, L('#20242c'));
          for (i = 0; i < 7; i++) p.rect(-w / 2 + 0.8 + i * (w - 1.2) / 7, 0.4, (w - 1.2) / 7 - 0.6, 3.2, i === 3 ? G('#fff1b8') : G(['#ffd98a', '#9fe0ff', '#ffc2e0'][i % 3]));
          break;
        case 'corporateTower':
          p.rect(-w / 2, 0, w, h * 0.94, L('#3a5f8a'));
          p.rect(-w / 2 + w * 0.3, h * 0.94, w * 0.4, h * 0.06, L('#2a4668'));
          for (i = 0; i < 17; i++) p.rect(-w / 2 + 0.8, 3 + i * (h * 0.94 - 4) / 17, w - 1.6, (h * 0.94 - 4) / 17 * 0.62, night && U.hash(5, i, 1) < 0.6 ? lit : L('#7fb4dc'));
          for (i = 1; i < 6; i++) p.rect(-w / 2 + i * w / 6 - 0.15, 3, 0.3, h * 0.94 - 4, L('#2a4668'));
          p.rect(-w / 2, 0, w, 3, L('#1c2a3c'));
          p.rect(-1.6, 0, 3.2, 2.6, G('#ffe98a'));
          p.rect(-w / 2 + 2, h * 0.86, w - 4, 3, G('#0f2f5a'));
          p.text('GIFT ONE', 0, h * 0.86 + 1.5, 2, G('#ffffff'), { maxW: w - 5 });
          break;
        case 'jamaMasjid':
          c = L('#d8b27a');
          p.rect(-w / 2, 0, w, h * 0.46, c);
          p.rect(-w / 2, h * 0.43, w, h * 0.04, L('#b98f58'));
          p.rect(-4.4, 0, 8.8, h * 0.62, c);
          [-w / 2 + 3, -w / 2 + 7.6, w / 2 - 7.6, w / 2 - 3].forEach(function (x) { p.arch(x, 0, 3, h * 0.34, L('#5a3f22'), true); p.dome(x, h * 0.46, 1.9, h * 0.09, L('#c9a06a')); });
          p.arch(0, 0, 5, h * 0.5, L('#4a3218'), true);
          p.dome(0, h * 0.62, 3.4, h * 0.13, L('#c9a06a'));
          [-5.3, 5.3].forEach(function (x) {
            p.rect(x - 0.9, 0, 1.8, h * 0.86, L('#c9a06a'));
            for (var k = 1; k < 5; k++) p.rect(x - 1.1, h * 0.17 * k, 2.2, 0.35, L('#a97e4c'));
            p.dome(x, h * 0.86, 1.0, h * 0.07, L('#b98f58'));
            p.rect(x - 0.06, h * 0.92, 0.12, 1.2, L('#d9b23a'));
          });
          break;
        case 'sidiSaiyyed':
          c = L('#c9a878');
          p.rect(-w / 2, 0, w, h * 0.86, c);
          p.rect(-w / 2, h * 0.8, w, h * 0.08, L('#a8875a'));
          for (i = 0; i < 9; i++) p.rect(-w / 2 + i * w / 9 + 0.3, h * 0.88, w / 9 - 0.6, h * 0.08, c);
          [-8.5, 8.5].forEach(function (x) { p.arch(x, 0, 4.6, h * 0.66, L('#4a3520'), true); });
          p.arch(0, 0.8, 6.4, h * 0.68, L('#2e2113'), true);
          // The famous "tree of life" jali.
          var jali = night ? lit : L('#e6cfa4');
          p.line(0, 1.2, 0, h * 0.56, 0.22, jali);
          for (i = 0; i < 5; i++) {
            var yy = 2.2 + i * 1.0, reach = 2.5 - i * 0.36;
            p.line(0, yy, -reach, yy + 1.0, 0.13, jali); p.line(0, yy, reach, yy + 1.0, 0.13, jali);
            p.ell(-reach, yy + 1.1, 0.3, 0.3, jali); p.ell(reach, yy + 1.1, 0.3, 0.3, jali);
          }
          p.text('સીદી સૈયદની જાળી', 0, h * 0.94 + 0.9, 0.9, L('#f4e6c8'), GU);
          break;
        case 'choliMarket':
          for (i = 0; i < 7; i++) {
            var sx = -w / 2 + i * w / 7, sw = w / 7;
            p.rect(sx + 0.1, 0, 0.12, h * 0.8, L('#6b6f78')); p.rect(sx + sw - 0.22, 0, 0.12, h * 0.8, L('#6b6f78'));
            p.poly([sx, h * 0.72, sx + sw, h * 0.72, sx + sw - 0.2, h * 0.98, sx + 0.2, h * 0.98], L(SHIRTS[(i * 3) % 8]));
            p.rect(sx + 0.2, 0, sw - 0.4, 0.9, L('#8a6238'));
            for (var k = 0; k < 3; k++) {
              var cx = sx + 0.7 + k * (sw - 1.4) / 2, col = G(SHIRTS[(i + k * 2 + 1) % 8]);
              p.poly([cx - 0.28, h * 0.66, cx + 0.28, h * 0.66, cx + 0.2, h * 0.5, cx - 0.2, h * 0.5], col);
              p.poly([cx - 0.16, h * 0.5, cx + 0.16, h * 0.5, cx + 0.6, h * 0.2, cx - 0.6, h * 0.2], G(SHIRTS[(i + k * 2 + 4) % 8]));
              p.rect(cx - 0.6, h * 0.2, 1.2, 0.12, G('#ffd21f'));
            }
            if (night) p.ell(sx + sw / 2, h * 0.7, 0.16, 0.16, G('#fff1b8'));
          }
          p.text('ચણિયા ચોળી બજાર', 0, h + 0.9, 1.0, G('#ffe98a'), GU);
          break;
        case 'iskcon':
          c = L('#f4efe4');
          p.rect(-w / 2, 0, w, h * 0.3, c);
          p.rect(-w / 2, h * 0.28, w, h * 0.03, L('#d9b23a'));
          [[-8, 0.66, 3.2], [0, 0.94, 4.2], [8, 0.66, 3.2]].forEach(function (s) {
            var x = s[0], top = h * s[1], r = s[2];
            ctx.fillStyle = c; ctx.beginPath();
            ctx.moveTo(p.X(x - r), p.Y(h * 0.3));
            ctx.bezierCurveTo(p.X(x - r), p.Y(top * 0.8), p.X(x - r * 0.3), p.Y(top * 0.92), p.X(x), p.Y(top));
            ctx.bezierCurveTo(p.X(x + r * 0.3), p.Y(top * 0.92), p.X(x + r), p.Y(top * 0.8), p.X(x + r), p.Y(h * 0.3));
            ctx.closePath(); ctx.fill();
            for (var k = 1; k < 5; k++) p.line(x - r * (1 - k * 0.17), h * 0.3 + (top - h * 0.3) * k * 0.2, x + r * (1 - k * 0.17), h * 0.3 + (top - h * 0.3) * k * 0.2, 0.12, L('#d8cfbd'));
            p.ell(x, top + 0.5, 0.5, 0.6, L('#d9b23a'));
            p.rect(x - 0.05, top + 0.9, 0.1, 1.6, L('#d9b23a'));
            p.poly([x, top + 2.5, x + 1.4, top + 2.1, x, top + 1.7], L('#ff7a1a'));
          });
          for (i = 0; i < 7; i++) p.arch(-w / 2 + 2 + i * (w - 4) / 6, 0, 2.2, h * 0.22, i === 3 ? (night ? lit : L('#7a5a2a')) : L('#b9a88a'));
          break;
        case 'gandhiAshram':
          self._tree(p, -w / 2 + 2, 0, h * 1.25, 6, 0);
          self._tree(p, w / 2 - 1.5, 0, h * 1.1, 5, 0.1);
          p.rect(-w / 2 + 3, 0, w - 6, h * 0.6, L('#f4efe4'));
          p.poly([-w / 2 + 2, h * 0.58, w / 2 - 2, h * 0.58, w / 2 - 4.5, h, -w / 2 + 4.5, h], L('#b5532f'));
          for (i = 0; i < 9; i++) p.line(-w / 2 + 3.4 + i * (w - 6.8) / 8, h * 0.6, -w / 2 + 5 + i * (w - 10) / 8, h * 0.98, 0.07, L('#8f3f22'));
          for (i = 0; i < 8; i++) p.rect(-w / 2 + 3.4 + i * (w - 7.2) / 7, 0, 0.4, h * 0.6, L('#8a6238'));
          p.rect(-w / 2 + 3, 0, w - 6, 0.5, L('#c9b79c'));
          p.ring(0, h * 0.3, 1.0, 0.12, L('#5d4126'));
          for (i = 0; i < 8; i++) p.line(0, h * 0.3, Math.cos(i * Math.PI / 4), h * 0.3 + Math.sin(i * Math.PI / 4), 0.05, L('#5d4126'));
          p.text('સાબરમતી આશ્રમ', 0, h + 1.0, 1.0, L('#f4efe4'), GU);
          break;
        case 'kankariaWheel':
          c = L('#e8eaee');
          var R = h * 0.42, cy = h * 0.54;
          p.line(-6, 0, 0, cy, 0.5, L('#c62828')); p.line(6, 0, 0, cy, 0.5, L('#c62828'));
          p.ring(0, cy, R, 0.4, c); p.ring(0, cy, R * 0.82, 0.16, c);
          for (i = 0; i < 12; i++) {
            var a = i * Math.PI / 6;
            p.line(0, cy, Math.cos(a) * R, cy + Math.sin(a) * R, 0.12, c);
            p.rect(Math.cos(a) * R - 0.9, cy + Math.sin(a) * R - 1.5, 1.8, 1.5, G(SHIRTS[i % 8]), 0.35);
            if (night) p.ell(Math.cos(a + 0.26) * R, cy + Math.sin(a + 0.26) * R, 0.25, 0.25, G('#fff1b8'));
          }
          p.ell(0, cy, 1.1, 1.1, L('#c62828'));
          p.rect(-w / 2, 0, w, 1.6, L('#2f6b3a'));
          p.text('KANKARIA CARNIVAL', 0, 0.8, 1.0, G('#ffe98a'), { maxW: w - 2 });
          break;
        case 'balloon':
          p.line(0, 0, 0, h * 0.62, 0.06, L('#d8dade'));
          p.ell(0, h * 0.8, w * 0.46, h * 0.19, L('#f2c014'));
          ['#e53935', '#1e88e5', '#43a047'].forEach(function (col, n) { p.ell((n - 1) * w * 0.27, h * 0.8, w * 0.07, h * 0.185, L(col)); });
          p.poly([-w * 0.2, h * 0.65, w * 0.2, h * 0.65, 0.6, h * 0.585, -0.6, h * 0.585], L('#c99a1a'));
          p.rect(-0.8, h * 0.55, 1.6, 1.2, L('#8a6238'), 0.15);
          p.text('KANKARIA', 0, h * 0.8, 1.3, L('#ffffff'), { maxW: w * 0.8 });
          break;
        case 'scienceDome':
          p.rect(-w / 2, 0, w, h * 0.16, L('#dfe5ec'));
          p.rect(-w / 2, h * 0.14, w, h * 0.03, L('#1e88e5'));
          var gr = ctx.createRadialGradient(p.X(-3), p.Y(h * 0.68), p.s, p.X(0), p.Y(h * 0.55), h * 0.42 * p.s);
          gr.addColorStop(0, L('#e6f4ff')); gr.addColorStop(0.5, L('#8fb6d8')); gr.addColorStop(1, L('#3f6a94'));
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.X(0), p.Y(h * 0.55), h * 0.42 * p.s, 0, TWO_PI); ctx.fill();
          ctx.save(); ctx.beginPath(); ctx.arc(p.X(0), p.Y(h * 0.55), h * 0.42 * p.s, 0, TWO_PI); ctx.clip();
          for (i = -4; i <= 4; i++) {
            p.line(-w, h * 0.55 + i * h * 0.1, w, h * 0.55 + i * h * 0.1, 0.07, L('#2f5a84'));
            ctx.strokeStyle = L('#2f5a84'); ctx.lineWidth = 0.07 * p.s; ctx.beginPath();
            ctx.ellipse(p.X(0), p.Y(h * 0.55), Math.abs(i) * h * 0.105 * p.s + 1, h * 0.42 * p.s, 0, 0, TWO_PI); ctx.stroke();
          }
          ctx.restore();
          p.rect(-w / 2 + 2, 0.6, w - 4, h * 0.1, G('#0f2f5a'), 0.3);
          p.text('SCIENCE CITY', 0, 0.6 + h * 0.05, h * 0.07, G('#ffffff'), { maxW: w - 6 });
          break;
        case 'rocket':
          p.rect(-w / 2, 0, w, 1.2, L('#8e9197'));
          p.line(w * 0.34, 0, w * 0.34, h * 0.8, 0.3, L('#c62828'));
          for (i = 1; i < 8; i++) p.line(w * 0.34, i * h * 0.1, 1.0, i * h * 0.1, 0.1, L('#c62828'));
          p.rect(-2.3, 1.2, 1.1, h * 0.36, L('#f4f4f4'), 0.3); p.rect(1.2, 1.2, 1.1, h * 0.36, L('#f4f4f4'), 0.3);
          p.poly([-2.3, 1.2 + h * 0.36, -1.2, 1.2 + h * 0.36, -1.75, 1.2 + h * 0.43], L('#e07a1f'));
          p.poly([1.2, 1.2 + h * 0.36, 2.3, 1.2 + h * 0.36, 1.75, 1.2 + h * 0.43], L('#e07a1f'));
          p.rect(-1.2, 1.2, 2.4, h * 0.72, L('#f4f4f4'));
          p.poly([-1.2, 1.2 + h * 0.72, 1.2, 1.2 + h * 0.72, 0, h * 0.99], L('#e07a1f'));
          p.rect(-1.2, h * 0.5, 2.4, 1.0, L('#e07a1f')); p.rect(-1.2, h * 0.28, 2.4, 0.6, L('#1f4e8c'));
          p.text('ISRO', 0, h * 0.4, 0.8, L('#1f4e8c'), { maxW: 2.2 });
          break;
        case 'patang':
          p.rect(-1.5, 0, 3, h * 0.72, L('#c9ccd1'));
          p.rect(-1.5, 0, 0.8, h * 0.72, L('#a4a7ad'));
          p.poly([-2.0, h * 0.7, 2.0, h * 0.7, w / 2, h * 0.9, -w / 2, h * 0.9], L('#d8dade'));
          p.rect(-w / 2, h * 0.9, w, h * 0.035, night ? lit : L('#35506b'));
          p.poly([-w / 2, h * 0.935, w / 2, h * 0.935, w * 0.3, h, -w * 0.3, h], L('#b9bbc0'));
          p.rect(-0.1, h, 0.2, 2, L('#c62828'));
          for (i = 0; i < 9; i++) p.rect(-w / 2 + 0.6 + i * (w - 1.2) / 9, h * 0.9, 0.16, h * 0.035, L('#8e9197'));
          p.text('પતંગ', 0, h * 0.8, 1.6, L('#c62828'), GU);
          break;
        case 'waterTank':
          for (i = 0; i < 4; i++) p.rect(-w * 0.36 + i * w * 0.24 - 0.3, 0, 0.6, h * 0.62, L('#a4a7ad'));
          p.rect(-w * 0.4, h * 0.3, w * 0.8, 0.4, L('#8e9197'));
          p.rect(-w * 0.46, h * 0.6, w * 0.92, h * 0.32, L('#cfd3d8'), 0.6);
          p.poly([-w * 0.46, h * 0.9, w * 0.46, h * 0.9, w * 0.2, h, -w * 0.2, h], L('#b9bbc0'));
          p.rect(-w * 0.46, h * 0.7, w * 0.92, 0.9, L('#1e88e5'));
          p.text('જળ એ જ જીવન', 0, h * 0.7 + 0.45, 0.66, L('#ffffff'), { font: AAR.GUJARATI_FONT, maxW: w * 0.86 });
          break;
        default: // construction
          var fl = 8, fh = h * 0.8 / fl;
          for (i = 0; i <= fl; i++) p.rect(-w / 2, i * fh, w * 0.78, 0.4, L('#a4a7ad'));
          for (i = 0; i < 6; i++) p.rect(-w / 2 + i * w * 0.155, 0, 0.55, h * 0.8, L('#b9bbc0'));
          p.rect(-w / 2, 0, w * 0.4, fh * 5, L('#2f8f5a'));
          for (i = 0; i < 5; i++) p.line(-w / 2, i * fh + 0.4, -w / 2 + w * 0.4, i * fh + fh, 0.06, L('#1f6b40'));
          p.rect(w * 0.34, 0, 0.8, h, L('#f2b90f'));
          for (i = 0; i < 12; i++) p.line(w * 0.34, i * h / 12, w * 0.34 + 0.8, (i + 1) * h / 12, 0.08, L('#b37f00'));
          p.rect(-w * 0.3, h - 1.0, w * 0.8, 0.7, L('#f2b90f'));
          p.line(-w * 0.3, h - 0.3, w * 0.38, h + 1.6, 0.1, L('#b37f00')); p.line(w * 0.5, h - 0.3, w * 0.38, h + 1.6, 0.1, L('#b37f00'));
          p.line(-w * 0.22, h - 1.0, -w * 0.22, h * 0.62, 0.05, L('#20242c'));
          p.rect(-w * 0.26, h * 0.56, w * 0.08, 1.4, L('#8e9197'));
          p.rect(-w / 2, 0, w, 2.4, L('#1f4e8c'));
          p.text('NEW FLATS · BOOKING OPEN', 0, 1.2, 1.0, G('#ffe98a'), { maxW: w - 2 });
      }
    }, 512);
  };

  // ---------------------------------------------------------------- skyline

  /** A wide, tileable strip of distant buildings for the horizon. */
  Sprites.prototype.skyline = function () {
    var theme = this.theme, night = this.night, kind = theme.backdrop;
    return this.make('skyline', 20, 2.6, function (p, ctx) {
      var W = ctx.canvas.width, H = ctx.canvas.height, rng = U.mulberry32(91 + kind.length * 7);
      var far = U.mixHex(theme.lit('#6d7f96'), theme.fog, 0.62), near = U.mixHex(theme.lit('#4f6178'), theme.fog, 0.4);
      var green = U.mixHex(theme.lit('#3f7d3a'), theme.fog, 0.45);
      function row(color, minH, maxH, minW, maxW, lights) {
        var x = 0;
        while (x < W) {
          var bw = minW + rng() * (maxW - minW), bh = (minH + rng() * (maxH - minH)) * H;
          if (x + bw > W) bw = W - x;
          ctx.fillStyle = color;
          ctx.fillRect(x, H - bh, bw + 1, bh);
          if (kind === 'old' && rng() < 0.18) { ctx.beginPath(); ctx.arc(x + bw / 2, H - bh, bw * 0.34, Math.PI, 0); ctx.fill(); ctx.fillRect(x + bw / 2 - 1, H - bh - bw * 0.7, 2, bw * 0.4); }
          if (lights) {
            ctx.fillStyle = 'rgba(255,214,130,0.85)';
            for (var yy = H - bh + 4; yy < H - 5; yy += 6) for (var xx = x + 3; xx < x + bw - 3; xx += 5) if (rng() < 0.3) ctx.fillRect(xx, yy, 2, 2);
          }
          x += bw + (rng() < 0.2 ? 4 + rng() * 10 : 0);
        }
      }
      var tall = kind === 'modern' ? 0.95 : kind === 'mixed' ? 0.7 : kind === 'river' ? 0.6 : 0.42;
      row(far, 0.18, tall, 14, 40, night);
      row(near, 0.1, tall * 0.55, 18, 52, night);
      if (kind === 'green' || kind === 'river' || kind === 'mixed') {
        ctx.fillStyle = green;
        for (var x = 0; x < W; x += 9) { ctx.beginPath(); ctx.arc(x, H, 7 + rng() * 12, 0, TWO_PI); ctx.fill(); }
      }
    }, 1024);
  };

  AAR.canvas2d.Sprites = Sprites;
})(typeof window !== 'undefined' ? window : globalThis);
