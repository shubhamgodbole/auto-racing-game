/*
 * WebGLGameRenderer: the primary renderer (Three.js + WebGL).
 * It only reads the shared GameState; all gameplay lives in GameSimulation.
 * It owns no loop: RendererManager calls render() from the single GameLoop.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  AAR.webgl = AAR.webgl || {};
  var U = AAR.util;

  var SEG = 4;             // metres per road ribbon segment
  var BEHIND = 40;         // metres of world kept behind the player
  var QUALITY = {
    high:   { pixelRatio: 2,    shadow: 2048, view: 300, particles: 180 },
    medium: { pixelRatio: 1.4,  shadow: 1024, view: 260, particles: 120 },
    low:    { pixelRatio: 1,    shadow: 0,    view: 210, particles: 60 }
  };
  var TIERS = ['high', 'medium', 'low'];

  function WebGLGameRenderer() {
    this.kind = 'webgl';
    this.host = null;
    this.canvas = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.hooks = {};
    this.contextLost = false;
    this.world = null;       // everything built for the current location
    this.width = 0;
    this.height = 0;
    this.viewShift = 0;      // sideways shift of the view in menus, as a fraction of the width
  }

  // ------------------------------------------------------------------ set-up

  WebGLGameRenderer.prototype.init = function (host, hooks) {
    var THREE = root.THREE, self = this;
    if (!THREE) throw new Error('Three.js is not loaded');
    this.host = host;
    this.hooks = hooks || {};

    var canvas = root.document.createElement('canvas');
    canvas.className = 'game-canvas game-canvas-webgl';
    host.appendChild(canvas);
    this.canvas = canvas;

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: canvas, antialias: true, powerPreference: 'high-performance', stencil: false
      });
    } catch (err) {
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      this.canvas = null;
      throw err;
    }
    var r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    this._onLost = function (e) {
      e.preventDefault();
      self.contextLost = true;
      if (self.hooks.onContextLost) self.hooks.onContextLost();
    };
    this._onRestored = function () {
      self.contextLost = false;
      if (self.world) self.world.camReady = false;
      if (self.hooks.onContextRestored) self.hooks.onContextRestored();
    };
    canvas.addEventListener('webglcontextlost', this._onLost, false);
    canvas.addEventListener('webglcontextrestored', this._onRestored, false);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1200);
    this.scene.add(this.camera);
    this.resize(host.clientWidth || root.innerWidth, host.clientHeight || root.innerHeight);
  };

  /** Build everything for a scene: { location, track, theme, skin, quality }. */
  WebGLGameRenderer.prototype.load = function (cfg) {
    var THREE = root.THREE, W = AAR.webgl;
    this._clearWorld();

    var track = cfg.track, theme = cfg.theme;
    var w = this.world = {
      cfg: cfg, track: track, theme: theme,
      kit: new W.Kit(THREE),
      tierLocked: cfg.quality && cfg.quality !== 'auto',
      tier: (cfg.quality && QUALITY[cfg.quality]) ? cfg.quality : 'high',
      root: new THREE.Group(),
      slots: new Map(), pools: {}, animated: [],
      traffic: [], pickups: [],
      camReady: false, camPos: new THREE.Vector3(), camLook: new THREE.Vector3(), fov: 60,
      frameAvg: 1 / 60, slowTime: 0,
      ribbonZ: null, firstSlot: null, lastSlot: null
    };
    this.scene.add(w.root);

    var maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    w.tex = new W.Textures(THREE, w.kit, theme, Math.min(8, maxAniso));
    w.models = new W.Models(THREE, w.kit, w.tex, theme);
    w.scenery = new W.Scenery(THREE, w.kit, w.tex, w.models, theme, track);
    w.view = QUALITY[w.tier].view;

    this._buildSky(w);
    this._buildLights(w);
    this._buildRoad(w);
    this._buildPlayer(w, cfg.skin || AAR.Garage.skins[0]);
    this._buildParticles(w);
    this._applyTier(w);
  };

  WebGLGameRenderer.prototype._buildSky = function (w) {
    var THREE = root.THREE, th = w.theme, kit = w.kit;
    var sky = w.tex.sky();
    this.scene.background = sky || new THREE.Color(th.skyBottom);
    this.scene.fog = new THREE.Fog(th.fog, w.view * 0.3, w.view * 0.97);

    w.skyGroup = new THREE.Group();
    w.root.add(w.skyGroup);

    var skylineTex = w.tex.skyline(th.backdrop);
    if (skylineTex) {
      skylineTex.repeat.set(7, 1);
      var geo = kit.own(new THREE.CylinderGeometry(700, 700, 110, 48, 1, true));
      var mat = kit.own(new THREE.MeshBasicMaterial({
        map: skylineTex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false
      }));
      var ring = new THREE.Mesh(geo, mat);
      ring.position.y = 38;
      ring.renderOrder = -2;
      w.skyGroup.add(ring);
    }

    var glow = w.tex.glow();
    if (glow) {
      var sunMat = kit.own(new THREE.SpriteMaterial({
        map: glow, color: th.time === 'night' ? 0xdfe8ff : th.sunColor, fog: false,
        depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false
      }));
      var sun = new THREE.Sprite(sunMat);
      var size = th.time === 'night' ? 70 : (th.time === 'evening' ? 260 : 200);
      sun.scale.set(size, size, 1);
      sun.position.set(th.sunDir[0], th.sunDir[1], th.sunDir[2]).normalize().multiplyScalar(900);
      sun.renderOrder = -3;
      w.skyGroup.add(sun);
    }

    if (th.stars) {
      var n = 500, pos = new Float32Array(n * 3), rng = U.mulberry32(77);
      for (var i = 0; i < n; i++) {
        var a = rng() * Math.PI * 2, e = 0.08 + rng() * 1.4;
        pos[i * 3] = Math.cos(a) * Math.cos(e) * 950;
        pos[i * 3 + 1] = Math.sin(e) * 950;
        pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 950;
      }
      var sg = kit.own(new THREE.BufferGeometry());
      sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      var sm = kit.own(new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false, depthWrite: false }));
      var stars = new THREE.Points(sg, sm);
      stars.renderOrder = -4;
      stars.frustumCulled = false;
      w.skyGroup.add(stars);
    }
  };

  WebGLGameRenderer.prototype._buildLights = function (w) {
    var THREE = root.THREE, th = w.theme;
    w.hemi = new THREE.HemisphereLight(
      new THREE.Color(U.mixHex(th.skyTop, '#ffffff', th.time === 'night' ? 0.25 : 0.55)),
      new THREE.Color(U.mixHex(th.ground, '#000000', 0.45)),
      th.ambient * 2.2);
    w.root.add(w.hemi);

    w.sun = new THREE.DirectionalLight(new THREE.Color(th.sunColor), th.sun * 3.0);
    w.sun.castShadow = true;
    var cam = w.sun.shadow.camera;
    cam.left = -42; cam.right = 42; cam.top = 42; cam.bottom = -42; cam.near = 10; cam.far = 260;
    w.sun.shadow.bias = -0.0006;
    w.sun.shadow.normalBias = 0.04;
    w.root.add(w.sun);
    w.root.add(w.sun.target);
    w.sunDir = new THREE.Vector3(th.sunDir[0], Math.max(0.45, th.sunDir[1]), th.sunDir[2]).normalize();

    if (th.lightsOn) {
      w.head = new THREE.SpotLight(0xfff1cf, th.time === 'night' ? 900 : 420, 70, 0.55, 0.75, 1.55);
      w.root.add(w.head);
      w.root.add(w.head.target);
    }
  };

  WebGLGameRenderer.prototype._ribbonMaterial = function (w, map, color, opts) {
    var THREE = root.THREE;
    var params = { color: map ? 0xffffff : color, map: map || null };
    if (opts) for (var k in opts) params[k] = opts[k];
    return w.kit.own(new THREE.MeshLambertMaterial(params));
  };

  WebGLGameRenderer.prototype._buildRoad = function (w) {
    var THREE = root.THREE, track = w.track, th = w.theme, loc = track.location;
    var hw = track.halfWidth, fp = track.footpath, kerb = 0.16, far = 170;
    var ground = loc.ground || {}, edge = loc.edge || {};
    var rows = Math.ceil((QUALITY.high.view + BEHIND) / SEG) + 2;
    var strips = [];
    var self = this;

    function strip(name, x0, y0, x1, y1, material, uScale, vLen, receive) {
      strips.push({ name: name, x0: x0, y0: y0, x1: x1, y1: y1, material: material, uScale: uScale, vLen: vLen, receive: receive });
    }

    strip('road', -hw, 0, hw, 0, this._ribbonMaterial(w, w.tex.road(track), th.road), 1, 12, true);
    var foot = this._ribbonMaterial(w, w.tex.footpath(), th.footpath);
    var kerbMat = this._ribbonMaterial(w, w.tex.kerb(), '#c9a81a', { side: THREE.DoubleSide });
    strip('footL', -hw - fp, kerb, -hw, kerb, foot, fp / 2, 2, true);
    strip('footR', hw, kerb, hw + fp, kerb, foot, fp / 2, 2, true);
    strip('kerbL', -hw, kerb, -hw, 0, kerbMat, 1, 2, false);
    strip('kerbR', hw, 0, hw, kerb, kerbMat, 1, 2, false);

    w.waterMaps = [];
    [['left', -1], ['right', 1]].forEach(function (s) {
      var type = ground[s[0]] || 'pavement', sign = s[1];
      var inner = sign * (hw + fp), outer = sign * (hw + fp + far);
      var map = w.tex.ground(type);
      var color = type === 'grass' ? th.grass : type === 'water' ? th.water : th.ground;
      var mat = self._ribbonMaterial(w, map, color);
      var y = type === 'water' ? -2.4 : kerb * 0.6;
      if (type === 'water') {
        if (map) w.waterMaps.push(map);
        var wall = self._ribbonMaterial(w, null, U.shade(th.footpath, -0.25), { side: THREE.DoubleSide });
        if (sign < 0) strip('bank' + s[0], inner, -2.6, inner, kerb, wall, 1, 4, false);
        else strip('bank' + s[0], inner, kerb, inner, -2.6, wall, 1, 4, false);
      }
      if (sign < 0) strip('ground' + s[0], outer, y, inner, y, mat, far / 8, 8, type !== 'water');
      else strip('ground' + s[0], inner, y, outer, y, mat, far / 8, 8, type !== 'water');

      if (edge[s[0]] === 'railing') {
        var rail = self._ribbonMaterial(w, w.tex.railing(), '#d9dde2', {
          side: THREE.DoubleSide, alphaTest: 0.5, transparent: false
        });
        var rx = sign * (hw + fp - 0.18);
        strip('rail' + s[0], rx, kerb, rx, kerb + 1.15, rail, 1, 2.4, false);
      }
    });

    w.ribbons = strips.map(function (s) {
      var geo = w.kit.own(new THREE.BufferGeometry());
      var pos = new Float32Array(rows * 2 * 3), uv = new Float32Array(rows * 2 * 2), nor = new Float32Array(rows * 2 * 3);
      var idx = new Uint16Array((rows - 1) * 6), i;
      for (i = 0; i < rows * 2; i++) nor[i * 3 + 1] = 1;
      for (i = 0; i < rows - 1; i++) {
        var a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.set([a, b, d, a, d, c], i * 6);
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      var mesh = new THREE.Mesh(geo, s.material);
      mesh.frustumCulled = false;
      mesh.receiveShadow = !!s.receive;
      w.root.add(mesh);
      s.geo = geo; s.pos = pos; s.uv = uv; s.rows = rows;
      return s;
    });
  };

  /** Rewrite the road ribbons so they start just behind the player. */
  WebGLGameRenderer.prototype._updateRoad = function (w, pz) {
    var zStart = Math.floor((pz - BEHIND) / SEG) * SEG;
    if (zStart === w.ribbonZ) return;
    w.ribbonZ = zStart;
    var track = w.track, rows = w.ribbons[0].rows, r, i;
    var cx = new Float32Array(rows), hy = new Float32Array(rows);
    for (r = 0; r < rows; r++) {
      var z = zStart + r * SEG;
      cx[r] = track.centerX(z);
      hy[r] = track.height(z);
    }
    for (i = 0; i < w.ribbons.length; i++) {
      var s = w.ribbons[i], pos = s.pos, uv = s.uv;
      var vBase = Math.floor(zStart / s.vLen) * s.vLen;
      for (r = 0; r < rows; r++) {
        var zz = zStart + r * SEG, p = r * 6, q = r * 4;
        pos[p] = cx[r] + s.x0; pos[p + 1] = hy[r] + s.y0; pos[p + 2] = -zz;
        pos[p + 3] = cx[r] + s.x1; pos[p + 4] = hy[r] + s.y1; pos[p + 5] = -zz;
        var v = (zz - vBase) / s.vLen;
        uv[q] = 0; uv[q + 1] = v; uv[q + 2] = s.uScale; uv[q + 3] = v;
      }
      s.geo.attributes.position.needsUpdate = true;
      s.geo.attributes.uv.needsUpdate = true;
    }
  };

  WebGLGameRenderer.prototype._buildPlayer = function (w, skin) {
    var p = w.models.rickshaw(skin, true);
    p.rotation.order = 'YXZ';
    w.player = p;
    w.playerParts = {
      body: p.getObjectByName('body'),
      fork: p.getObjectByName('fork'),
      wheelF: p.getObjectByName('wheelF'),
      wheelL: p.getObjectByName('wheelL'),
      wheelR: p.getObjectByName('wheelR'),
      shield: p.getObjectByName('shield'),
      flame: p.getObjectByName('flame'),
      fx: p.materialsFx
    };
    p.traverse(function (o) { if (o.isMesh && o.material === w.kit.shinyMat) o.castShadow = true; });
    w.root.add(p);
  };

  WebGLGameRenderer.prototype._buildParticles = function (w) {
    var THREE = root.THREE, n = QUALITY.high.particles;
    var geo = w.kit.own(new THREE.BufferGeometry());
    var P = w.particles = {
      n: n, next: 0,
      pos: new Float32Array(n * 3), col: new Float32Array(n * 4),
      vel: new Float32Array(n * 3), life: new Float32Array(n), max: new Float32Array(n),
      base: new Float32Array(n * 4), limit: n
    };
    for (var i = 0; i < n; i++) P.pos[i * 3 + 1] = -1000;
    geo.setAttribute('position', new THREE.BufferAttribute(P.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(P.col, 4));
    var mat = w.kit.own(new THREE.PointsMaterial({
      size: 0.85, map: w.tex.glow(), transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true
    }));
    P.points = new THREE.Points(geo, mat);
    P.points.frustumCulled = false;
    P.geo = geo;
    w.root.add(P.points);
  };

  WebGLGameRenderer.prototype._emit = function (w, x, y, z, vx, vy, vz, life, r, g, b, a) {
    var P = w.particles, i = P.next;
    P.next = (P.next + 1) % P.limit;
    P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z;
    P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz;
    P.life[i] = life; P.max[i] = life;
    P.base[i * 4] = r; P.base[i * 4 + 1] = g; P.base[i * 4 + 2] = b; P.base[i * 4 + 3] = a;
  };

  WebGLGameRenderer.prototype._burst = function (w, x, y, z, count, speed, r, g, b) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
      this._emit(w, x, y, z, Math.cos(a) * s, 1 + Math.random() * speed * 0.6, Math.sin(a) * s,
        0.4 + Math.random() * 0.4, r, g, b, 1);
    }
  };

  WebGLGameRenderer.prototype._updateParticles = function (w, dt) {
    var P = w.particles, i;
    for (i = 0; i < P.n; i++) {
      if (P.life[i] <= 0) continue;
      P.life[i] -= dt;
      var p = i * 3, c = i * 4;
      if (P.life[i] <= 0) { P.pos[p + 1] = -1000; P.col[c + 3] = 0; continue; }
      P.vel[p + 1] -= 3.5 * dt;
      P.pos[p] += P.vel[p] * dt; P.pos[p + 1] += P.vel[p + 1] * dt; P.pos[p + 2] += P.vel[p + 2] * dt;
      var t = P.life[i] / P.max[i];
      P.col[c] = P.base[c]; P.col[c + 1] = P.base[c + 1]; P.col[c + 2] = P.base[c + 2];
      P.col[c + 3] = P.base[c + 3] * t;
    }
    P.geo.attributes.position.needsUpdate = true;
    P.geo.attributes.color.needsUpdate = true;
  };

  // ------------------------------------------------------------------ quality

  WebGLGameRenderer.prototype._applyTier = function (w) {
    var q = QUALITY[w.tier], r = this.renderer;
    r.setPixelRatio(Math.min(root.devicePixelRatio || 1, q.pixelRatio));
    r.setSize(this.width, this.height, false);
    w.view = q.view;
    this.scene.fog.near = q.view * 0.3;
    this.scene.fog.far = q.view * 0.97;
    w.particles.limit = q.particles;
    var shadows = q.shadow > 0;
    w.sun.castShadow = shadows;
    if (shadows && w.sun.shadow.mapSize.x !== q.shadow) {
      w.sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (w.sun.shadow.map) { w.sun.shadow.map.dispose(); w.sun.shadow.map = null; }
    }
    r.shadowMap.needsUpdate = true;
  };

  /** Drop a quality tier when the frame rate stays low (never raises it again). */
  WebGLGameRenderer.prototype._adapt = function (w, dt) {
    if (w.tierLocked || dt <= 0) return;
    w.frameAvg += (dt - w.frameAvg) * 0.05;
    var probe = w.probe;
    if (probe) {
      // A tier was just dropped. If that did not help, the slowdown is not
      // caused by rendering (e.g. the browser caps the frame rate): go back.
      probe.time += dt;
      if (probe.time > 2.5) {
        if (w.frameAvg > probe.before * 0.88) {
          w.tier = probe.tier;
          w.tierLocked = true;
          this._applyTier(w);
        }
        w.probe = null;
        w.slowTime = 0;
      }
      return;
    }
    if (w.frameAvg > 1 / 42) w.slowTime += dt; else w.slowTime = Math.max(0, w.slowTime - dt * 2);
    if (w.slowTime > 2.5) {
      var i = TIERS.indexOf(w.tier);
      if (i < TIERS.length - 1) {
        w.probe = { tier: w.tier, before: w.frameAvg, time: 0 };
        w.tier = TIERS[i + 1];
        this._applyTier(w);
      }
      w.slowTime = 0;
    }
  };

  // ------------------------------------------------------------ pooled objects

  WebGLGameRenderer.prototype._acquire = function (w, key, build) {
    var pool = w.pools[key] || (w.pools[key] = []);
    var obj = pool.pop();
    if (!obj) {
      obj = build();
      obj._poolKey = key;
      w.root.add(obj);
    }
    obj.visible = true;
    return obj;
  };

  WebGLGameRenderer.prototype._release = function (w, obj) {
    obj.visible = false;
    (w.pools[obj._poolKey] || (w.pools[obj._poolKey] = [])).push(obj);
  };

  WebGLGameRenderer.prototype._placeScenery = function (w, item) {
    var track = w.track, scenery = w.scenery;
    var obj = this._acquire(w, 's:' + scenery.key(item), function () {
      var o = scenery.instance(item);
      o._pool = o.getObjectByName('pool') || null;
      if (o.userData.anim === 'walk') { o._legL = o.getObjectByName('legL'); o._legR = o.getObjectByName('legR'); }
      if (o.userData.anim === 'spin') o._spin = o.getObjectByName('spin');
      if (o.userData.anim === 'bob') o._bob = o.getObjectByName('bob');
      return o;
    });
    var yaw = -Math.atan(track.slope(item.z));
    var flip = item.side > 0 && !obj.userData.noFlip;
    obj.position.set(track.centerX(item.z) + item.x, track.height(item.z), -item.z);
    obj.rotation.set(0, yaw + (flip ? Math.PI : 0), 0);
    obj._item = item;
    obj._yaw = yaw;
    if (obj._pool) obj._pool.rotation.x = -Math.PI / 2 + Math.atan(track.grade(item.z)) * (flip ? -1 : 1);
    if (obj.userData.anim) w.animated.push(obj);
    return obj;
  };

  WebGLGameRenderer.prototype._updateScenery = function (w, pz) {
    var slot = w.track.slot;
    var first = Math.floor((pz - BEHIND) / slot), last = Math.floor((pz + w.view) / slot);
    if (first === w.firstSlot && last === w.lastSlot) return;
    var self = this;
    w.slots.forEach(function (objs, i) {
      if (i >= first && i <= last) return;
      for (var k = 0; k < objs.length; k++) {
        var o = objs[k];
        if (o.userData.anim) {
          var at = w.animated.indexOf(o);
          if (at >= 0) w.animated.splice(at, 1);
        }
        self._release(w, o);
      }
      w.slots.delete(i);
    });
    for (var i = first; i <= last; i++) {
      if (w.slots.has(i)) continue;
      var items = w.track.scenery(i), objs = [];
      for (var k = 0; k < items.length; k++) objs.push(this._placeScenery(w, items[k]));
      w.slots.set(i, objs);
    }
    w.firstSlot = first;
    w.lastSlot = last;
  };

  WebGLGameRenderer.prototype._animateScenery = function (w, clock) {
    for (var i = 0; i < w.animated.length; i++) {
      var o = w.animated[i], item = o._item, anim = o.userData.anim;
      if (anim === 'walk') {
        var t = (clock * 0.07 + item.seed) % 1;
        var forward = t < 0.5;
        var off = (forward ? t * 2 : 2 - t * 2) * 9 - 4.5;
        var z = item.z + off;
        o.position.set(w.track.centerX(z) + item.x, w.track.height(z) + 0.16, -z);
        o.rotation.y = o._yaw + (forward ? 0 : Math.PI);
        var swing = Math.sin(clock * 7 + item.seed * 10) * 0.55;
        if (o._legL) o._legL.rotation.x = swing;
        if (o._legR) o._legR.rotation.x = -swing;
      } else if (anim === 'spin' && o._spin) {
        o._spin.rotation.x = clock * 0.22;
      } else if (anim === 'bob' && o._bob) {
        o._bob.position.y = Math.sin(clock * 0.5) * 1.4;
        o._bob.rotation.y = clock * 0.05;
      }
    }
    var sm = w.scenery.signalMats;
    if (sm) {
      var phase = clock % 12;
      sm.green.color.setHex(phase < 6 ? 0x2bff6a : 0x063a12);
      sm.amber.color.setHex(phase >= 6 && phase < 7.5 ? 0xffc21a : 0x402c05);
      sm.red.color.setHex(phase >= 7.5 ? 0xff2a2a : 0x400808);
    }
  };

  WebGLGameRenderer.prototype._updateTraffic = function (w, state, pz) {
    var list = state.traffic, track = w.track, models = w.models, i;
    for (i = 0; i < list.length; i++) {
      var v = list[i], slot = w.traffic[i];
      var z = v.z + v.dir * v.speed * state.lerp;
      var show = v.active && z > pz - BEHIND && z < pz + w.view;
      var key = show ? 'v:' + v.kind + ':' + (v.variant % models.variantsOf(v.kind)) : null;
      if (slot && slot._poolKey !== key) { this._release(w, slot); slot = w.traffic[i] = null; }
      if (!show) continue;
      if (!slot) {
        slot = w.traffic[i] = this._acquire(w, key, (function (kind, variant) {
          return function () {
            var protos = w.vehicleProtos || (w.vehicleProtos = {});
            var pk = kind + ':' + variant;
            if (!protos[pk]) protos[pk] = models.vehicle(kind, variant);
            var o = protos[pk].clone();
            o.rotation.order = 'YXZ';
            return o;
          };
        })(v.kind, v.variant % models.variantsOf(v.kind)));
      }
      var grade = Math.atan(track.grade(z));
      var yaw = -Math.atan(track.slope(z));
      slot.position.set(track.centerX(z) + v.x, track.height(z), -z);
      if (v.dir < 0) slot.rotation.set(-grade, yaw + Math.PI, 0);
      else if (v.kind === 'cow') slot.rotation.set(0, yaw + 1.2 + v.variant, 0);
      else slot.rotation.set(grade, yaw, 0);
    }
  };

  WebGLGameRenderer.prototype._updatePickups = function (w, state, pz) {
    var list = state.pickups, track = w.track, models = w.models, clock = state.clock, i;
    for (i = 0; i < list.length; i++) {
      var it = list[i], obj = w.pickups[i];
      var show = it.active && it.z > pz - 10 && it.z < pz + w.view * 0.8;
      var key = show ? 'p:' + it.type : null;
      if (obj && obj._poolKey !== key) { this._release(w, obj); obj = w.pickups[i] = null; }
      if (!show) continue;
      if (!obj) {
        obj = w.pickups[i] = this._acquire(w, key, (function (type) {
          return function () {
            if (!w.pickupProtos) w.pickupProtos = {};
            if (!w.pickupProtos[type]) w.pickupProtos[type] = models.pickup(type);
            return w.pickupProtos[type].clone();
          };
        })(it.type));
      }
      obj.position.set(track.centerX(it.z) + it.x, track.height(it.z) + 1.0 + Math.sin(clock * 3 + i) * 0.12, -it.z);
      obj.rotation.y = clock * 2.6 + i * 0.7;
    }
  };

  // ------------------------------------------------------------------ drawing

  WebGLGameRenderer.prototype.render = function (state, alpha, dt) {
    var w = this.world;
    if (!w || !this.renderer || this.contextLost) return;
    var THREE = root.THREE, track = w.track, p = state.player;
    var live = state.phase === 'playing' || state.phase === 'menu';
    dt = dt || 0;

    var pz = p.z + p.speed * state.lerp;
    var px = track.centerX(pz) + p.x, py = track.height(pz);
    var slope = track.slope(pz), grade = track.grade(pz);
    var norm = 1 / Math.sqrt(1 + slope * slope);
    var fx = slope * norm, fz = -norm;          // forward direction on the ground
    var speedRatio = U.clamp(Math.abs(p.speed) / 28, 0, 1.5);

    this._updateRoad(w, pz);
    this._updateScenery(w, pz);
    this._animateScenery(w, state.clock);
    this._updateTraffic(w, state, pz);
    this._updatePickups(w, state, pz);

    // Player rickshaw.
    var pl = w.player, parts = w.playerParts, fxm = parts.fx;
    var bob = Math.sin(state.clock * 26) * 0.012 * Math.min(1, speedRatio * 2) +
      (p.offroad ? Math.sin(state.clock * 47) * 0.03 * Math.min(1, speedRatio * 3) : 0);
    pl.position.set(px, py, -pz);
    pl.rotation.set(Math.atan(grade), -Math.atan(slope) - p.steer * 0.13 * Math.min(1, Math.abs(p.speed) / 8), 0);
    if (parts.body) {
      parts.body.rotation.set(-p.pitch, 0, -p.tilt);
      parts.body.position.y = bob;
    }
    if (parts.fork) parts.fork.rotation.y = -p.steer * 0.5;
    if (parts.wheelF) parts.wheelF.rotation.x = -p.wheelSpin;
    if (parts.wheelL) parts.wheelL.rotation.x = -p.wheelSpin;
    if (parts.wheelR) parts.wheelR.rotation.x = -p.wheelSpin;
    var blink = Math.floor(state.clock * 5) % 2 === 0;
    if (fxm) {
      fxm.brakeMat.color.setHex((p.braking || p.handbrake) ? 0xff2020 : (w.theme.lightsOn ? 0x8a1414 : 0x5a0e0e));
      fxm.indL.color.setHex(p.steer < -0.4 && blink ? 0xffb020 : 0x6b4208);
      fxm.indR.color.setHex(p.steer > 0.4 && blink ? 0xffb020 : 0x6b4208);
    }
    var fxs = state.effects;
    if (parts.shield) {
      parts.shield.visible = fxs.shield > 0 && (fxs.shield > 1.5 || blink);
      var pulse = 1 + Math.sin(state.clock * 8) * 0.04;
      parts.shield.scale.set(2.6 * pulse, 2.7 * pulse, 3.9 * pulse);
    }
    if (parts.flame) {
      parts.flame.visible = fxs.boost > 0;
      parts.flame.scale.y = 1.2 + Math.random() * 0.8;
    }
    pl.visible = !(p.invuln > 0 && Math.floor(state.clock * 14) % 2 === 1);

    // Particles from the simulation's events and the player's motion.
    if (live) {
      var ev = state.events, i;
      for (i = 0; i < ev.length; i++) {
        var e = ev[i];
        if (e.x == null) continue;
        var ex = track.centerX(e.z) + e.x, ey = track.height(e.z) + 1, ez = -e.z;
        if (e.type === 'crash') this._burst(w, ex, ey, ez, 22, 7, 1, 0.8, 0.3);
        else if (e.type === 'smash') this._burst(w, ex, ey, ez, 26, 9, 0.4, 1, 0.6);
        else if (e.type === 'bump') this._burst(w, ex, ey, ez, 10, 5, 1, 0.5, 0.1);
        else if (e.type === 'pickup') {
          if (e.kind === 'coin') this._burst(w, ex, ey, ez, 6, 3, 1, 0.85, 0.2);
          else this._burst(w, ex, ey, ez, 14, 5, 0.6, 0.9, 1);
        }
      }
      var rearX = px - fx * 1.2, rearZ = -pz - fz * 1.2;
      if ((p.offroad && Math.abs(p.speed) > 3) || (p.handbrake && Math.abs(p.speed) > 5)) {
        for (i = 0; i < 2; i++) {
          this._emit(w, rearX + (Math.random() - 0.5) * 1.2, py + 0.2, rearZ, (Math.random() - 0.5) * 2, 1 + Math.random(), -fz * 2,
            0.7, 0.62, 0.56, 0.48, 0.5);
        }
      } else if (p.throttle > 0 && p.speed < 9 && p.speed > 0.5 && Math.random() < 0.3) {
        this._emit(w, rearX + 0.4, py + 0.35, rearZ, 0, 0.8, -fz * 1.5, 0.6, 0.35, 0.35, 0.38, 0.4);
      }
      if (fxs.boost > 0) {
        this._emit(w, rearX + (Math.random() - 0.5) * 0.4, py + 0.5, rearZ, (Math.random() - 0.5) * 2, Math.random() * 2, -fz * 6,
          0.35, 1, 0.6, 0.15, 1);
      }
      this._updateParticles(w, dt);
      for (i = 0; i < w.waterMaps.length; i++) w.waterMaps[i].offset.y = (state.clock * 0.03) % 1;
    }

    // Camera.
    var cam = this.camera, tx, ty, tz, lx, ly, lz, fov;
    if (state.phase === 'menu') {
      var ang = state.clock * 0.2 + 0.7, rad = 7.4;
      tx = px + Math.sin(ang) * rad; ty = py + 2.3 + Math.sin(state.clock * 0.27) * 0.5; tz = -pz + Math.cos(ang) * rad;
      lx = px; ly = py + 1.0; lz = -pz;
      fov = 50;
      w.camPos.set(tx, ty, tz);
      w.camLook.set(lx, ly, lz);
      w.camReady = false;
    } else {
      var back = 7.6, up = 3.3 + speedRatio * 0.35;
      tx = px - p.x * 0.12 - fx * back; ty = py + up; tz = -pz - fz * back;
      lx = px + fx * 10; ly = py + 1.15 + grade * 10; lz = -pz + fz * 10;
      fov = 60 + 11 * Math.min(1, speedRatio) + (fxs.boost > 0 ? 9 : 0);
      if (!w.camReady) {
        w.camPos.set(tx, ty, tz);
        w.camLook.set(lx, ly, lz);
        w.camReady = true;
      } else {
        var kp = 1 - Math.exp(-9 * dt), kl = 1 - Math.exp(-11 * dt);
        w.camPos.x += (tx - w.camPos.x) * kp; w.camPos.y += (ty - w.camPos.y) * kp; w.camPos.z += (tz - w.camPos.z) * kl;
        w.camLook.x += (lx - w.camLook.x) * kl; w.camLook.y += (ly - w.camLook.y) * kl; w.camLook.z += (lz - w.camLook.z) * kl;
      }
    }
    w.fov += (fov - w.fov) * (1 - Math.exp(-5 * (dt || 0.016)));
    cam.position.copy(w.camPos);
    if (state.shake > 0 && live) {
      cam.position.x += (Math.random() - 0.5) * state.shake * 0.5;
      cam.position.y += (Math.random() - 0.5) * state.shake * 0.35;
    }
    // In menus the view can be shifted sideways so the rickshaw sits inside a
    // panel (the location selector's live preview) instead of behind the UI.
    var shiftTarget = state.phase === 'menu' && state.focusX ? 0.5 - state.focusX : 0;
    var shift = this.viewShift + (shiftTarget - this.viewShift) * (1 - Math.exp(-4 * (dt || 0.016)));
    if (Math.abs(shift - shiftTarget) < 0.002) shift = shiftTarget;
    if (shift !== this.viewShift) {
      this.viewShift = shift;
      if (shift) cam.setViewOffset(this.width, this.height, shift * this.width, 0, this.width, this.height);
      else cam.clearViewOffset();
    }
    if (Math.abs(cam.fov - w.fov) > 0.05) { cam.fov = w.fov; cam.updateProjectionMatrix(); }
    cam.lookAt(w.camLook);
    if (state.phase !== 'menu') cam.rotateZ(-p.tilt * 0.25);

    // Lights follow the player so shadows stay sharp around the action.
    w.sun.position.set(px + w.sunDir.x * 90, py + w.sunDir.y * 90, -pz + w.sunDir.z * 90);
    w.sun.target.position.set(px + fx * 14, py, -pz + fz * 14);
    if (w.head) {
      w.head.position.set(px + fx * 0.8, py + 1.1, -pz + fz * 0.8);
      w.head.target.position.set(px + fx * 24, py + 0.2, -pz + fz * 24);
    }
    w.skyGroup.position.set(cam.position.x, 0, cam.position.z);

    this.renderer.render(this.scene, cam);
    if (live) this._adapt(w, dt);
  };

  WebGLGameRenderer.prototype.resize = function (width, height) {
    width = Math.max(1, Math.floor(width));
    height = Math.max(1, Math.floor(height));
    this.width = width;
    this.height = height;
    if (!this.renderer) return;
    this.renderer.setSize(width, height, false);
    this.viewShift = 0;
    this.camera.clearViewOffset();
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  };

  /** Diagnostics for the debug indicator and for tests. */
  WebGLGameRenderer.prototype.info = function () {
    var r = this.renderer, w = this.world;
    if (!r) return {};
    return {
      calls: r.info.render.calls, triangles: r.info.render.triangles,
      geometries: r.info.memory.geometries, textures: r.info.memory.textures,
      tier: w ? w.tier : null
    };
  };

  /** Testing aid: lose the WebGL context, optionally restoring it after a delay. */
  WebGLGameRenderer.prototype.debugLoseContext = function (restoreAfterMs) {
    if (!this.renderer) return false;
    var ext = this.renderer.getContext().getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    if (restoreAfterMs != null) root.setTimeout(function () { try { ext.restoreContext(); } catch (e) { /* ignore */ } }, restoreAfterMs);
    return true;
  };

  // ----------------------------------------------------------------- teardown

  WebGLGameRenderer.prototype._clearWorld = function () {
    var w = this.world;
    if (!w) return;
    this.scene.remove(w.root);
    if (w.sun && w.sun.shadow && w.sun.shadow.map) w.sun.shadow.map.dispose();
    w.kit.dispose();
    this.scene.background = null;
    this.scene.fog = null;
    this.world = null;
    if (this.renderer) this.renderer.renderLists.dispose();
  };

  WebGLGameRenderer.prototype.dispose = function () {
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this._onLost, false);
      this.canvas.removeEventListener('webglcontextrestored', this._onRestored, false);
    }
    this._clearWorld();
    if (this.renderer) {
      try { this.renderer.dispose(); } catch (e) { /* ignore */ }
      try { this.renderer.forceContextLoss(); } catch (e2) { /* ignore */ }
    }
    if (this.canvas && this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
    this.renderer = null;
    this.canvas = null;
    this.scene = null;
    this.camera = null;
    this.hooks = {};
  };

  AAR.webgl.WebGLGameRenderer = WebGLGameRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
