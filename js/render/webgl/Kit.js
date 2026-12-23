/*
 * Kit: small helpers for building procedural Three.js models out of shared
 * unit geometries, then "baking" each model into one or two meshes with
 * vertex colours. Baking keeps draw calls low (a whole vehicle or building
 * is typically two draw calls) and every geometry and material created here
 * is tracked so dispose() frees all GPU resources.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  AAR.webgl = AAR.webgl || {};

  function Kit(THREE) {
    this.THREE = THREE;
    this.geos = {
      box: new THREE.BoxGeometry(1, 1, 1),
      cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
      cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
      cone: new THREE.ConeGeometry(0.5, 1, 12),
      cone4: new THREE.ConeGeometry(0.5, 1, 4),
      sphere: new THREE.SphereGeometry(0.5, 12, 8),
      dome: new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      plane: new THREE.PlaneGeometry(1, 1),
      torus: new THREE.TorusGeometry(0.5, 0.035, 6, 24),
      ring: new THREE.TorusGeometry(0.5, 0.012, 5, 32),
      disc: new THREE.CircleGeometry(0.5, 20)
    };
    this.litMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.shinyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 });
    this._owned = [this.litMat, this.glowMat, this.shinyMat];
    for (var k in this.geos) this._owned.push(this.geos[k]);
    this._color = new THREE.Color();
    this._v = new THREE.Vector3();
    this._nm = new THREE.Matrix3();
  }

  /** Track a geometry, material or texture so dispose() releases it. */
  Kit.prototype.own = function (resource) {
    if (resource) this._owned.push(resource);
    return resource;
  };

  Kit.prototype.group = function (parent, x, y, z, name) {
    var g = new this.THREE.Group();
    g.position.set(x || 0, y || 0, z || 0);
    if (name) g.name = name;
    if (parent) parent.add(g);
    return g;
  };

  /**
   * Add a part. `paint` is '#rrggbb' (lit), 'glow:#rrggbb' (unlit, looks
   * self-illuminated) or a THREE.Material (kept as its own mesh).
   */
  Kit.prototype.part = function (parent, geo, paint, sx, sy, sz, x, y, z) {
    var mesh = new this.THREE.Mesh(typeof geo === 'string' ? this.geos[geo] : geo, this.litMat);
    if (typeof paint === 'string') {
      if (paint.indexOf('glow:') === 0) {
        mesh.userData.glow = true;
        mesh.userData.color = paint.slice(5);
      } else {
        mesh.userData.color = paint;
      }
    } else {
      mesh.material = paint;
      mesh.userData.keep = true;
    }
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x || 0, y || 0, z || 0);
    if (parent) parent.add(mesh);
    return mesh;
  };

  Kit.prototype.box = function (parent, paint, w, h, d, x, y, z) {
    return this.part(parent, 'box', paint, w, h, d, x, y, z);
  };
  /** Cylinder of radius r and length h along `axis` ('x', 'y' or 'z'). */
  Kit.prototype.cyl = function (parent, paint, r, h, x, y, z, axis, geo) {
    var m = this.part(parent, geo || 'cyl', paint, r * 2, h, r * 2, x, y, z);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    else if (axis === 'z') m.rotation.x = Math.PI / 2;
    return m;
  };
  Kit.prototype.sphere = function (parent, paint, r, x, y, z) {
    return this.part(parent, 'sphere', paint, r * 2, r * 2, r * 2, x, y, z);
  };
  Kit.prototype.cone = function (parent, paint, r, h, x, y, z, geo) {
    return this.part(parent, geo || 'cone', paint, r * 2, h, r * 2, x, y, z);
  };
  /** Upright plane facing +z; rotate with ry. */
  Kit.prototype.plane = function (parent, material, w, h, x, y, z, ry) {
    var m = this.part(parent, 'plane', material, w, h, 1, x, y, z);
    if (ry) m.rotation.y = ry;
    return m;
  };

  function Acc() { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.count = 0; }

  Kit.prototype._accumulate = function (acc, geo, matrix, hex) {
    var p = geo.attributes.position, n = geo.attributes.normal, index = geo.index;
    var v = this._v, c = this._color.set(hex), nm = this._nm.getNormalMatrix(matrix);
    var base = acc.count, i;
    for (i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      acc.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      acc.nor.push(v.x, v.y, v.z);
      acc.col.push(c.r, c.g, c.b);
    }
    if (index) {
      for (i = 0; i < index.count; i++) acc.idx.push(base + index.getX(i));
    } else {
      for (i = 0; i < p.count; i++) acc.idx.push(base + i);
    }
    acc.count += p.count;
  };

  Kit.prototype._mesh = function (acc, material) {
    var THREE = this.THREE;
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(acc.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(acc.nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(acc.col), 3));
    g.setIndex(new THREE.BufferAttribute(acc.count > 65535 ? new Uint32Array(acc.idx) : new Uint16Array(acc.idx), 1));
    g.computeBoundingSphere();
    this.own(g);
    return new THREE.Mesh(g, material);
  };

  /**
   * Merge a model built with part() into as few meshes as possible.
   * Groups flagged `userData.dynamic` (wheels, legs, spinning parts) are
   * baked separately and keep their name so they can be animated; meshes
   * with a real material are kept as they are.
   * options: { material, castShadow, receiveShadow }
   */
  Kit.prototype.bake = function (src, options) {
    options = options || {};
    var THREE = this.THREE, self = this;
    var out = new THREE.Group();
    out.name = src.name;
    out.position.copy(src.position);
    out.quaternion.copy(src.quaternion);
    out.scale.copy(src.scale);

    var lit = new Acc(), glow = new Acc();
    var identity = new THREE.Matrix4();

    function place(obj, matrix) {
      matrix.decompose(obj.position, obj.quaternion, obj.scale);
      out.add(obj);
    }

    function walk(node, parentMatrix) {
      var children = node.children.slice();
      for (var i = 0; i < children.length; i++) {
        var child = children[i];
        child.updateMatrix();
        var m = new THREE.Matrix4().multiplyMatrices(parentMatrix, child.matrix);
        if (child.userData.dynamic) {
          var baked = self.bake(child, options);
          place(baked, m);
          continue;
        }
        if (child.userData.keep || child.isSprite) {
          node.remove(child);
          place(child, m);
          continue;
        }
        if (child.isMesh) {
          self._accumulate(child.userData.glow ? glow : lit, child.geometry, m, child.userData.color);
        }
        if (child.children.length) walk(child, m);
      }
    }
    walk(src, identity);

    if (lit.count) {
      var litMesh = this._mesh(lit, options.material || this.litMat);
      litMesh.castShadow = options.castShadow !== false;
      litMesh.receiveShadow = !!options.receiveShadow;
      out.add(litMesh);
    }
    if (glow.count) out.add(this._mesh(glow, this.glowMat));
    return out;
  };

  Kit.prototype.dispose = function () {
    for (var i = 0; i < this._owned.length; i++) {
      var r = this._owned[i];
      if (r && typeof r.dispose === 'function') r.dispose();
    }
    this._owned.length = 0;
  };

  AAR.webgl.Kit = Kit;
})(typeof window !== 'undefined' ? window : globalThis);
