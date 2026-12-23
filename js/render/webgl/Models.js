/*
 * Procedural vehicle, obstacle and pickup models for the WebGL renderer.
 * Every model is built facing -z (the direction of travel) and baked by
 * the Kit into a couple of meshes.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  AAR.webgl = AAR.webgl || {};

  var CAR_COLORS = ['#f2f2f0', '#c9ccd1', '#b01e28', '#1f4e8c', '#3b3f45', '#7a1f2b', '#e6e1d3', '#2f6b4f'];
  var SHIRTS = ['#d94f4f', '#3f7fd9', '#e8e2d0', '#f0a030', '#4caf50', '#8e5bd1', '#f06292', '#ffffff'];
  var SKIN_TONE = '#a8734e';
  var DARK = '#1b1b1d';
  var GLASS = '#1c2530';

  function Models(THREE, kit, textures, theme) {
    this.THREE = THREE;
    this.kit = kit;
    this.tex = textures;
    this.theme = theme;
    this.headPaint = theme.lightsOn ? 'glow:#fff4c8' : '#f3f0e4';
    this.tailPaint = theme.lightsOn ? 'glow:#ff2a2a' : 'glow:#b01818';
    this._labelMats = {};
  }

  /** Unlit material showing a text label (plates, boards). */
  Models.prototype.labelMat = function (text, bg, fg, w, h, options) {
    var key = [text, bg, fg, w, h].join('|');
    if (this._labelMats[key]) return this._labelMats[key];
    var THREE = this.THREE;
    var map = this.tex.label(text, bg, fg, w, h, options);
    var mat = map
      ? new THREE.MeshBasicMaterial({ map: map, toneMapped: false })
      : new THREE.MeshBasicMaterial({ color: bg, toneMapped: false });
    if (!this.theme.lightsOn) mat.color.multiplyScalar(0.92);
    this.kit.own(mat);
    this._labelMats[key] = mat;
    return mat;
  };

  Models.prototype.wheel = function (parent, x, y, z, r, w, name, dynamic) {
    var k = this.kit;
    var g = k.group(parent, x, y, z, name);
    if (dynamic) g.userData.dynamic = true;
    k.cyl(g, '#141416', r, w, 0, 0, 0, 'x');
    k.cyl(g, '#8d9096', r * 0.56, w + 0.02, 0, 0, 0, 'x', 'cyl8');
    k.box(g, '#4d5056', w + 0.03, r * 1.1, 0.05, 0, 0, 0);
    k.box(g, '#4d5056', w + 0.03, 0.05, r * 1.1, 0, 0, 0);
    return g;
  };

  Models.prototype.rider = function (parent, x, y, z, shirt, helmet) {
    var k = this.kit;
    var torso = k.box(parent, shirt, 0.42, 0.56, 0.26, x, y + 0.3, z);
    torso.rotation.x = -0.2;
    k.sphere(parent, SKIN_TONE, 0.12, x, y + 0.72, z - 0.08);
    if (helmet) k.sphere(parent, helmet, 0.15, x, y + 0.75, z - 0.07);
    else k.box(parent, '#151515', 0.22, 0.08, 0.22, x, y + 0.82, z - 0.07);
    k.box(parent, shirt, 0.1, 0.1, 0.46, x - 0.24, y + 0.38, z - 0.3);
    k.box(parent, shirt, 0.1, 0.1, 0.46, x + 0.24, y + 0.38, z - 0.3);
    k.box(parent, '#2b2f3a', 0.14, 0.42, 0.2, x - 0.17, y - 0.1, z - 0.05);
    k.box(parent, '#2b2f3a', 0.14, 0.42, 0.2, x + 0.17, y - 0.1, z - 0.05);
  };

  /**
   * The auto rickshaw. `player` builds the detailed, animated version
   * (separate body, steering fork and wheels, switchable lights).
   */
  Models.prototype.rickshaw = function (skin, player) {
    var k = this.kit, THREE = this.THREE, self = this;
    var G = skin.body, Y = skin.canopy, S = skin.stripe || Y, seat = skin.seat || '#4a2f1c';
    var rootG = k.group(null, 0, 0, 0, 'rickshaw');
    var body = k.group(rootG, 0, 0, 0, 'body');
    if (player) body.userData.dynamic = true;
    var out = { brakeMat: null, indL: null, indR: null };

    // Chassis, passenger tub and front cowl.
    k.box(body, DARK, 1.22, 0.1, 2.3, 0, 0.36, 0.05);
    k.box(body, G, 1.3, 0.62, 1.3, 0, 0.72, 0.62);
    k.box(body, S, 1.32, 0.07, 1.32, 0, 0.93, 0.62);
    k.box(body, G, 1.12, 0.66, 0.62, 0, 0.72, -0.46);
    k.part(body, 'cyl', G, 1.12, 0.66, 0.84, 0, 0.72, -0.78);
    k.box(body, S, 1.14, 0.06, 0.66, 0, 0.98, -0.46);
    k.box(body, DARK, 1.3, 0.1, 0.1, 0, 0.4, 1.3);

    // Windshield, pillars and canopy.
    var ws = k.box(body, this.glassMat(), 1.04, 0.64, 0.03, 0, 1.42, -1.0);
    ws.rotation.x = -0.18;
    k.box(body, DARK, 1.12, 0.06, 0.06, 0, 1.08, -1.06);
    [-1, 1].forEach(function (s) {
      var pf = k.box(body, DARK, 0.05, 0.76, 0.05, s * 0.55, 1.42, -1.0);
      pf.rotation.x = -0.18;
      k.box(body, DARK, 0.05, 0.74, 0.05, s * 0.64, 1.4, 0.0);
      k.box(body, Y, 0.04, 0.74, 0.52, s * 0.66, 1.4, 1.02);
    });
    k.box(body, Y, 1.38, 0.09, 2.45, 0, 1.8, 0.1);
    var visor = k.box(body, Y, 1.38, 0.06, 0.34, 0, 1.76, -1.2);
    visor.rotation.x = 0.35;
    k.box(body, Y, 1.34, 0.74, 0.07, 0, 1.4, 1.27);
    k.box(body, '#1d2228', 0.74, 0.3, 0.04, 0, 1.47, 1.3);

    // Interior: seats, handlebar and the driver in khaki.
    k.box(body, seat, 1.12, 0.14, 0.5, 0, 1.0, 0.72);
    k.box(body, seat, 1.12, 0.5, 0.1, 0, 1.25, 1.02);
    k.box(body, seat, 0.5, 0.1, 0.4, 0, 0.98, -0.18);
    k.cyl(body, '#c9ccd1', 0.025, 0.72, 0, 1.14, -0.74, 'x');
    k.box(body, DARK, 0.3, 0.12, 0.2, 0, 1.08, -0.82);
    var torso = k.box(body, '#b59a6a', 0.44, 0.56, 0.26, 0, 1.3, -0.22);
    torso.rotation.x = -0.12;
    k.sphere(body, SKIN_TONE, 0.12, 0, 1.7, -0.27);
    k.box(body, '#2a2a2a', 0.2, 0.06, 0.2, 0, 1.8, -0.27);
    k.box(body, '#b59a6a', 0.1, 0.1, 0.5, -0.26, 1.3, -0.5);
    k.box(body, '#b59a6a', 0.1, 0.1, 0.5, 0.26, 1.3, -0.5);

    // Lights and number plate.
    k.sphere(body, this.headPaint, 0.11, 0, 0.92, -1.18);
    k.box(body, 'glow:#ff9d1a', 0.1, 0.07, 0.04, -0.42, 0.9, -1.08);
    k.box(body, 'glow:#ff9d1a', 0.1, 0.07, 0.04, 0.42, 0.9, -1.08);
    if (player) {
      out.brakeMat = k.own(new THREE.MeshBasicMaterial({ color: 0x701010, toneMapped: false }));
      out.indL = k.own(new THREE.MeshBasicMaterial({ color: 0x6b4208, toneMapped: false }));
      out.indR = k.own(new THREE.MeshBasicMaterial({ color: 0x6b4208, toneMapped: false }));
      k.box(body, out.brakeMat, 0.16, 0.1, 0.04, -0.5, 0.84, 1.29);
      k.box(body, out.brakeMat, 0.16, 0.1, 0.04, 0.5, 0.84, 1.29);
      k.box(body, out.indL, 0.1, 0.08, 0.04, -0.5, 0.96, 1.29);
      k.box(body, out.indR, 0.1, 0.08, 0.04, 0.5, 0.96, 1.29);
    } else {
      k.box(body, this.tailPaint, 0.16, 0.1, 0.04, -0.5, 0.84, 1.29);
      k.box(body, this.tailPaint, 0.16, 0.1, 0.04, 0.5, 0.84, 1.29);
    }
    k.plane(body, this.labelMat('GJ 01 AR 2026', '#f4c20d', '#111111', 256, 64, { border: '#111111' }),
      0.56, 0.15, 0, 0.62, 1.285);

    // Front fork with the single steering wheel.
    var fork = k.group(rootG, 0, 0, -1.04, 'fork');
    if (player) fork.userData.dynamic = true;
    this.wheel(fork, 0, 0.27, 0, 0.27, 0.13, 'wheelF', player);
    k.box(fork, G, 0.2, 0.07, 0.62, 0, 0.6, 0);
    k.box(fork, '#8d9096', 0.04, 0.5, 0.04, -0.1, 0.52, 0);
    k.box(fork, '#8d9096', 0.04, 0.5, 0.04, 0.1, 0.52, 0);

    this.wheel(rootG, -0.6, 0.27, 0.78, 0.27, 0.14, 'wheelL', player);
    this.wheel(rootG, 0.6, 0.27, 0.78, 0.27, 0.14, 'wheelR', player);

    var baked = k.bake(rootG, { material: player ? k.shinyMat : k.litMat });
    baked.userData.kind = 'auto';
    if (player) {
      self._attachPlayerExtras(baked);
      baked.materialsFx = out;
    }
    return baked;
  };

  Models.prototype.glassMat = function () {
    if (!this._glass) {
      this._glass = this.kit.own(new this.THREE.MeshLambertMaterial({
        color: 0x9fc4d8, transparent: true, opacity: 0.35, depthWrite: false
      }));
    }
    return this._glass;
  };

  /** Shield bubble and boost flame, hidden until the effects are active. */
  Models.prototype._attachPlayerExtras = function (group) {
    var THREE = this.THREE, k = this.kit;
    var shieldMat = k.own(new THREE.MeshBasicMaterial({
      color: 0x3dff9a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    var shield = new THREE.Mesh(k.geos.sphere, shieldMat);
    shield.name = 'shield';
    shield.scale.set(2.6, 2.7, 3.9);
    shield.position.set(0, 1.0, 0.05);
    shield.visible = false;
    group.add(shield);

    var flameMat = k.own(new THREE.MeshBasicMaterial({
      color: 0xff8a1a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
    }));
    var flame = new THREE.Mesh(k.geos.cone, flameMat);
    flame.name = 'flame';
    flame.scale.set(0.45, 1.4, 0.45);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(0, 0.5, 2.0);
    flame.visible = false;
    group.add(flame);
  };

  Models.prototype.car = function (variant) {
    var k = this.kit, c = CAR_COLORS[variant % CAR_COLORS.length];
    var g = k.group();
    var hatch = variant % 2 === 1;
    k.box(g, c, 1.7, 0.55, 4.0, 0, 0.62, 0);
    k.box(g, c, 1.52, 0.5, hatch ? 2.6 : 2.0, 0, 1.13, hatch ? 0.55 : 0.2);
    k.box(g, GLASS, 1.54, 0.34, hatch ? 2.3 : 1.7, 0, 1.15, hatch ? 0.5 : 0.2);
    k.box(g, GLASS, 1.36, 0.36, 0.05, 0, 1.14, hatch ? 1.86 : 1.21);
    k.box(g, GLASS, 1.36, 0.36, 0.05, 0, 1.14, hatch ? -0.76 : -0.81);
    k.box(g, DARK, 1.74, 0.16, 0.12, 0, 0.42, 2.0);
    k.box(g, DARK, 1.74, 0.16, 0.12, 0, 0.42, -2.0);
    k.box(g, this.tailPaint, 0.34, 0.14, 0.05, -0.6, 0.74, 2.0);
    k.box(g, this.tailPaint, 0.34, 0.14, 0.05, 0.6, 0.74, 2.0);
    k.box(g, this.headPaint, 0.34, 0.14, 0.05, -0.6, 0.7, -2.0);
    k.box(g, this.headPaint, 0.34, 0.14, 0.05, 0.6, 0.7, -2.0);
    k.box(g, '#f5f5f5', 0.5, 0.13, 0.03, 0, 0.6, 2.01);
    var self = this;
    [[-0.8, 1.25], [0.8, 1.25], [-0.8, -1.25], [0.8, -1.25]].forEach(function (p) {
      self.wheel(g, p[0], 0.3, p[1], 0.3, 0.22);
    });
    return k.bake(g);
  };

  Models.prototype.bus = function () {
    var k = this.kit, g = k.group(), self = this;
    k.box(g, '#c0262d', 2.5, 2.55, 9.5, 0, 1.85, 0);
    k.box(g, '#f1e9d2', 2.52, 0.36, 9.52, 0, 1.0, 0);
    k.box(g, GLASS, 2.54, 0.8, 8.6, 0, 2.3, 0);
    k.box(g, GLASS, 1.9, 0.8, 0.05, 0, 2.3, 4.76);
    k.box(g, GLASS, 2.2, 1.15, 0.05, 0, 2.1, -4.76);
    k.box(g, DARK, 2.54, 0.3, 0.14, 0, 0.6, 4.75);
    k.box(g, DARK, 2.54, 0.3, 0.14, 0, 0.6, -4.75);
    k.box(g, this.tailPaint, 0.3, 0.3, 0.05, -1.0, 1.1, 4.77);
    k.box(g, this.tailPaint, 0.3, 0.3, 0.05, 1.0, 1.1, 4.77);
    k.box(g, this.headPaint, 0.32, 0.2, 0.05, -0.95, 0.95, -4.77);
    k.box(g, this.headPaint, 0.32, 0.2, 0.05, 0.95, 0.95, -4.77);
    k.plane(g, this.labelMat('AMTS', '#f1e9d2', '#c0262d', 256, 96), 1.5, 0.52, 0, 1.52, 4.78);
    k.plane(g, this.labelMat('લાલ દરવાજા', '#111111', '#ffcf33', 256, 64), 1.9, 0.42, 0, 2.93, -4.78, Math.PI);
    [[-1.08, 3], [1.08, 3], [-1.08, -3], [1.08, -3]].forEach(function (p) {
      self.wheel(g, p[0], 0.48, p[1], 0.48, 0.3);
    });
    return k.bake(g);
  };

  Models.prototype.truck = function (variant) {
    var k = this.kit, g = k.group(), self = this;
    var cargo = ['#2f7d4f', '#1f5fa8', '#b5522a', '#8a2be2'][variant % 4];
    k.box(g, DARK, 2.2, 0.3, 7.0, 0, 0.8, 0);
    k.box(g, '#d9822b', 2.3, 1.9, 1.8, 0, 1.85, -2.7);
    k.box(g, GLASS, 2.1, 0.8, 0.05, 0, 2.2, -3.61);
    k.box(g, '#ffd23a', 2.34, 0.3, 1.84, 0, 2.95, -2.7);
    k.box(g, '#c21a1a', 2.0, 0.25, 0.1, 0, 3.2, -3.5);
    k.box(g, cargo, 2.4, 2.1, 5.3, 0, 2.0, 0.95);
    k.box(g, '#ffd23a', 2.42, 0.14, 5.32, 0, 2.55, 0.95);
    k.box(g, this.tailPaint, 0.28, 0.2, 0.05, -1.0, 0.85, 3.62);
    k.box(g, this.tailPaint, 0.28, 0.2, 0.05, 1.0, 0.85, 3.62);
    k.box(g, this.headPaint, 0.3, 0.22, 0.05, -0.85, 1.15, -3.62);
    k.box(g, this.headPaint, 0.3, 0.22, 0.05, 0.85, 1.15, -3.62);
    k.plane(g, this.labelMat('HORN OK PLEASE', '#7a1212', '#ffd23a', 512, 200, { border: '#ffd23a', scale: 0.3 }),
      2.3, 0.95, 0, 1.75, 3.62);
    [[-1.0, 2.4], [1.0, 2.4], [-1.0, 1.3], [1.0, 1.3], [-1.0, -2.6], [1.0, -2.6]].forEach(function (p) {
      self.wheel(g, p[0], 0.5, p[1], 0.5, 0.3);
    });
    return k.bake(g);
  };

  Models.prototype.bike = function (variant) {
    var k = this.kit, g = k.group();
    var c = CAR_COLORS[(variant + 2) % CAR_COLORS.length];
    this.wheel(g, 0, 0.3, 0.68, 0.3, 0.1);
    this.wheel(g, 0, 0.3, -0.68, 0.3, 0.1);
    k.box(g, '#26282c', 0.16, 0.34, 1.25, 0, 0.6, 0);
    k.box(g, c, 0.3, 0.25, 0.5, 0, 0.86, -0.2);
    k.box(g, DARK, 0.28, 0.1, 0.62, 0, 0.9, 0.36);
    k.cyl(g, '#c9ccd1', 0.02, 0.62, 0, 1.08, -0.52, 'x');
    k.sphere(g, this.headPaint, 0.1, 0, 0.95, -0.72);
    k.box(g, this.tailPaint, 0.14, 0.08, 0.05, 0, 0.82, 0.7);
    this.rider(g, 0, 1.05, 0.1, SHIRTS[variant % SHIRTS.length], variant % 2 ? '#2a2a2e' : null);
    return k.bake(g);
  };

  Models.prototype.scooter = function (variant) {
    var k = this.kit, g = k.group();
    var c = ['#e84a5f', '#2a9d8f', '#f4f1de', '#264653', '#e9c46a', '#8ecae6', '#ffffff', '#6d597a'][variant % 8];
    this.wheel(g, 0, 0.21, 0.6, 0.21, 0.12);
    this.wheel(g, 0, 0.21, -0.6, 0.21, 0.12);
    k.box(g, c, 0.42, 0.42, 0.95, 0, 0.55, 0.22);
    k.box(g, c, 0.44, 0.72, 0.1, 0, 0.72, -0.5);
    k.box(g, DARK, 0.36, 0.06, 0.5, 0, 0.34, -0.2);
    k.box(g, DARK, 0.34, 0.1, 0.7, 0, 0.8, 0.25);
    k.cyl(g, '#c9ccd1', 0.02, 0.58, 0, 1.1, -0.5, 'x');
    k.sphere(g, this.headPaint, 0.09, 0, 0.95, -0.57);
    k.box(g, this.tailPaint, 0.16, 0.1, 0.05, 0, 0.66, 0.7);
    this.rider(g, 0, 0.95, 0.05, SHIRTS[(variant + 3) % SHIRTS.length], variant % 3 === 0 ? '#c0392b' : null);
    if (variant % 3 === 1) {
      // Pillion passenger riding side-saddle in a bright dupatta.
      k.box(g, SHIRTS[(variant + 5) % SHIRTS.length], 0.4, 0.52, 0.24, 0, 1.22, 0.45);
      k.sphere(g, SKIN_TONE, 0.11, 0, 1.6, 0.43);
    }
    return k.bake(g);
  };

  Models.prototype.cow = function (variant) {
    var k = this.kit, g = k.group();
    var c = variant % 3 === 0 ? '#8a5a3c' : (variant % 3 === 1 ? '#efe9dc' : '#d8d2c4');
    k.box(g, c, 0.72, 0.74, 1.6, 0, 1.08, 0);
    k.box(g, c, 0.4, 0.2, 0.4, 0, 1.52, -0.45);
    k.box(g, c, 0.3, 0.4, 0.5, 0, 1.22, -1.0);
    k.box(g, '#3a2a20', 0.22, 0.14, 0.12, 0, 1.08, -1.26);
    k.cone(g, '#e8e0c8', 0.04, 0.22, -0.14, 1.52, -0.9);
    k.cone(g, '#e8e0c8', 0.04, 0.22, 0.14, 1.52, -0.9);
    [[-0.24, 0.6], [0.24, 0.6], [-0.24, -0.6], [0.24, -0.6]].forEach(function (p) {
      k.box(g, c, 0.15, 0.72, 0.15, p[0], 0.36, p[1]);
    });
    k.box(g, '#3a2a20', 0.05, 0.6, 0.05, 0, 1.0, 0.84);
    if (variant % 3 === 1) k.box(g, '#3a2a20', 0.74, 0.3, 0.5, 0, 1.2, 0.3);
    return k.bake(g);
  };

  Models.prototype.barrier = function () {
    var k = this.kit, g = k.group();
    for (var i = 0; i < 6; i++) {
      k.box(g, i % 2 ? '#f5f5f5' : '#d62828', 0.367, 0.42, 0.08, -0.92 + i * 0.367, 0.85, 0);
    }
    k.box(g, '#f4c20d', 2.2, 0.16, 0.06, 0, 0.42, 0);
    k.box(g, '#2b2b2e', 0.08, 1.05, 0.5, -1.0, 0.52, 0);
    k.box(g, '#2b2b2e', 0.08, 1.05, 0.5, 1.0, 0.52, 0);
    k.sphere(g, 'glow:#ffb020', 0.09, -1.0, 1.14, 0);
    k.sphere(g, 'glow:#ffb020', 0.09, 1.0, 1.14, 0);
    return k.bake(g);
  };

  Models.prototype.cone = function () {
    var k = this.kit, g = k.group();
    k.box(g, '#ff6a13', 0.46, 0.05, 0.46, 0, 0.03, 0);
    k.cone(g, '#ff6a13', 0.2, 0.62, 0, 0.36, 0);
    k.cyl(g, '#f5f5f5', 0.125, 0.1, 0, 0.36, 0);
    return k.bake(g);
  };

  /** Build the model for a traffic kind and variant. */
  Models.prototype.vehicle = function (kind, variant) {
    switch (kind) {
      case 'car': return this.car(variant);
      case 'bus': return this.bus(variant);
      case 'truck': return this.truck(variant);
      case 'bike': return this.bike(variant);
      case 'scooter': return this.scooter(variant);
      case 'auto': return this.rickshaw(AAR.Garage.skins[0], false);
      case 'cow': return this.cow(variant);
      case 'barrier': return this.barrier();
      case 'cone': return this.cone();
      default: return this.car(variant);
    }
  };

  /** How many distinct looks a kind has (keeps the prototype cache small). */
  Models.prototype.variantsOf = function (kind) {
    return { car: 8, truck: 4, bike: 8, scooter: 8, cow: 3 }[kind] || 1;
  };

  Models.prototype.pickup = function (type) {
    var k = this.kit, g = k.group();
    switch (type) {
      case 'coin':
        k.cyl(g, 'glow:#ffcf33', 0.42, 0.09, 0, 0, 0, 'z');
        k.cyl(g, 'glow:#e59a00', 0.3, 0.11, 0, 0, 0, 'z');
        k.box(g, 'glow:#fff2a8', 0.08, 0.34, 0.13, 0, 0, 0);
        break;
      case 'fuel':
        k.box(g, 'glow:#e63946', 0.56, 0.7, 0.3, 0, 0, 0);
        k.box(g, 'glow:#ffffff', 0.58, 0.16, 0.32, 0, 0.05, 0);
        k.box(g, 'glow:#8f1d27', 0.14, 0.14, 0.14, 0.14, 0.42, 0);
        k.box(g, 'glow:#8f1d27', 0.3, 0.06, 0.1, -0.08, 0.46, 0);
        break;
      case 'boost':
        var c1 = k.cone(g, 'glow:#38b6ff', 0.36, 0.5, 0, 0.18, 0, 'cone4');
        var c2 = k.cone(g, 'glow:#9ad8ff', 0.36, 0.5, 0, -0.22, 0, 'cone4');
        c1.rotation.y = c2.rotation.y = Math.PI / 4;
        break;
      case 'shield':
        k.sphere(g, 'glow:#2fd27c', 0.34, 0, 0, 0);
        var ring = k.part(g, 'torus', 'glow:#c6ffe0', 0.95, 0.95, 2.4, 0, 0, 0);
        ring.rotation.x = Math.PI / 2;
        break;
      default:
        k.box(g, 'glow:#b14aed', 0.62, 0.62, 0.62, 0, 0, 0);
        var m = this.labelMat('x2', '#b14aed', '#ffffff', 64, 64, { scale: 0.7 });
        k.plane(g, m, 0.6, 0.6, 0, 0, 0.32);
        k.plane(g, m, 0.6, 0.6, 0, 0, -0.32, Math.PI);
        k.plane(g, m, 0.6, 0.6, 0.32, 0, 0, Math.PI / 2);
        k.plane(g, m, 0.6, 0.6, -0.32, 0, 0, -Math.PI / 2);
    }
    return k.bake(g, { castShadow: false });
  };

  AAR.webgl.Models = Models;
  AAR.webgl.SHIRTS = SHIRTS;
  AAR.webgl.SKIN_TONE = SKIN_TONE;
})(typeof window !== 'undefined' ? window : globalThis);
