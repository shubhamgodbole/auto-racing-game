/*
 * CssGameRenderer: the last-resort renderer. It uses nothing but HTML
 * elements and CSS 3D transforms (no WebGL and no canvas), so the game stays
 * playable when both other renderers are unavailable.
 *
 * The road is a ribbon of recycled tiles laid flat in a CSS 3D scene;
 * buildings, traffic, pickups and landmarks are pooled elements placed in the
 * same scene from the shared GameState and Track. Graphics are deliberately
 * simple: the UI shows a "Simplified graphics mode" banner in this mode.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  AAR.css = AAR.css || {};
  var U = AAR.util;

  var M = 16;                 // CSS pixels per metre inside the 3D scene
  var TILE = 6;               // metres of road per tile
  var TILES = 28;
  var OVERLAP = 0.5;          // metres each tile extends under the next, hiding seams
  var VIEW = 150;             // metres of scenery, traffic and pickups shown
  var MARGIN = 10;            // metres of ground drawn beside the footpath
  var BACK = 7.6, UP = 3.3;
  var REBASE = 600;           // metres before the scene origin is moved forward
  var BUILDINGS = { shop: 1, oldHouse: 1, tower: 1, apartment: 1, wall: 1 };
  var CAR_COLORS = ['#f2f2f0', '#c9ccd1', '#b01e28', '#1f4e8c', '#3b3f45', '#7a1f2b', '#e6e1d3', '#2f6b4f'];
  var SHIRTS = ['#d94f4f', '#3f7fd9', '#e8e2d0', '#f0a030', '#4caf50', '#8e5bd1', '#f06292', '#ffffff'];
  var PICKUP_TEXT = { coin: '₹', fuel: 'CNG', boost: '⚡', shield: '◈', multiplier: 'x2' };
  var GATES = {
    teenDarwaza: ['#c79a63', 'ત્રણ દરવાજા'], kankariaGate: ['#e8cfa8', 'KANKARIA LAKEFRONT'],
    gardenGate: ['#2f6b3a', 'LAW GARDEN'], societyGate: ['#8a2f2a', 'શ્રીજી રેસિડેન્સી'],
    flyover: ['#b9bbc0', 'SG HIGHWAY FLYOVER'], atalBridge: ['#e53935', 'ATAL BRIDGE'],
    ellisTruss: ['#4a5a52', 'ELLIS BRIDGE · 1892']
  };
  var SIDE_LANDMARKS = {
    mall: ['box', '#dfe5ec', 'CG SQUARE MALL'], corporateTower: ['box', '#3a5f8a', 'GIFT ONE'],
    jamaMasjid: ['arches', '#d8b27a', 'જામા મસ્જિદ'], sidiSaiyyed: ['arches', '#c9a878', 'સીદી સૈયદની જાળી'],
    choliMarket: ['market', '#d94f4f', 'ચણિયા ચોળી બજાર'], iskcon: ['spire', '#f4efe4', 'ISKCON'],
    gandhiAshram: ['roof', '#f4efe4', 'સાબરમતી આશ્રમ'], kankariaWheel: ['wheel', '#e8eaee', ''],
    balloon: ['balloon', '#f2c014', 'KANKARIA'], scienceDome: ['dome', '#8fb6d8', 'SCIENCE CITY'],
    rocket: ['rocket', '#f4f4f4', 'ISRO'], patang: ['tee', '#c9ccd1', 'પતંગ'],
    waterTank: ['tee', '#cfd3d8', ''], construction: ['frame', '#b9bbc0', 'NEW FLATS']
  };

  function px(v) { return (Math.round(v * 10) / 10) + 'px'; }

  function CssGameRenderer() {
    this.kind = 'css';
    this.host = null;
    this.el = null;
    this.world = null;
    this.W = 1; this.H = 1;
    this.P = 500;
  }

  function div(cls, parent) {
    var e = root.document.createElement('div');
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }

  CssGameRenderer.prototype.init = function (host) {
    var doc = root.document;
    if (!doc || !doc.createElement) throw new Error('No DOM available');
    var stage = div('css-stage');
    var probe = stage.style;
    if (probe.transform === undefined && probe.webkitTransform === undefined) throw new Error('CSS transforms are not supported');
    this.host = host;
    this.el = {
      stage: stage,
      sky: div('css-sky', stage),
      skyline: div('css-skyline', stage),
      ground: div('css-ground', stage)
    };
    this.el.sun = div('css-sun', this.el.sky);
    this.el.view = div('css-view', stage);
    this.el.cam = div('css-cam', this.el.view);
    this.el.world = div('css-world', this.el.cam);
    this.el.player = div('css-player', stage);
    var rick = this.el.rick = div('css-rick', this.el.player);
    div('css-rick-shadow', rick);
    div('css-rick-wheel l', rick);
    div('css-rick-wheel r', rick);
    var body = this.el.rickBody = div('css-rick-body', rick);
    this.el.rickStripe = div('css-rick-stripe', body);
    div('css-rick-light l', body);
    div('css-rick-light r', body);
    div('css-rick-plate', body).textContent = 'GJ 01 AR 2026';
    this.el.rickCanopy = div('css-rick-canopy', rick);
    div('css-rick-window', rick);
    div('css-rick-flame', rick);
    div('css-rick-shield', rick);
    host.appendChild(stage);
    this.resize(host.clientWidth || root.innerWidth, host.clientHeight || root.innerHeight);
  };

  /** Build everything for a scene: { location, track, theme, skin, quality }. */
  CssGameRenderer.prototype.load = function (cfg) {
    var el = this.el, track = cfg.track, th = cfg.theme, lit = th.lit, loc = track.location;
    el.world.textContent = '';
    var w = this.world = {
      cfg: cfg, track: track, theme: th,
      pools: {}, slots: {}, firstSlot: null, lastSlot: null,
      tiles: [], tileBase: null,
      traffic: [], pickups: [],
      originZ: 0, cxFrac: 0.5, ready: false,
      rick: {}, last: {}
    };

    el.stage.className = 'css-stage' + (th.lightsOn ? ' night' : '') + ' css-time-' + th.time;
    // Colours used by the stylesheet, already adjusted for the time of day.
    var vars = {
      '--leaf0': lit('#3f8f3a'), '--leaf1': lit('#2f7a40'), '--leaf2': lit('#6a9c38'),
      '--trunk': lit('#6a4a2c'), '--pole': lit('#5a6170'), '--skin': lit('#c98d62'),
      '--wood': lit('#6b4a32'), '--cow': lit('#efe9dd'), '--cow-spot': lit('#6a4a36'), '--shutter': lit('#4a5260'), '--crown': lit('#b98a55'),
      '--lamp': th.lightsOn ? '#fff1b8' : lit('#d8dbe0'),
      '--win': th.lightsOn ? 'rgba(255, 214, 120, 0.85)' : 'rgba(28, 44, 70, 0.5)',
      '--glass': th.lightsOn ? 'rgba(255, 226, 160, 0.38)' : 'rgba(190, 226, 255, 0.55)',
      '--glass-dark': th.lightsOn ? 'rgba(20, 26, 44, 0.8)' : 'rgba(150, 205, 245, 0.6)'
    };
    for (var name in vars) el.stage.style.setProperty(name, vars[name]);
    el.stage.style.backgroundColor = th.fog;
    el.sky.style.background = 'linear-gradient(180deg,' + th.skyTop + ' 0%,' + th.skyBottom + ' 46%)';
    el.sun.style.background = 'radial-gradient(circle,' + (th.time === 'night' ? '#eef2ff' : th.sunColor) +
      ' 0 28%,' + U.rgba(th.time === 'night' ? '#dfe8ff' : th.sunColor, 0.35) + ' 30%,transparent 70%)';

    // Ground beside the road: one flat colour per side, fading into the haze.
    var ground = loc.ground || {};
    function groundColor(side) {
      var type = ground[side] || 'pavement';
      return lit(type === 'grass' ? th.grass : type === 'water' ? th.water : th.ground);
    }
    w.groundL = groundColor('left');
    w.groundR = groundColor('right');
    el.ground.style.background = 'linear-gradient(180deg,' + th.fog + ' 0,' + U.rgba(th.fog, 0) + ' 38%),' +
      'linear-gradient(90deg,' + w.groundL + ' 0 50%,' + w.groundR + ' 50% 100%)';
    el.skyline.style.backgroundImage = 'url("data:image/svg+xml,' + encodeURIComponent(this._skylineSvg(th)) + '")';

    // Road tiles share one background: the whole cross-section of the road.
    var hw = track.halfWidth, fp = track.footpath, road = loc.road || {};
    var half = hw + fp + MARGIN;
    w.tileW = half * 2;
    var X = function (m) { return px((m + half) * M); };
    var foot = lit(th.footpath), surf = lit(th.road), white = lit('#e8e8e2'), yellow = lit('#e2b024');
    var layers = [];
    function line(x, width, color, dashed) {
      layers.push('linear-gradient(' + color + ',' + color + ') ' + X(x - width / 2) + ' ' + (dashed ? px(TILE * M / 2) : '0') + ' / ' +
        px(width * M) + ' ' + (dashed ? px(TILE * M / 2) : '100%') + ' no-repeat');
    }
    line(-hw + 0.3, 0.16, white, false);
    line(hw - 0.3, 0.16, white, false);
    for (var i = 1; i < track.lanes; i++) {
      var lx = -hw + i * track.laneWidth;
      if (i === track.lanes / 2 && road.oncoming) { line(lx - 0.18, 0.13, yellow, false); line(lx + 0.18, 0.13, yellow, false); }
      else if (i === track.lanes / 2 && road.divider) line(lx, 0.18, white, false);
      else line(lx, 0.16, white, true);
    }
    var kerb = 'linear-gradient(180deg,' + lit('#d8b21c') + ' ' + px(TILE * M / 2) + ',' + lit('#24272e') + ' ' + px(TILE * M / 2) + ') ';
    layers.push(kerb + X(-hw - 0.34) + ' 0 / ' + px(0.34 * M) + ' 100% no-repeat');
    layers.push(kerb + X(hw) + ' 0 / ' + px(0.34 * M) + ' 100% no-repeat');
    if ((loc.edge || {}).left === 'railing') line(-hw - fp + 0.18, 0.2, lit('#dfe3e8'), false);
    if ((loc.edge || {}).right === 'railing') line(hw + fp - 0.18, 0.2, lit('#dfe3e8'), false);
    layers.push('linear-gradient(90deg,' + w.groundL + ' 0 ' + X(-hw - fp) + ',' + foot + ' ' + X(-hw - fp) + ' ' + X(-hw) + ',' +
      surf + ' ' + X(-hw) + ' ' + X(hw) + ',' + foot + ' ' + X(hw) + ' ' + X(hw + fp) + ',' + w.groundR + ' ' + X(hw + fp) + ' 100%)');
    var bg = layers.join(',');
    for (i = 0; i < TILES; i++) {
      var t = div('css-tile', el.world);
      t.style.width = px(w.tileW * M);
      t.style.height = px((TILE + OVERLAP) * M);
      t.style.background = bg;
      w.tiles.push(t);
    }

    // Player rickshaw colours.
    var skin = cfg.skin || AAR.Garage.skins[0];
    el.rickBody.style.background = lit(skin.body);
    el.rickStripe.style.background = lit(skin.stripe || skin.canopy);
    el.rickCanopy.style.background = lit(skin.canopy);
    this.resize(this.W, this.H);
  };

  /** Distant skyline as an inline SVG (no canvas is used in this renderer). */
  CssGameRenderer.prototype._skylineSvg = function (th) {
    var rng = U.mulberry32(91 + th.backdrop.length * 7), x = 0, out = '';
    var far = U.mixHex(th.lit('#6d7f96'), th.fog, 0.6), near = U.mixHex(th.lit('#4f6178'), th.fog, 0.38);
    var tall = th.backdrop === 'modern' ? 0.95 : th.backdrop === 'mixed' ? 0.7 : th.backdrop === 'river' ? 0.6 : 0.42;
    function row(color, minH, maxH) {
      x = 0;
      while (x < 600) {
        var bw = 14 + rng() * 30, bh = (minH + rng() * (maxH - minH)) * 100;
        out += '<rect x="' + x.toFixed(0) + '" y="' + (100 - bh).toFixed(0) + '" width="' + (bw + 1).toFixed(0) + '" height="' + bh.toFixed(0) + '" fill="' + color + '"/>';
        if (th.lightsOn) {
          for (var k = 0; k < 4; k++) {
            out += '<rect x="' + (x + 3 + rng() * (bw - 6)).toFixed(0) + '" y="' + (100 - bh + 4 + rng() * (bh - 8)).toFixed(0) + '" width="2" height="2" fill="#ffd682"/>';
          }
        }
        x += bw + (rng() < 0.2 ? 6 : 0);
      }
    }
    row(far, 0.18, tall);
    row(near, 0.1, tall * 0.55);
    return '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="100" viewBox="0 0 600 100" preserveAspectRatio="none">' + out + '</svg>';
  };

  CssGameRenderer.prototype.resize = function (width, height) {
    this.W = Math.max(1, Math.floor(width));
    this.H = Math.max(1, Math.floor(height));
    this.P = 0.866 * Math.min(this.H, this.W * 0.75);
    if (!this.el) return;
    var el = this.el, s = this.P / BACK;
    el.view.style.perspective = px(this.P);
    el.view.style.top = px(this.H * 0.4);
    el.rick.style.width = px(1.6 * s);
    el.rick.style.height = px(1.95 * s);
    el.rick.style.left = px(-0.8 * s);
    el.rick.style.fontSize = px(0.1 * s);
    el.skyline.style.height = px(this.H * 0.17);
    if (this.world) this.world.last = {};
  };

  // ------------------------------------------------------------ pooled items

  CssGameRenderer.prototype._acquire = function (w, key, build) {
    var pool = w.pools[key], e = pool && pool.pop();
    if (!e) {
      e = build();
      e._key = key;
      this.el.world.appendChild(e);
    } else {
      e.classList.remove('css-hidden');
    }
    return e;
  };

  CssGameRenderer.prototype._release = function (w, e) {
    e.classList.add('css-hidden');
    (w.pools[e._key] || (w.pools[e._key] = [])).push(e);
  };

  /** Upright element w by h metres, standing on the ground, centred on (x, z). */
  function standing(e, w, x, y, z, wM, hM, mirror) {
    e.style.transform = 'translate3d(' + px((x + (mirror ? wM / 2 : -wM / 2)) * M) + ',' + px(-(y + hM) * M) + ',' +
      px(-(z - w.originZ) * M) + ')' + (mirror ? ' scaleX(-1)' : '');
  }

  function sized(cls, wM, hM) {
    var e = div('css-it ' + cls);
    e.style.width = px(wM * M);
    e.style.height = px(hM * M);
    return e;
  }

  CssGameRenderer.prototype._placeScenery = function (w, it, out) {
    var track = w.track, th = w.theme, lit = th.lit, e;
    var y = track.height(it.z), cx = track.centerX(it.z), v = it.variant;

    if (BUILDINGS[it.type]) {
      var side = it.side, xFace = cx + it.x - side * it.d * 0.5;
      var zA = it.z - it.w * 0.5, zB = it.z + it.w * 0.5, top = px(-(y + it.h) * M);
      e = this._acquire(w, 'b:' + it.type + ':' + v, function () {
        var color = it.type === 'tower' ? U.mixHex(it.color, '#2f5f9a', 0.6) : it.type === 'wall' ? '#d8d2c4' : it.color;
        var b = sized('css-bld css-bld-' + it.type + (th.lightsOn ? ' lit' : ''), it.w, it.h);
        b.style.backgroundColor = b.style.color = lit(color);
        if (it.sign && (it.type === 'shop' || (it.type === 'wall' && v % 2 === 0))) {
          var s = div('css-sign', b);
          s.textContent = it.sign;
          var neon = th.neon[v % th.neon.length];
          s.style.background = th.lightsOn ? U.shade(neon, -0.7) : lit(U.shade(neon, -0.35));
          s.style.color = th.lightsOn ? U.shade(neon, 0.4) : '#ffffff';
          if (th.lightsOn) s.style.boxShadow = '0 0 0 2px ' + neon;
        }
        return b;
      });
      e.style.transform = 'translate3d(' + px(xFace * M) + ',' + top + ',' + px(-((side < 0 ? zA : zB) - w.originZ) * M) +
        ') rotateY(' + (side < 0 ? 90 : -90) + 'deg)';
      out.push(e);
      // End wall facing the camera.
      e = this._acquire(w, 'e:' + it.type + ':' + v, function () {
        var end = sized('css-end', it.d, it.h);
        end.style.backgroundColor = lit(U.shade(it.type === 'tower' ? '#2a4a72' : it.color, -0.3));
        return end;
      });
      e.style.transform = 'translate3d(' + px((side < 0 ? xFace - it.d : xFace) * M) + ',' + top + ',' + px(-(zA - w.originZ) * M) + ')';
      out.push(e);
      return;
    }

    if (it.type === 'landmark') {
      if (it.over) {
        var span = track.halfWidth + track.footpath, pier = 2.2, beam = it.h * 0.3;
        var def = GATES[it.id] || ['#b9bbc0', it.name];
        e = this._acquire(w, 'g:' + it.id, function () {
          var g = sized('css-gate css-gate-' + it.id, span * 2 + pier * 2, it.h);
          g.style.borderColor = lit(def[0]);
          g.style.borderWidth = px(beam * M) + ' ' + px(pier * M) + ' 0';
          var n = div('css-gate-name', g);
          n.textContent = def[1];
          n.style.top = px(-beam * M);
          n.style.lineHeight = px(beam * M);
          n.style.fontSize = px(Math.min(beam * 0.5, 1.6) * M);
          return g;
        });
        standing(e, w, cx, y, it.z, span * 2 + pier * 2, it.h);
      } else {
        var sd = SIDE_LANDMARKS[it.id] || ['box', '#b9bbc0', it.name];
        e = this._acquire(w, 'l:' + it.id, function () {
          var l = sized('css-lm css-lm-' + sd[0], it.w, it.h);
          l.style.setProperty('--lm', lit(sd[1]));
          l.style.setProperty('--lm-dark', lit(U.shade(sd[1], -0.3)));
          if (sd[2]) div('css-lm-name', l).textContent = sd[2];
          return l;
        });
        standing(e, w, cx + it.x, y, it.z, it.w, it.h);
      }
      out.push(e);
      return;
    }

    var wM = it.w, hM = it.h, x = cx + it.x, mirror = false, cls = '', key = it.type;
    switch (it.type) {
      case 'tree': wM = 5.6; hM = 8.8; key = 'tree' + (v % 3); cls = 'css-tree css-tree-' + (v % 3); break;
      case 'palm': wM = 4.6; hM = 10.4; cls = 'css-palm'; break;
      case 'stall': wM = 2.9; hM = 2.9; key = 'stall' + (v % 4); cls = 'css-stall'; break;
      case 'pedestrian': wM = 0.5; hM = 1.35; key = 'ped' + v; cls = 'css-person'; break;
      case 'bench': wM = 1.8; hM = 0.8; cls = 'css-bench'; break;
      case 'streetlight': wM = 2.8; hM = 8; cls = 'css-lamp-post'; mirror = it.side > 0; x = cx + it.x - it.side * 1.22; break;
      case 'signal': wM = 0.6; hM = 5.5; cls = 'css-signal'; break;
      case 'billboard': wM = 9.2; hM = 12; key = 'bb' + v; cls = 'css-billboard'; break;
      case 'park': wM = 10.4; hM = 11; key = 'park' + (v % 3); cls = 'css-park css-tree-' + (v % 3); break;
      default: return;
    }
    e = this._acquire(w, 's:' + key, function () {
      var s = sized(cls, wM, hM);
      if (it.type === 'stall') s.style.setProperty('--c', lit(['#e53935', '#1e88e5', '#fdd835', '#43a047'][v % 4]));
      else if (it.type === 'pedestrian') s.style.background = lit(SHIRTS[v % 8]);
      else if (it.type === 'billboard') {
        var board = div('css-billboard-face', s);
        board.textContent = it.sign || 'અમદાવાદ';
        board.style.background = th.lightsOn ? ['#14315e', '#5e1431', '#0f4d3a', '#4a2a0f'][v % 4] : lit(['#14315e', '#5e1431', '#0f4d3a', '#4a2a0f'][v % 4]);
        board.style.borderBottomColor = th.neon[v % th.neon.length];
      }
      return s;
    });
    standing(e, w, x, y + 0.16, it.z, wM, hM, mirror);
    out.push(e);
  };

  CssGameRenderer.prototype._updateScenery = function (w, camZ) {
    var slot = w.track.slot;
    var first = Math.floor((camZ - 4) / slot), last = Math.floor((camZ + VIEW) / slot), i, k;
    if (first === w.firstSlot && last === w.lastSlot) return;
    for (var key in w.slots) {
      i = +key;
      if (i >= first && i <= last) continue;
      var list = w.slots[key];
      for (k = 0; k < list.length; k++) this._release(w, list[k]);
      delete w.slots[key];
    }
    for (i = first; i <= last; i++) {
      if (w.slots[i]) continue;
      var items = w.track.scenery(i), out = [];
      for (k = 0; k < items.length; k++) this._placeScenery(w, items[k], out);
      w.slots[i] = out;
    }
    w.firstSlot = first;
    w.lastSlot = last;
  };

  CssGameRenderer.prototype._updateTiles = function (w, camZ) {
    var base = Math.floor((camZ - 2) / TILE);
    if (base === w.tileBase) return;
    w.tileBase = base;
    var track = w.track;
    for (var i = 0; i < TILES; i++) {
      // Each tile keeps its world position until it falls behind the camera.
      var k = base + ((i - base) % TILES + TILES) % TILES;
      var t = w.tiles[i];
      if (t._k === k && t._o === w.originZ) continue;
      t._k = k; t._o = w.originZ;
      var zN = k * TILE, zF = zN + TILE;
      var xF = track.centerX(zF), xN = track.centerX(zN), hF = track.height(zF), hN = track.height(zN);
      var tilt = Math.atan2(TILE, -(hN - hF));
      var skew = Math.atan((xN - xF) / TILE);
      t.style.transform = 'translate3d(' + px((xF - w.tileW / 2) * M) + ',' + px(-hF * M) + ',' + px(-(zF - w.originZ) * M) +
        ') rotateX(' + tilt.toFixed(4) + 'rad) skewX(' + skew.toFixed(4) + 'rad)';
    }
  };

  CssGameRenderer.prototype._updateTraffic = function (w, state, camZ) {
    var list = state.traffic, track = w.track, lit = w.theme.lit, kinds = AAR.VehicleKinds;
    for (var i = 0; i < list.length; i++) {
      var v = list[i], e = w.traffic[i];
      var z = v.z + v.dir * v.speed * state.lerp;
      var show = v.active && z > camZ + 1 && z < camZ + VIEW;
      var key = show ? 'v:' + v.kind + ':' + (v.variant % 8) + (v.dir < 0 ? 'f' : '') : null;
      if (e && e._key !== key) { this._release(w, e); e = w.traffic[i] = null; }
      if (!show) continue;
      var k = kinds[v.kind] || kinds.car;
      if (!e) {
        e = w.traffic[i] = this._acquire(w, key, (function (vv, kk) {
          return function () {
            var el = sized('css-veh css-veh-' + vv.kind + (vv.dir < 0 ? ' oncoming' : ''), kk.w, kk.h);
            var c = vv.kind === 'bus' ? '#c62828' : vv.kind === 'truck' ? ['#e07a1f', '#2f6db0', '#b8342a', '#3d8a4a'][vv.variant % 4]
              : vv.kind === 'auto' ? '#1f8a3b' : (vv.kind === 'bike' || vv.kind === 'scooter') ? SHIRTS[vv.variant % 8] : CAR_COLORS[vv.variant % 8];
            el.style.backgroundColor = lit(c);
            if (vv.kind === 'auto') el.style.borderTopColor = lit('#f2c014');
            return el;
          };
        })(v, k));
      }
      standing(e, w, track.centerX(z) + v.x, track.height(z), z, k.w, k.h);
    }
  };

  CssGameRenderer.prototype._updatePickups = function (w, state, camZ) {
    var list = state.pickups, track = w.track;
    for (var i = 0; i < list.length; i++) {
      var it = list[i], e = w.pickups[i];
      var show = it.active && it.z > camZ + 1 && it.z < camZ + VIEW * 0.8;
      var key = show ? 'p:' + it.type : null;
      if (e && e._key !== key) { this._release(w, e); e = w.pickups[i] = null; }
      if (!show) continue;
      if (!e) {
        e = w.pickups[i] = this._acquire(w, key, (function (type) {
          return function () {
            var wrap = sized('css-pick', 1, 1);
            div('css-pickup css-pickup-' + type, wrap).textContent = PICKUP_TEXT[type] || '';
            return wrap;
          };
        })(it.type));
        e._z = null;
      }
      if (e._z !== it.z || e._x !== it.x || e._o !== w.originZ) {
        e._z = it.z; e._x = it.x; e._o = w.originZ;
        standing(e, w, track.centerX(it.z) + it.x, track.height(it.z) + 0.5, it.z, 1, 1);
      }
    }
  };

  // ------------------------------------------------------------------ drawing

  CssGameRenderer.prototype.render = function (state, alpha, dt) {
    var w = this.world, el = this.el;
    if (!w || !el) return;
    dt = dt || 0.016;
    var track = w.track, p = state.player, fx = state.effects, last = w.last;
    var menu = state.phase === 'menu';
    var pz = p.z + p.speed * state.lerp;
    var slope = track.slope(pz), grade = track.grade(pz);
    var n = 1 / Math.sqrt(1 + slope * slope);
    var back = menu ? 9.5 : BACK, up = menu ? 3.0 : UP;
    var cxTarget = menu ? (state.focusX || 0.66) : 0.5;
    if (!w.ready) { w.cxFrac = cxTarget; w.ready = true; }
    w.cxFrac += (cxTarget - w.cxFrac) * (1 - Math.exp(-4 * dt));

    var camZ = pz - back * n;
    var camX = track.centerX(pz) + p.x * 0.88 - slope * n * back;
    var camY = track.height(pz) + up - grade * back;

    // Keep coordinates small: move the scene origin forward now and then.
    if (camZ - w.originZ > REBASE || camZ < w.originZ) {
      w.originZ = Math.floor(camZ / 10) * 10;
      for (var key in w.slots) {
        for (var k = 0; k < w.slots[key].length; k++) this._release(w, w.slots[key][k]);
      }
      w.slots = {};
      w.firstSlot = w.lastSlot = null;
      w.tileBase = null;
    }

    this._updateTiles(w, camZ);
    this._updateScenery(w, camZ);
    this._updateTraffic(w, state, camZ);
    this._updatePickups(w, state, camZ);

    var P = this.P, H = this.H, W = this.W;
    var shakeX = 0, shakeY = 0;
    if (state.shake > 0 && state.phase === 'playing') {
      shakeX = (Math.random() - 0.5) * state.shake * 0.02 * H;
      shakeY = (Math.random() - 0.5) * state.shake * 0.015 * H;
    }
    var yaw = Math.atan(slope), pitch = Math.atan(grade);
    el.view.style.left = px(W * w.cxFrac + shakeX);
    if (shakeY || last.shake) { el.view.style.top = px(H * 0.4 + shakeY); last.shake = !!shakeY; }
    el.cam.style.transform = 'translateZ(' + px(P) + ') rotateX(' + pitch.toFixed(4) + 'rad) rotateY(' + yaw.toFixed(4) + 'rad)';
    el.world.style.transform = 'translate3d(' + px(-camX * M) + ',' + px(camY * M) + ',' + px((camZ - w.originZ) * M) + ')';

    // Backdrop: horizon, skyline and sun follow the camera's heading and pitch.
    var horizon = Math.round(H * 0.4 + P * grade * 0.6);
    if (last.horizon !== horizon) {
      last.horizon = horizon;
      el.ground.style.top = horizon + 'px';
      el.skyline.style.top = (horizon - Math.round(H * 0.17) + 2) + 'px';
    }
    var scroll = Math.round(-yaw * P * 0.9);
    if (last.scroll !== scroll) { last.scroll = scroll; el.skyline.style.backgroundPositionX = scroll + 'px'; }
    var sd = w.theme.sunDir, fwd = -sd[2];
    var sunOn = fwd > 0.1;
    if (last.sunOn !== sunOn) { last.sunOn = sunOn; el.sun.style.display = sunOn ? 'block' : 'none'; }
    if (sunOn) el.sun.style.transform = 'translate(' + px(W * w.cxFrac + (sd[0] / fwd - yaw) * P) + ',' + px(horizon - (sd[1] / fwd) * P) + ')';

    // Player rickshaw: a 2D overlay that always sits where the 3D view puts it.
    var s = P / back;
    var speedRatio = U.clamp(Math.abs(p.speed) / 28, 0, 1.5);
    var bob = Math.sin(state.clock * 26) * 0.012 * Math.min(1, speedRatio * 2) * s +
      (p.offroad ? Math.sin(state.clock * 47) * 0.03 * Math.min(1, speedRatio * 3) * s : 0);
    el.player.style.transform = 'translate(' + px(W * w.cxFrac + shakeX + p.x * 0.12 * s) + ',' + px(H * 0.4 + shakeY + up * s) + ')';
    el.rick.style.transform = 'translateY(' + px(-bob) + ') rotate(' + (p.tilt * 0.9).toFixed(4) + 'rad) scale(' + (BACK / back).toFixed(3) + ')';
    var blink = Math.floor(state.clock * 5) % 2 === 0;
    var cls = 'css-rick' + ((p.braking || p.handbrake) ? ' braking' : '') +
      (fx.shield > 0 && (fx.shield > 1.5 || blink) ? ' shield' : '') + (fx.boost > 0 ? ' boost' : '') +
      (p.invuln > 0 && Math.floor(state.clock * 14) % 2 === 1 ? ' blink' : '');
    if (last.rick !== cls) { last.rick = cls; el.rick.className = cls; }
  };

  /** Diagnostics for the debug indicator and for tests. */
  CssGameRenderer.prototype.info = function () {
    return { elements: this.el ? this.el.world.childNodes.length : 0, canvases: this.el ? this.el.stage.querySelectorAll('canvas').length : 0 };
  };

  CssGameRenderer.prototype.dispose = function () {
    if (this.el && this.el.stage.parentNode) this.el.stage.parentNode.removeChild(this.el.stage);
    this.el = null;
    this.world = null;
    this.host = null;
  };

  AAR.css.CssGameRenderer = CssGameRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
