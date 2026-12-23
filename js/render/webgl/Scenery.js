/*
 * Roadside scenery and Ahmedabad landmarks for the WebGL renderer.
 * Each scenery type / variant is built once as a prototype and cloned for
 * every placement, so geometry and materials are shared.
 *
 * Local frame of side objects: +x points toward the road, z runs along it.
 * Objects on the right side of the road are turned round by the renderer.
 * "Over" landmarks are centred on the road with x across it.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  AAR.webgl = AAR.webgl || {};
  var U = AAR.util;

  var STONE = '#c9a36b', STONE_DARK = '#a8834f', CONCRETE = '#b9b6ae', STEEL = '#5d6670';
  var SAREES = ['#d81b60', '#ff8f00', '#00897b', '#5e35b1', '#c62828', '#f9a825', '#1e88e5', '#ad1457'];
  var FABRICS = ['#ff1744', '#ffea00', '#00e5ff', '#76ff03', '#ff9100', '#d500f9', '#ff4081', '#1de9b6'];
  var CELLS = { tower: [3.2, 3.4], apartment: [3.4, 3.1], old: [3.3, 3.4] };

  function Scenery(THREE, kit, textures, models, theme, track) {
    this.THREE = THREE;
    this.kit = kit;
    this.tex = textures;
    this.models = models;
    this.theme = theme;
    this.track = track;
    this.loc = track.location;
    this.on = theme.lightsOn;
    this.span = track.halfWidth + track.footpath;   // half width of road + footpath
    this.protos = {};
    this._mats = {};
    this.signalMats = null;
  }

  // ---------------------------------------------------------------- materials

  Scenery.prototype.facadeMat = function (style, color) {
    var key = 'f:' + style + color;
    if (this._mats[key]) return this._mats[key];
    var THREE = this.THREE, f = this.tex.facade(style);
    var mat = new THREE.MeshLambertMaterial({ color: color, map: f ? f.map : null });
    if (f && this.on) {
      mat.emissive = new THREE.Color(0xffffff);
      mat.emissiveMap = f.emissive;
      mat.emissiveIntensity = this.theme.time === 'night' ? 1.0 : 0.65;
    }
    this._mats[key] = this.kit.own(mat);
    return mat;
  };

  Scenery.prototype.signMat = function (text, v) {
    var th = this.theme;
    var day = ['#c62828', '#1565c0', '#2e7d32', '#ef6c00', '#6a1b9a', '#00838f', '#ad1457', '#4e342e'];
    var bg = this.on ? '#15151c' : day[v % day.length];
    var fg = this.on ? th.neon[v % th.neon.length] : '#ffffff';
    return this.models.labelMat(text || 'અમદાવાદ', bg, fg, 256, 64, { border: fg });
  };

  Scenery.prototype.poolMat = function () {
    if (!this._mats.pool) {
      var THREE = this.THREE;
      this._mats.pool = this.kit.own(new THREE.MeshBasicMaterial({
        map: this.tex.glow(), color: 0xffc773, transparent: true, opacity: 0.3,
        blending: THREE.AdditiveBlending, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      }));
    }
    return this._mats.pool;
  };

  Scenery.prototype.halo = function (parent, color, size, x, y, z) {
    var THREE = this.THREE, key = 'halo:' + color;
    if (!this.on) return null;
    if (!this._mats[key]) {
      this._mats[key] = this.kit.own(new THREE.SpriteMaterial({
        map: this.tex.glow(), color: color, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
    }
    var s = new THREE.Sprite(this._mats[key]);
    s.scale.set(size, size, 1);
    s.position.set(x, y, z);
    parent.add(s);
    return s;
  };

  /** Lit-window paint: glows in the evening and at night. */
  Scenery.prototype.lamp = function (hex) { return this.on ? 'glow:' + hex : U.shade(hex, -0.45); };

  // ------------------------------------------------------------ building bits

  /** Textured box whose UVs are scaled so window cells keep a constant size. */
  Scenery.prototype.facadeBox = function (g, style, color, d, h, w, x, z, y0) {
    var THREE = this.THREE, cell = CELLS[style];
    var geo = new THREE.BoxGeometry(d, h, w);
    var uv = geo.attributes.uv;
    var v = Math.max(1, Math.round(h / cell[1])) / 4;
    for (var i = 0; i < uv.count; i++) {
      var face = i >> 2;
      if (face === 2 || face === 3) { uv.setXY(i, 0.01, 0.01); continue; }
      var fw = face < 2 ? w : d;
      uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(fw / cell[0])) / 4, uv.getY(i) * v);
    }
    this.kit.own(geo);
    var mesh = new THREE.Mesh(geo, this.facadeMat(style, color));
    mesh.position.set(x || 0, (y0 || 0) + h / 2, z || 0);
    mesh.castShadow = true;
    mesh.userData.keep = true;
    g.add(mesh);
    return mesh;
  };

  /** Sign board facing the road (+x). */
  Scenery.prototype.signBoard = function (g, text, v, w, h, x, y, z) {
    this.kit.box(g, '#20242b', 0.12, h + 0.16, w + 0.16, x - 0.07, y, z);
    this.kit.plane(g, this.signMat(text, v), w, h, x, y, z, Math.PI / 2);
  };

  Scenery.prototype.addTree = function (g, x, z, v, s) {
    var k = this.kit;
    s = s || 1;
    var c = ['#2f7a34', '#3c8a3a', '#2a6b3a', '#4a9440'][v % 4];
    k.cyl(g, '#6b4a2e', 0.22 * s, 3.2 * s, x, 1.6 * s, z, 'y', 'cyl8');
    k.sphere(g, c, 2.0 * s, x, 4.6 * s, z);
    k.sphere(g, U.shade(c, 0.08), 1.5 * s, x + 1.1 * s, 4.0 * s, z + 0.5 * s);
    k.sphere(g, U.shade(c, -0.1), 1.6 * s, x - 1.0 * s, 4.1 * s, z - 0.6 * s);
    k.sphere(g, U.shade(c, 0.05), 1.3 * s, x + 0.2 * s, 5.9 * s, z + 0.2 * s);
    if (v % 4 === 3) {
      k.sphere(g, '#e2532a', 0.8 * s, x + 0.9 * s, 5.4 * s, z - 0.7 * s);
      k.sphere(g, '#ef6c33', 0.7 * s, x - 0.8 * s, 5.6 * s, z + 0.6 * s);
    }
  };

  Scenery.prototype.addPerson = function (g, x, z, v, animated) {
    var k = this.kit, p = k.group(g, x, 0, z);
    var skin = AAR.webgl.SKIN_TONE;
    if (v % 2 === 1) {
      var saree = SAREES[v % SAREES.length];
      k.cone(p, saree, 0.3, 1.05, 0, 0.53, 0);
      k.box(p, saree, 0.36, 0.5, 0.22, 0, 1.22, 0);
      var pallu = k.box(p, U.shade(saree, 0.25), 0.12, 0.66, 0.24, 0.12, 1.25, 0);
      pallu.rotation.z = 0.35;
      k.box(p, '#1a1410', 0.2, 0.2, 0.2, 0, 1.58, 0.05);
    } else {
      var shirt = v % 4 === 2 ? '#f3efe4' : AAR.webgl.SHIRTS[v % 8];
      ['legL', 'legR'].forEach(function (name, i) {
        var leg = k.group(p, i ? 0.09 : -0.09, 0.82, 0, name);
        if (animated) leg.userData.dynamic = true;
        k.box(leg, '#2b2f3a', 0.13, 0.82, 0.15, 0, -0.41, 0);
      });
      k.box(p, shirt, 0.38, v % 4 === 2 ? 0.8 : 0.58, 0.22, 0, v % 4 === 2 ? 1.0 : 1.1, 0);
      k.box(p, '#1a1410', 0.2, 0.08, 0.2, 0, 1.66, 0);
    }
    k.box(p, skin, 0.09, 0.5, 0.1, -0.24, 1.12, 0);
    k.box(p, skin, 0.09, 0.5, 0.1, 0.24, 1.12, 0);
    k.sphere(p, skin, 0.12, 0, 1.56, 0);
    return p;
  };

  /** Ground-floor shop openings with an awning and a Gujarati sign. */
  Scenery.prototype.shopFront = function (g, item, d, w) {
    var k = this.kit, v = item.variant;
    for (var b = -1; b <= 1; b += 2) {
      var open = (v + (b > 0 ? 1 : 0)) % 3 !== 0;
      k.box(g, open ? this.lamp('#ffdca0') : '#7d8790', 0.08, 2.5, w * 0.42, d / 2 + 0.03, 1.3, b * w * 0.24);
      if (open) {
        k.box(g, FABRICS[(v + b + 8) % 8], 0.3, 1.0, 0.7, d / 2 + 0.2, 0.55, b * w * 0.24 - 0.8);
        k.box(g, FABRICS[(v + b + 11) % 8], 0.3, 0.7, 0.7, d / 2 + 0.2, 0.4, b * w * 0.24 + 0.7);
      }
    }
    var aw = k.box(g, ['#c62828', '#1565c0', '#2e7d32', '#f9a825'][v % 4], 1.5, 0.08, w - 0.5, d / 2 + 0.7, 2.95, 0);
    aw.rotation.z = -0.22;
    this.signBoard(g, item.sign, v, w * 0.78, 0.95, d / 2 + 0.14, 3.7, 0);
  };

  // ------------------------------------------------------------------ scenery

  Scenery.prototype.shop = function (item) {
    var k = this.kit, g = k.group(), d = item.d, h = item.h, w = item.w, c = item.color;
    k.box(g, c, d, h, w - 0.1, 0, h / 2, 0);
    k.box(g, U.shade(c, -0.25), d + 0.16, 0.3, w, 0, h + 0.15, 0);
    this.shopFront(g, item, d, w);
    if (h > 5.6) {
      for (var i = -1; i <= 1; i++) {
        k.box(g, i === 0 || !this.on ? '#39444f' : this.lamp('#ffd9a0'), 0.08, 1.1, 1.3, d / 2 + 0.03, h - 1.2, i * 2.8);
      }
    }
    if (item.variant % 2 === 0) k.cyl(g, '#141414', 0.6, 1.2, -1.5, h + 0.9, 2.2, 'y');
    return k.bake(g);
  };

  Scenery.prototype.oldHouse = function (item) {
    var k = this.kit, g = k.group(), d = item.d, h = item.h, w = item.w, c = item.color;
    this.facadeBox(g, 'old', c, d, h - 3.2, w - 0.1, 0, 0, 3.2);
    k.box(g, U.shade(c, -0.12), d, 3.2, w - 0.1, 0, 1.6, 0);
    this.shopFront(g, item, d, w);
    // Carved wooden balcony (jharokha) and tiled eaves.
    k.box(g, '#6b4423', 1.0, 0.14, w - 1.2, d / 2 + 0.5, 5.3, 0);
    k.box(g, '#8a5a33', 0.08, 0.8, w - 1.2, d / 2 + 0.96, 5.75, 0);
    for (var i = -2; i <= 2; i++) k.box(g, '#6b4423', 0.1, 2.3, 0.1, d / 2 + 0.92, 6.5, i * (w - 1.4) / 4);
    k.box(g, '#6b4423', 1.1, 0.12, w - 1.0, d / 2 + 0.5, 7.7, 0);
    var roof = k.box(g, '#9c4a2f', d + 1.4, 0.22, w + 0.1, 0.3, h + 0.1, 0);
    roof.rotation.z = -0.06;
    return k.bake(g);
  };

  Scenery.prototype.tower = function (item) {
    var k = this.kit, g = k.group(), d = item.d, h = item.h, w = item.w, c = item.color;
    this.facadeBox(g, 'tower', c, d, h, w - 0.6, 0, 0, 0);
    k.box(g, U.shade(c, -0.35), d * 0.6, 2.4, (w - 0.6) * 0.6, 0, h + 1.2, 0);
    k.box(g, '#2a2f36', d + 1.2, 0.3, w - 0.2, 0.4, 4.2, 0);
    k.box(g, this.lamp('#fff1d0'), 0.08, 3.4, (w - 0.6) * 0.6, d / 2 + 0.03, 2.0, 0);
    if (item.variant % 2 === 0) {
      k.cyl(g, '#8d9096', 0.08, 5, 0, h + 4.6, 0, 'y', 'cyl8');
      k.sphere(g, 'glow:#ff2a2a', 0.22, 0, h + 7.1, 0);
    }
    return k.bake(g);
  };

  Scenery.prototype.apartment = function (item) {
    var k = this.kit, g = k.group(), d = item.d, h = item.h, w = item.w, c = item.color;
    this.facadeBox(g, 'apartment', c, d, h, w - 0.8, 0, 0, 0);
    k.box(g, U.shade(c, -0.2), d + 0.2, 0.5, w - 0.6, 0, h + 0.25, 0);
    k.box(g, U.shade(c, -0.1), 3, 2.6, 3, -1, h + 1.8, 0);
    k.cyl(g, '#141414', 0.7, 1.3, 2, h + 1.15, 2.4, 'y');
    k.cyl(g, '#141414', 0.7, 1.3, 2, h + 1.15, -2.4, 'y');
    // Compound wall and gate at street level.
    k.box(g, '#d9d2c2', 0.3, 1.6, w - 0.2, d / 2 + 1.6, 0.8, 0);
    k.box(g, '#2f4f6f', 0.34, 1.7, 2.6, d / 2 + 1.6, 0.85, 0);
    return k.bake(g);
  };

  Scenery.prototype.wall = function (item) {
    var k = this.kit, g = k.group(), w = item.w, v = item.variant;
    k.box(g, '#e4dccb', 0.4, 2.0, w, 0, 1.0, 0);
    k.box(g, '#b0553a', 0.55, 0.2, w, 0, 2.1, 0);
    k.sphere(g, v % 2 ? '#d81b60' : '#2f7a34', 1.3, -0.5, 2.4, w * 0.22);
    k.sphere(g, '#3c8a3a', 1.5, -0.8, 2.5, -w * 0.25);
    return k.bake(g);
  };

  Scenery.prototype.park = function (item) {
    var k = this.kit, g = k.group(), w = item.w, v = item.variant;
    k.box(g, '#2f6b2f', 1.1, 1.0, w, item.d / 2 - 0.6, 0.5, 0);
    this.addTree(g, -0.5, -2.5, v, item.h / 8);
    this.addTree(g, -3.2, 2.6, v + 1, item.h / 9.5);
    if (v % 3 === 0) {
      k.sphere(g, '#e2532a', 0.6, item.d / 2 - 0.6, 1.1, 1.5);
      k.sphere(g, '#f9a825', 0.6, item.d / 2 - 0.6, 1.1, -1.5);
    }
    return k.bake(g);
  };

  Scenery.prototype.billboard = function (item) {
    var k = this.kit, THREE = this.THREE, g = k.group();
    k.cyl(g, STEEL, 0.16, 8.4, 0, 4.2, -2.6, 'y', 'cyl8');
    k.cyl(g, STEEL, 0.16, 8.4, 0, 4.2, 2.6, 'y', 'cyl8');
    var map = this.tex.billboard(item.sign || 'અમદાવાદ', item.variant);
    var mat = this.kit.own(new THREE.MeshBasicMaterial(map ? { map: map, toneMapped: false } : { color: 0xd62246 }));
    if (!this.on) mat.color.multiplyScalar(0.9);
    // The hoarding faces drivers approaching along the road, angled slightly inwards.
    var board = k.group(g, 0, 9.6, 0);
    board.rotation.y = 0.35;
    k.box(board, '#1d2026', 8.6, 4.4, 0.2, 0, 0, -0.12);
    k.plane(board, mat, 8.3, 4.1, 0, 0, 0);
    if (this.on) this.halo(g, '#fff1c4', 5, 0.6, 12.2, 0.6);
    var baked = k.bake(g);
    baked.userData.noFlip = true;
    return baked;
  };

  Scenery.prototype.tree = function (item) {
    var g = this.kit.group();
    this.addTree(g, 0, 0, item.variant, item.h / 7.4);
    return this.kit.bake(g);
  };

  Scenery.prototype.palm = function (item) {
    var k = this.kit, g = k.group(), h = item.h;
    k.cyl(g, '#8a6a48', 0.17, h * 0.55, 0, h * 0.27, 0, 'y', 'cyl8');
    var top = k.cyl(g, '#7d5f40', 0.14, h * 0.5, 0.2, h * 0.76, 0, 'y', 'cyl8');
    top.rotation.z = -0.09;
    for (var i = 0; i < 7; i++) {
      var pivot = k.group(g, 0.42, h * 0.99, 0);
      pivot.rotation.y = i * Math.PI * 2 / 7;
      var frond = k.part(pivot, 'cone4', i % 2 ? '#3f8f3a' : '#347a33', 0.6, 2.9, 0.09, 1.25, -0.38, 0);
      frond.rotation.z = -(Math.PI / 2 + 0.38);
    }
    k.sphere(g, '#5a4028', 0.26, 0.42, h * 0.97, 0);
    return k.bake(g);
  };

  Scenery.prototype.stall = function (item) {
    var k = this.kit, g = k.group(), v = item.variant;
    var cloth = FABRICS[v % 8];
    if (v >= 6) {
      // Clothes stall: a frame of hanging chaniya cholis.
      k.box(g, '#6b4423', 0.08, 2.5, 0.08, 0, 1.25, -1.2);
      k.box(g, '#6b4423', 0.08, 2.5, 0.08, 0, 1.25, 1.2);
      k.box(g, '#6b4423', 0.08, 0.08, 2.5, 0, 2.5, 0);
      for (var i = 0; i < 6; i++) {
        k.box(g, FABRICS[(v + i * 3) % 8], 0.06, 1.3, 0.36, 0.05, 1.8, -1.0 + i * 0.4);
        k.box(g, FABRICS[(v + i * 3 + 4) % 8], 0.07, 0.3, 0.38, 0.06, 1.3, -1.0 + i * 0.4);
      }
      k.box(g, cloth, 1.6, 0.06, 2.8, 0.2, 2.75, 0);
    } else if (v >= 4) {
      // Chai kitli: table, kettle, glasses and a big umbrella.
      k.box(g, '#7a5230', 0.8, 0.9, 1.4, 0, 0.45, 0);
      k.cyl(g, '#c9ccd1', 0.17, 0.3, 0.1, 1.05, 0.3, 'y');
      k.cone(g, '#c9ccd1', 0.1, 0.18, 0.1, 1.27, 0.3);
      k.box(g, '#e8e2d0', 0.3, 0.12, 0.5, -0.1, 0.96, -0.3);
      k.cyl(g, '#5a4028', 0.04, 2.6, -0.5, 1.3, 0, 'y', 'cyl8');
      k.cone(g, cloth, 1.5, 0.6, -0.5, 2.8, 0);
      k.box(g, '#8a6a48', 0.4, 0.45, 1.2, 1.0, 0.22, 0);
    } else {
      // Food cart (larri) with a striped canopy and piles of snacks.
      k.box(g, '#2f5f8a', 0.95, 0.5, 1.9, 0, 0.8, 0);
      k.box(g, '#e8e2d0', 1.0, 0.06, 1.95, 0, 1.08, 0);
      this.models.wheel(g, 0, 0.3, -0.7, 0.3, 0.06).rotation.y = Math.PI / 2;
      this.models.wheel(g, 0, 0.3, 0.7, 0.3, 0.06).rotation.y = Math.PI / 2;
      [[-0.42, -0.9], [0.42, -0.9], [-0.42, 0.9], [0.42, 0.9]].forEach(function (p) {
        k.box(g, '#6b4423', 0.05, 1.5, 0.05, p[0], 1.85, p[1]);
      });
      k.box(g, cloth, 1.25, 0.07, 2.2, 0, 2.62, 0);
      k.box(g, '#ffffff', 1.27, 0.08, 0.5, 0, 2.62, 0);
      k.sphere(g, '#f9a825', 0.2, 0.1, 1.22, -0.5);
      k.sphere(g, '#e2532a', 0.2, 0.05, 1.22, 0);
      k.sphere(g, '#8bc34a', 0.2, 0.1, 1.22, 0.5);
      k.cyl(g, '#c9ccd1', 0.18, 0.26, -0.2, 1.24, 0.25, 'y');
    }
    if (v < 6) this.signBoard(g, item.sign, v, 1.5, 0.4, 0.55, 2.3, 0);
    this.addPerson(g, -0.85, 0.3, v + 2, false);
    if (this.on) {
      k.sphere(g, 'glow:#ffe9b0', 0.09, 0.1, 2.35, 0.4);
      this.halo(g, '#ffd58a', 2.6, 0.1, 2.35, 0.4);
    }
    return k.bake(g);
  };

  Scenery.prototype.pedestrian = function (item) {
    var g = this.kit.group();
    this.addPerson(g, 0, 0, item.variant, true);
    var baked = this.kit.bake(g);
    baked.userData.anim = 'walk';
    baked.userData.noFlip = true;
    return baked;
  };

  Scenery.prototype.bench = function () {
    var k = this.kit, g = k.group();
    k.box(g, '#6b4423', 0.5, 0.08, 1.8, 0, 0.48, 0);
    k.box(g, '#6b4423', 0.08, 0.5, 1.8, -0.24, 0.78, 0);
    k.box(g, '#2b2b2e', 0.5, 0.48, 0.08, 0, 0.24, -0.8);
    k.box(g, '#2b2b2e', 0.5, 0.48, 0.08, 0, 0.24, 0.8);
    return k.bake(g);
  };

  Scenery.prototype.streetlight = function () {
    var k = this.kit, THREE = this.THREE, g = k.group();
    k.box(g, '#f4c20d', 0.3, 0.45, 0.3, 0, 0.22, 0);
    k.box(g, '#1d1d1f', 0.3, 0.45, 0.3, 0, 0.67, 0);
    k.cyl(g, '#4a4d52', 0.08, 7.6, 0, 3.8, 0, 'y', 'cyl8');
    k.box(g, '#4a4d52', 2.3, 0.09, 0.09, 1.1, 7.6, 0);
    k.box(g, this.on ? 'glow:#ffe6ad' : '#dcdcd2', 0.75, 0.1, 0.3, 2.1, 7.5, 0);
    if (this.on) {
      this.halo(g, '#ffd58a', 2.6, 2.1, 7.42, 0);
      var pool = new THREE.Mesh(k.geos.plane, this.poolMat());
      pool.name = 'pool';
      pool.userData.keep = true;
      pool.rotation.x = -Math.PI / 2;
      pool.scale.set(15, 15, 1);
      pool.position.set(2.8, 0.06, 0);
      g.add(pool);
    }
    return k.bake(g);
  };

  Scenery.prototype.signal = function () {
    var k = this.kit, THREE = this.THREE, g = k.group();
    if (!this.signalMats) {
      this.signalMats = {
        red: k.own(new THREE.MeshBasicMaterial({ color: 0x400808, toneMapped: false })),
        amber: k.own(new THREE.MeshBasicMaterial({ color: 0x402c05, toneMapped: false })),
        green: k.own(new THREE.MeshBasicMaterial({ color: 0x063a12, toneMapped: false }))
      };
    }
    var m = this.signalMats;
    k.cyl(g, '#f4c20d', 0.1, 5.5, 0, 2.75, 0, 'y', 'cyl8');
    k.box(g, '#f4c20d', 3.6, 0.1, 0.1, 1.8, 5.4, 0);
    [[3.3, 4.8], [0, 3.1]].forEach(function (p) {
      k.box(g, '#17181a', 0.4, 1.12, 0.3, p[0], p[1], 0);
      ['red', 'amber', 'green'].forEach(function (name, i) {
        var lamp = k.part(g, 'disc', m[name], 0.24, 0.24, 1, p[0], p[1] + 0.34 - i * 0.34, 0.16);
        lamp.userData.keep = true;
      });
    });
    return k.bake(g);
  };

  // ---------------------------------------------------------------- landmarks

  /** Pointed arch suggested with stepped corbels under a lintel. */
  Scenery.prototype.archSteps = function (g, paint, x0, x1, top, depth) {
    var k = this.kit, w = x1 - x0;
    for (var i = 0; i < 3; i++) {
      var sw = w * (0.12 + i * 0.07), sh = 0.8;
      k.box(g, paint, sw, sh, depth, x0 + sw / 2, top - sh * (2.5 - i), 0);
      k.box(g, paint, sw, sh, depth, x1 - sw / 2, top - sh * (2.5 - i), 0);
    }
  };

  Scenery.prototype.gate = function (item, style) {
    var k = this.kit, g = k.group();
    var hw = this.track.halfWidth + 0.35, fp = this.track.footpath;
    var outer = hw + fp + 1.0, h = item.h;
    var st = {
      teenDarwaza: { wall: STONE, trim: STONE_DARK, pier: 1.5, depth: 3.2, label: null },
      kankariaGate: { wall: '#f2d4c4', trim: '#c7546a', pier: 1.3, depth: 2.4, label: 'કાંકરિયા' },
      gardenGate: { wall: '#e9e2cf', trim: '#2f7a34', pier: 1.0, depth: 1.4, label: 'લો ગાર્ડન' },
      societyGate: { wall: '#ece6d8', trim: '#2a9d8f', pier: 1.0, depth: 1.2, label: this.loc.gujarati }
    }[style];
    var lintel = style === 'teenDarwaza' ? h * 0.36 : h * 0.22;
    var clear = h - lintel;
    // Piers stand on the kerbs and at the back of the footpaths, never on the road.
    [-outer, -hw, hw, outer].forEach(function (x) {
      k.box(g, st.wall, st.pier, clear, st.depth, x + (x < 0 ? -1 : 1) * st.pier / 2, clear / 2, 0);
      k.box(g, st.trim, st.pier + 0.3, 0.4, st.depth + 0.3, x + (x < 0 ? -1 : 1) * st.pier / 2, clear - 0.2, 0);
    });
    var total = (outer + st.pier) * 2;
    k.box(g, st.wall, total, lintel, st.depth, 0, clear + lintel / 2, 0);
    k.box(g, st.trim, total + 0.4, 0.35, st.depth + 0.4, 0, h + 0.17, 0);
    this.archSteps(g, st.wall, -hw, hw, clear, st.depth);
    this.archSteps(g, st.wall, -outer, -hw - st.pier, clear, st.depth);
    this.archSteps(g, st.wall, hw + st.pier, outer, clear, st.depth);

    if (style === 'teenDarwaza') {
      for (var i = -8; i <= 8; i++) k.box(g, STONE, 0.9, 0.9, st.depth, i * total / 17.5, h + 0.8, 0);
      [-1, 0, 1].forEach(function (s) {
        k.box(g, STONE_DARK, 2.4, 1.6, 0.6, s * hw * 0.62, clear + lintel * 0.55, st.depth / 2 + 0.3);
        k.box(g, '#4a3020', 1.4, 1.0, 0.3, s * hw * 0.62, clear + lintel * 0.6, st.depth / 2 + 0.6);
      });
    } else if (style === 'kankariaGate') {
      [-outer, 0, outer].forEach(function (x) {
        [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].forEach(function (p) {
          k.box(g, '#f8ece4', 0.22, 2.0, 0.22, x + p[0], h + 1.35, p[1] * 0.8);
        });
        k.box(g, st.trim, 2.6, 0.25, 2.2, x, h + 2.4, 0);
        k.part(g, 'dome', '#f8ece4', 2.3, 2.3, 2.0, x, h + 2.5, 0);
        k.cone(g, '#e8b923', 0.1, 0.8, x, h + 4.0, 0);
      });
    } else {
      k.sphere(g, this.lamp('#ffe6ad'), 0.35, -hw - st.pier / 2, h + 0.7, 0);
      k.sphere(g, this.lamp('#ffe6ad'), 0.35, hw + st.pier / 2, h + 0.7, 0);
      if (style === 'societyGate') k.box(g, '#d9d2c2', 2.4, 2.6, 2.4, -outer - 2.4, 1.3, 0.5);
    }
    if (st.label) {
      var mat = this.models.labelMat(st.label, st.trim, '#ffffff', 512, 128, { border: '#ffffff' });
      k.plane(g, mat, Math.min(total * 0.45, 9), lintel * 0.78, 0, clear + lintel / 2, st.depth / 2 + 0.03);
    }
    return k.bake(g);
  };

  Scenery.prototype.overpass = function (item, style) {
    var k = this.kit, g = k.group(), self = this;
    var hw = this.track.halfWidth, outer = this.span + 1.2, h = item.h;
    if (style === 'flyover') {
      k.box(g, CONCRETE, outer * 2 + 8, 1.5, 13, 0, h - 0.75, 0);
      k.box(g, '#8f8c85', outer * 2 + 8, 0.9, 0.4, 0, h + 0.45, 6.3);
      k.box(g, '#8f8c85', outer * 2 + 8, 0.9, 0.4, 0, h + 0.45, -6.3);
      [-outer, outer].forEach(function (x) {
        k.box(g, CONCRETE, 1.8, h - 1.5, 3.2, x, (h - 1.5) / 2, -3.5);
        k.box(g, CONCRETE, 1.8, h - 1.5, 3.2, x, (h - 1.5) / 2, 3.5);
        k.box(g, '#8f8c85', 2.6, 0.8, 11, x, h - 1.9, 0);
      });
      var mat = this.models.labelMat(this.loc.gujarati, '#0b6e3a', '#ffffff', 512, 128, { border: '#ffffff' });
      k.plane(g, mat, 7, 1.7, -hw * 0.45, h - 2.6, 6.55);
      k.plane(g, this.models.labelMat('AHMEDABAD', '#0b6e3a', '#ffffff', 512, 128, { border: '#ffffff', scale: 0.45 }),
        7, 1.7, hw * 0.45, h - 2.6, 6.55);
    } else if (style === 'atalBridge') {
      // Pedestrian bridge with a kite-coloured steel canopy.
      var deck = h - 4.2;
      k.box(g, '#dfe3e6', outer * 2 + 6, 0.5, 4.6, 0, deck, 0);
      [-outer, outer].forEach(function (x) {
        k.box(g, STEEL, 1.0, deck, 1.0, x, deck / 2, 0);
      });
      var n = 12, colors = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'];
      for (var i = 0; i < n; i++) {
        var x = -outer - 2 + (i + 0.5) * (outer * 2 + 4) / n;
        var arc = Math.sin((i + 0.5) / n * Math.PI);
        var rib = k.box(g, self.on ? 'glow:' + colors[i % 6] : colors[i % 6], (outer * 2 + 4) / n * 0.92, 0.16, 5.4, x, deck + 2.6 + arc * 1.6, 0);
        rib.rotation.z = (i < n / 2 ? 1 : -1) * 0.16 * (1 - arc);
        k.box(g, STEEL, 0.1, 2.6 + arc * 1.6, 0.1, x, deck + (2.6 + arc * 1.6) / 2, 2.3);
        k.box(g, STEEL, 0.1, 2.6 + arc * 1.6, 0.1, x, deck + (2.6 + arc * 1.6) / 2, -2.3);
      }
      k.box(g, '#b0bec5', outer * 2 + 6, 1.0, 0.08, 0, deck + 0.75, 2.3);
      k.box(g, '#b0bec5', outer * 2 + 6, 1.0, 0.08, 0, deck + 0.75, -2.3);
    } else {
      // Ellis Bridge: riveted steel bowstring arches along both sides, braced overhead.
      var len = 56, segs = 10, x0 = this.span - 0.25, paint = '#6f7f8c';
      [-x0, x0].forEach(function (sx) {
        for (var s = 0; s < segs; s++) {
          var t0 = s / segs, t1 = (s + 1) / segs;
          var y0 = 4 * h * 0.9 * t0 * (1 - t0) + 1.2, y1 = 4 * h * 0.9 * t1 * (1 - t1) + 1.2;
          var z0 = (t0 - 0.5) * len, z1 = (t1 - 0.5) * len;
          var seg = k.box(g, paint, 0.42, 0.5, Math.hypot(z1 - z0, y1 - y0) + 0.1, sx, (y0 + y1) / 2, (z0 + z1) / 2);
          seg.rotation.x = -Math.atan2(y1 - y0, z1 - z0);
          if (s > 0) k.box(g, paint, 0.16, y0 - 1.0, 0.16, sx, (y0 + 1.0) / 2, z0);
          if (s > 0 && s < segs - 1) {
            var diag = k.box(g, paint, 0.1, Math.hypot(len / segs, y1 - 1.1), 0.1, sx, (y1 + 1.1) / 2 - 0.2, (z0 + z1) / 2);
            diag.rotation.x = (s % 2 ? 1 : -1) * Math.atan2(len / segs, y1 - 1.1);
          }
        }
        k.box(g, paint, 0.5, 0.5, len, sx, 1.15, 0);
      });
      [-0.3, -0.1, 0.1, 0.3].forEach(function (t) {
        var y = 4 * h * 0.9 * (t + 0.5) * (0.5 - t) + 1.2;
        k.box(g, paint, x0 * 2, 0.3, 0.3, 0, y, t * len);
      });
      if (this.on) {
        for (var b = -4; b <= 4; b++) {
          var bt = b / 10 + 0.5;
          k.sphere(g, 'glow:#ffd58a', 0.18, -x0, 4 * h * 0.9 * bt * (1 - bt) + 1.6, b / 10 * len);
          k.sphere(g, 'glow:#ffd58a', 0.18, x0, 4 * h * 0.9 * bt * (1 - bt) + 1.6, b / 10 * len);
        }
      }
    }
    return k.bake(g);
  };

  Scenery.prototype.minaret = function (g, x, z, r, h, paint) {
    var k = this.kit;
    k.cyl(g, paint, r, h * 0.82, x, h * 0.41, z, 'y', 'cyl8');
    k.cyl(g, U.shade(paint, -0.15), r * 1.5, 0.4, x, h * 0.45, z, 'y', 'cyl8');
    k.cyl(g, U.shade(paint, -0.15), r * 1.5, 0.4, x, h * 0.78, z, 'y', 'cyl8');
    k.part(g, 'dome', paint, r * 2.6, r * 3.2, r * 2.6, x, h * 0.82, z);
    k.cone(g, '#e8b923', 0.1, h * 0.08, x, h * 0.98, z);
  };

  Scenery.prototype.landmarkSide = function (item) {
    var k = this.kit, g = k.group(), self = this, THREE = this.THREE;
    var w = item.w, h = item.h, d = item.d, fx = d / 2, i;
    switch (item.id) {
      case 'mall':
        this.facadeBox(g, 'tower', '#3d7f94', d, h, w, 0, 0, 0);
        k.box(g, '#20242b', d + 0.6, 1.0, w + 0.6, 0, h + 0.5, 0);
        k.box(g, this.on ? 'glow:#ff3d7f' : '#d62246', 1.4, h * 0.85, 8, fx + 0.6, h * 0.45, 0);
        k.box(g, this.lamp('#fff1d0'), 0.1, 4.2, 6.4, fx + 1.32, 2.3, 0);
        k.plane(g, this.models.labelMat('સી.જી. સ્ક્વેર', '#15151c', '#ffe14d', 512, 128, { border: '#3df5ff' }),
          7.2, 1.8, fx + 1.34, h * 0.72, 0, Math.PI / 2);
        k.box(g, this.on ? 'glow:#3df5ff' : '#5bb8c9', 0.12, 5, 7, fx + 0.1, h * 0.5, -9.5);
        k.box(g, this.on ? 'glow:#ffe14d' : '#e8c64a', 0.12, 5, 7, fx + 0.1, h * 0.5, 9.5);
        break;
      case 'corporateTower':
        this.facadeBox(g, 'tower', '#4f86b3', d, h * 0.62, w, 0, 0, 0);
        this.facadeBox(g, 'tower', '#6fa3cc', d * 0.7, h * 0.3, w * 0.7, 0, 0, h * 0.62);
        k.box(g, '#dfe6ec', d * 0.4, h * 0.05, w * 0.4, 0, h * 0.945, 0);
        k.cyl(g, '#8d9096', 0.15, h * 0.1, 0, h * 1.0, 0, 'y', 'cyl8');
        k.sphere(g, 'glow:#ff2a2a', 0.3, 0, h * 1.05, 0);
        k.box(g, this.on ? 'glow:#00c2ff' : '#2aa0c8', d + 0.3, 1.2, w + 0.3, 0, h * 0.62, 0);
        k.box(g, '#2a2f36', d + 3, 0.4, w * 0.5, 1.5, 5, 0);
        break;
      case 'jamaMasjid':
        k.box(g, STONE, d, h * 0.45, w, 0, h * 0.225, 0);
        k.box(g, STONE, d * 0.7, h * 0.62, w * 0.3, 1.5, h * 0.31, 0);
        k.box(g, '#3a2a1c', 0.3, h * 0.42, w * 0.16, d * 0.35 + 1.55, h * 0.24, 0);
        k.part(g, 'disc', '#3a2a1c', w * 0.16, w * 0.16, 1, d * 0.35 + 1.71, h * 0.45, 0).rotation.y = Math.PI / 2;
        for (i = -2; i <= 2; i++) {
          if (i === 0) continue;
          k.box(g, '#3a2a1c', 0.3, h * 0.24, 2.0, fx + 0.05, h * 0.15, i * w * 0.2);
          k.part(g, 'dome', STONE_DARK, 3.6, 3.0, 3.6, -1, h * 0.45, i * w * 0.2);
        }
        k.part(g, 'dome', STONE_DARK, 6.5, 5.5, 6.5, -1, h * 0.62, 0);
        this.minaret(g, d * 0.35 + 1.2, -w * 0.19, 0.95, h, STONE);
        this.minaret(g, d * 0.35 + 1.2, w * 0.19, 0.95, h, STONE);
        for (i = -9; i <= 9; i++) k.box(g, STONE, 0.5, 0.7, 0.9, fx, h * 0.45 + 0.35, i * w / 19.5);
        break;
      case 'sidiSaiyyed':
        k.box(g, STONE, d, h * 0.8, w, 0, h * 0.4, 0);
        k.box(g, STONE_DARK, d + 0.5, 0.5, w + 0.5, 0, h * 0.8, 0);
        for (i = -2; i <= 2; i++) {
          // The famous carved jali windows: arches that glow from within at night.
          k.box(g, this.on ? 'glow:#e8a13a' : '#5a4330', 0.2, h * 0.34, 2.6, fx + 0.04, h * 0.27, i * w * 0.19);
          k.part(g, 'disc', this.on ? 'glow:#e8a13a' : '#5a4330', 2.6, 2.6, 1, fx + 0.15, h * 0.44, i * w * 0.19).rotation.y = Math.PI / 2;
          k.box(g, STONE_DARK, 0.3, h * 0.5, 0.12, fx + 0.2, h * 0.3, i * w * 0.19);
          k.box(g, STONE_DARK, 0.3, 0.12, 2.6, fx + 0.2, h * 0.3, i * w * 0.19);
        }
        this.minaret(g, fx - 0.8, -w / 2 + 0.9, 0.8, h * 1.25, STONE);
        this.minaret(g, fx - 0.8, w / 2 - 0.9, 0.8, h * 1.25, STONE);
        for (i = -8; i <= 8; i++) k.box(g, STONE, 0.5, 0.6, 0.8, fx, h * 0.8 + 0.5, i * w / 17.5);
        break;
      case 'choliMarket':
        for (i = 0; i < 7; i++) {
          var z = -w / 2 + 2 + i * (w - 4) / 6;
          k.box(g, '#6b4423', 0.08, 2.9, 0.08, fx - 0.3, 1.45, z - 1.7);
          k.box(g, FABRICS[i % 8], d * 0.9, 0.07, 3.6, 0, 3.0 + (i % 2) * 0.2, z);
          for (var j = 0; j < 7; j++) {
            k.box(g, FABRICS[(i * 3 + j * 5) % 8], 0.06, 1.5, 0.4, fx - 0.4, 1.95, z - 1.35 + j * 0.45);
            k.box(g, FABRICS[(i * 3 + j * 5 + 3) % 8], 0.08, 0.3, 0.42, fx - 0.38, 1.3, z - 1.35 + j * 0.45);
          }
          k.box(g, '#8a6a48', d * 0.5, 0.8, 3.2, -0.6, 0.4, z);
          this.addPerson(g, fx - 1.2, z + 0.4, i * 3 + 1, false);
          if (this.on) {
            k.sphere(g, 'glow:#ffe9b0', 0.1, fx - 0.2, 2.8, z);
            this.halo(g, '#ffd58a', 3, fx - 0.2, 2.8, z);
          }
        }
        k.plane(g, this.models.labelMat('ચણિયા ચોળી બજાર', '#8a1c4a', '#ffe14d', 512, 128, { border: '#ffe14d' }),
          9, 1.6, fx - 0.1, 4.3, 0, Math.PI / 2);
        break;
      case 'iskcon':
        k.box(g, '#f4efe6', d, h * 0.22, w, 0, h * 0.11, 0);
        k.box(g, '#e8d9b8', d + 1, 0.6, w + 1, 0, h * 0.22, 0);
        for (i = 0; i < 5; i++) k.box(g, '#e0d8c8', 2.4, 0.3, w * 0.5 - i * 1.2, fx + 1.4 - i * 0.3, 0.15 + i * 0.3, 0);
        [[-w * 0.3, 0.72], [0, 1], [w * 0.3, 0.72]].forEach(function (p) {
          for (var s = 0; s < 6; s++) {
            var r = (3.6 - s * 0.55) * p[1];
            k.cyl(g, s % 2 ? '#f4efe6' : '#efe3cc', r, h * 0.11 * p[1], 0, h * 0.22 + h * 0.11 * p[1] * (s + 0.5), p[0], 'y', 'cyl8');
          }
          var top = h * 0.22 + h * 0.66 * p[1];
          k.part(g, 'dome', '#e8b923', 1.4 * p[1], 1.6 * p[1], 1.4 * p[1], 0, top, p[0]);
          k.cyl(g, '#e8b923', 0.06, 2.6, 0, top + 1.6, p[0], 'y', 'cyl8');
          k.box(g, '#ff8f00', 0.05, 0.6, 1.0, 0, top + 2.5, p[0] + 0.55);
        });
        for (i = -3; i <= 3; i++) k.box(g, this.lamp('#ffe2b0'), 0.1, h * 0.12, 1.6, fx + 0.03, h * 0.1, i * w * 0.13);
        break;
      case 'gandhiAshram':
        k.box(g, '#f4f1ea', d, h * 0.5, w, 0, h * 0.25, 0);
        [-1, 1].forEach(function (s) {
          var roof = k.box(g, '#a8492c', d * 0.68, 0.3, w + 1.6, s * d * 0.28, h * 0.72, 0);
          roof.rotation.z = -s * 0.5;
        });
        k.box(g, '#a8492c', 3.4, 0.25, w + 1.6, fx + 1.2, h * 0.47, 0);
        for (i = -4; i <= 4; i++) k.box(g, '#6b4423', 0.22, h * 0.45, 0.22, fx + 2.6, h * 0.225, i * w / 8.6);
        for (i = -3; i <= 3; i++) k.box(g, '#6b4423', 0.08, 1.9, 1.3, fx + 0.03, 1.4, i * w / 7.4);
        // A charkha (spinning wheel), the symbol of the ashram.
        var ch = k.group(g, fx + 3.4, 1.3, w * 0.34);
        k.part(ch, 'torus', '#5a3a20', 2.0, 2.0, 3, 0, 0, 0).rotation.y = Math.PI / 2;
        for (i = 0; i < 4; i++) k.box(ch, '#5a3a20', 0.06, 1.9, 0.06, 0, 0, 0).rotation.x = i * Math.PI / 4;
        k.box(ch, '#5a3a20', 0.5, 0.12, 2.6, 0, -1.1, 0.6);
        this.addTree(g, -2, -w * 0.4, 1, 1.3);
        this.addTree(g, fx + 3, -w * 0.42, 2, 0.9);
        break;
      case 'kankariaWheel':
        var R = h * 0.43, hub = h * 0.52;
        [-1, 1].forEach(function (s) {
          var leg = k.box(g, '#e53935', 0.5, hub * 1.12, 0.5, 0, hub * 0.5, s * R * 0.34);
          leg.rotation.x = -s * 0.32;
        });
        var spin = k.group(g, 0.6, hub, 0, 'spin');
        spin.userData.dynamic = true;
        k.part(spin, 'ring', '#ffffff', R * 2, R * 2, 14, 0, 0, 0).rotation.y = Math.PI / 2;
        k.part(spin, 'ring', '#fdd835', R * 1.5, R * 1.5, 10, 0, 0, 0).rotation.y = Math.PI / 2;
        for (i = 0; i < 6; i++) k.box(spin, '#eceff1', 0.14, R * 2, 0.14, 0, 0, 0).rotation.x = i * Math.PI / 6;
        for (i = 0; i < 12; i++) {
          var a = i * Math.PI / 6;
          k.box(spin, self.on ? 'glow:' + FABRICS[i % 8] : FABRICS[i % 8], 1.3, 1.3, 1.3, 0, Math.cos(a) * R, Math.sin(a) * R);
        }
        k.cyl(g, '#37474f', 0.6, 1.6, 0.4, hub, 0, 'x');
        // Carnival tents at the base.
        [-w * 0.36, w * 0.36].forEach(function (z, n) {
          k.cyl(g, n ? '#ffffff' : '#fdd835', 2.4, 2.2, 1.5, 1.1, z, 'y');
          k.cone(g, n ? '#e53935' : '#1e88e5', 2.9, 2.4, 1.5, 3.4, z);
        });
        break;
      case 'balloon':
        var bob = k.group(g, 0, 0, 0, 'bob');
        bob.userData.dynamic = true;
        k.part(bob, 'sphere', '#fdd835', 11, 12.5, 11, 0, h * 0.8, 0);
        for (i = 0; i < 6; i++) {
          var gore = k.part(bob, 'sphere', i % 2 ? '#e53935' : '#1e88e5', 11.2, 12.6, 2.2, 0, h * 0.8, 0);
          gore.rotation.y = i * Math.PI / 6;
        }
        k.cone(bob, '#fdd835', 3.4, 4, 0, h * 0.8 - 7.4, 0).rotation.x = Math.PI;
        k.part(bob, 'ring', '#8d6e63', 4.4, 4.4, 30, 0, h * 0.8 - 10.4, 0).rotation.x = Math.PI / 2;
        k.box(bob, '#cfd8dc', 0.05, h * 0.8 - 10.4, 0.05, 0, (h * 0.8 - 10.4) / 2, 0);
        k.cyl(g, '#90a4ae', 4.5, 0.6, 0, 0.3, 0, 'y');
        break;
      case 'scienceDome':
        k.cyl(g, '#dfe7ee', 10, 2.4, 0, 1.2, 0, 'y');
        k.part(g, 'sphere', '#2d7fc4', 21, 21, 21, 0, h * 0.54, 0);
        for (i = -2; i <= 2; i++) {
          var rr = Math.cos(i * 0.5) * 21.3;
          k.part(g, 'ring', '#e8f4ff', rr, rr, 5, 0, h * 0.54 + Math.sin(i * 0.5) * 10.5, 0).rotation.x = Math.PI / 2;
        }
        for (i = 0; i < 4; i++) k.part(g, 'ring', '#e8f4ff', 21.3, 21.3, 5, 0, h * 0.54, 0).rotation.y = i * Math.PI / 4;
        k.box(g, '#cfd8dc', 8, 5, 12, fx - 3, 2.5, w * 0.36);
        k.box(g, this.lamp('#c8ecff'), 0.1, 3, 10, fx + 1.03, 2.4, w * 0.36);
        k.plane(g, this.models.labelMat('સાયન્સ સિટી', '#0d3b66', '#ffffff', 512, 128, { border: '#00c2a8' }),
          9, 1.9, fx + 1.06, 6.2, w * 0.36, Math.PI / 2);
        break;
      case 'rocket':
        k.cyl(g, '#8d9096', 4, 1.0, 0, 0.5, 0, 'y');
        k.cyl(g, '#f5f5f5', 1.5, h * 0.66, 0, h * 0.38, 0, 'y');
        k.cone(g, '#ff8f00', 1.5, h * 0.2, 0, h * 0.81, 0);
        k.cyl(g, '#ff9933', 1.54, 1.2, 0, h * 0.56, 0, 'y');
        k.cyl(g, '#138808', 1.54, 1.2, 0, h * 0.48, 0, 'y');
        [-1, 1].forEach(function (s) {
          k.cyl(g, '#e0e0e0', 0.7, h * 0.36, 0, h * 0.23, s * 2.2, 'y');
          k.cone(g, '#c62828', 0.7, 2.4, 0, h * 0.41 + 1.2, s * 2.2);
          k.box(g, '#c62828', 0.15, 3.2, 2.0, 0, 2.6, s * 3.2);
        });
        k.box(g, STEEL, 0.5, h * 0.7, 0.5, -3, h * 0.35, 0);
        k.box(g, STEEL, 2.6, 0.3, 0.4, -1.6, h * 0.6, 0);
        break;
      case 'patang':
        k.cyl(g, CONCRETE, 2.4, h * 0.74, 0, h * 0.37, 0, 'y');
        k.cyl(g, '#d7ccc8', 8, 1.0, 0, h * 0.74, 0, 'y');
        k.cyl(g, this.on ? 'glow:#ffd58a' : '#6f8fa8', 7.6, 2.4, 0, h * 0.74 + 1.7, 0, 'y');
        k.cyl(g, '#d7ccc8', 8.2, 0.8, 0, h * 0.74 + 3.3, 0, 'y');
        k.cone(g, '#bcaaa4', 8.2, 2.6, 0, h * 0.74 + 5.0, 0);
        k.cyl(g, '#8d9096', 0.2, h * 0.12, 0, h * 0.92, 0, 'y', 'cyl8');
        k.sphere(g, 'glow:#ff2a2a', 0.4, 0, h * 0.985, 0);
        break;
      case 'waterTank':
        [[-3, -3], [3, -3], [-3, 3], [3, 3]].forEach(function (p) {
          k.box(g, CONCRETE, 0.7, h * 0.66, 0.7, p[0], h * 0.33, p[1]);
        });
        [0.22, 0.44].forEach(function (t) {
          k.box(g, CONCRETE, 6.7, 0.5, 0.5, 0, h * t, -3);
          k.box(g, CONCRETE, 6.7, 0.5, 0.5, 0, h * t, 3);
          k.box(g, CONCRETE, 0.5, 0.5, 6.7, -3, h * t, 0);
          k.box(g, CONCRETE, 0.5, 0.5, 6.7, 3, h * t, 0);
        });
        k.cyl(g, '#eceff1', 5, h * 0.27, 0, h * 0.8, 0, 'y');
        k.cyl(g, '#1e88e5', 5.05, 1.2, 0, h * 0.8, 0, 'y');
        k.cone(g, '#cfd8dc', 5, 1.4, 0, h * 0.935 + 0.7, 0);
        k.box(g, STEEL, 0.1, h * 0.8, 0.6, 3.5, h * 0.4, 0);
        break;
      default: // construction
        var floors = 7, fh = h * 0.1;
        for (i = 0; i < floors; i++) {
          k.box(g, CONCRETE, d, 0.35, w * 0.7, 0, (i + 1) * fh, -w * 0.12);
          for (var cx = -1; cx <= 1; cx++) {
            for (var cz = -2; cz <= 2; cz++) {
              k.box(g, '#a7a39a', 0.5, fh, 0.5, cx * (d / 2 - 0.4), (i + 0.5) * fh, -w * 0.12 + cz * w * 0.17);
            }
          }
        }
        k.box(g, '#2e7d32', 0.1, fh * 4, w * 0.7, fx + 0.1, fh * 5, -w * 0.12);
        k.box(g, '#1565c0', 0.12, 2.4, w, fx + 2.2, 1.2, 0);
        // Tower crane.
        k.box(g, '#fbc02d', 0.9, h, 0.9, -2, h / 2, w * 0.4);
        k.box(g, '#fbc02d', 0.7, 0.7, w * 0.95, -2, h + 0.4, 0);
        k.box(g, '#616161', 1.6, 1.6, 2.2, -2, h - 0.5, w * 0.46);
        k.box(g, '#212121', 0.05, h * 0.3, 0.05, -2, h * 0.85, -w * 0.3);
        k.box(g, '#fbc02d', 1.0, 0.6, 1.0, -2, h * 0.7 - 0.3, -w * 0.3);
        k.sphere(g, 'glow:#ff2a2a', 0.3, -2, h + 1, w * 0.4);
    }
    var baked = k.bake(g);
    if (item.id === 'kankariaWheel') baked.userData.anim = 'spin';
    if (item.id === 'balloon') baked.userData.anim = 'bob';
    return baked;
  };

  // ------------------------------------------------------------------- lookup

  Scenery.prototype.key = function (item) {
    if (item.type === 'landmark') return 'lm:' + item.id;
    if (item.type === 'streetlight' || item.type === 'signal' || item.type === 'bench') return item.type;
    return item.type + ':' + item.variant;
  };

  Scenery.prototype.build = function (item) {
    if (item.type === 'landmark') {
      switch (item.id) {
        case 'teenDarwaza': case 'kankariaGate': case 'gardenGate': case 'societyGate':
          return this.gate(item, item.id);
        case 'flyover': case 'atalBridge': case 'ellisTruss':
          return this.overpass(item, item.id);
        default:
          return this.landmarkSide(item);
      }
    }
    if (typeof this[item.type] === 'function') return this[item.type](item);
    return this.kit.group();
  };

  /** A fresh instance (clone of the cached prototype) for an item. */
  Scenery.prototype.instance = function (item) {
    var key = this.key(item);
    var proto = this.protos[key];
    if (!proto) proto = this.protos[key] = this.build(item);
    var obj = proto.clone();
    obj.userData.key = key;
    return obj;
  };

  AAR.webgl.Scenery = Scenery;
})(typeof window !== 'undefined' ? window : globalThis);
