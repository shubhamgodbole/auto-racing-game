/*
 * RendererManager: picks the best available renderer and falls back when
 * one fails, so the game never ends up on a blank screen.
 *
 * Priority: 'webgl' (Three.js) -> 'canvas2d' (pseudo-3D) -> 'css' (HTML/CSS).
 *
 * Renderer contract (all three implement it):
 *   kind                      'webgl' | 'canvas2d' | 'css'
 *   init(host, hooks)         create the view inside host; throw or reject on failure.
 *                             hooks = { onContextLost(), onContextRestored() }
 *   load(scene)               build everything for a scene
 *                             scene = { location, track, theme, skin, quality }
 *   render(state, alpha, dt)  draw the shared game state
 *   resize(width, height)
 *   dispose()                 free resources and remove listeners
 *
 * The manager owns no loop: the single GameLoop calls render().
 * It has no DOM dependencies of its own, so it is unit-tested under Node
 * with fake renderers.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};

  var ORDER = ['webgl', 'canvas2d', 'css'];
  var LABELS = {
    webgl: '3D · WebGL',
    canvas2d: '2.5D · Canvas',
    css: 'Lite · HTML/CSS'
  };

  function noop() {}

  /**
   * @param opts {
   *   host, factories: { webgl(), canvas2d(), css() },
   *   detect()          -> { webgl, canvas2d, css } booleans (defaults to browser detection)
   *   order             renderer priority (defaults to webgl, canvas2d, css)
   *   restoreTimeout    ms to wait for a lost WebGL context before falling back
   *   onChange(kind, reason), onContextLost(), onContextRestored(),
   *   onFatal(errors), onLog(message)
   *   setTimeout, clearTimeout (injectable for tests)
   * }
   */
  function RendererManager(opts) {
    opts = opts || {};
    this.host = opts.host || null;
    this.factories = opts.factories || {};
    this.order = opts.order || ORDER.slice();
    this.detect = opts.detect || RendererManager.detect;
    this.restoreTimeout = opts.restoreTimeout != null ? opts.restoreTimeout : 3000;
    this.onChange = opts.onChange || noop;
    this.onContextLost = opts.onContextLost || noop;
    this.onContextRestored = opts.onContextRestored || noop;
    this.onFatal = opts.onFatal || noop;
    this.onLog = opts.onLog || noop;
    this._setTimeout = opts.setTimeout || function (fn, ms) { return root.setTimeout(fn, ms); };
    this._clearTimeout = opts.clearTimeout || function (id) { return root.clearTimeout(id); };

    this.active = null;      // the renderer currently drawing
    this.kind = null;
    this.scene = null;
    this.caps = null;
    this.switching = false;  // true while a renderer is being started
    this.suspended = false;  // true while waiting for a lost context
    this.errors = {};        // kind -> last error
    this.size = { w: 0, h: 0 };
    this._pending = null;
    this._restoreTimer = null;
    this._token = 0;
  }

  RendererManager.ORDER = ORDER;
  RendererManager.LABELS = LABELS;

  /** Browser capability detection. Never throws. */
  RendererManager.detect = function () {
    var caps = { webgl: false, canvas2d: false, css: true };
    var doc = root.document;
    if (!doc) return caps;
    try {
      var c2 = doc.createElement('canvas');
      caps.canvas2d = !!(c2.getContext && c2.getContext('2d'));
    } catch (e) { caps.canvas2d = false; }
    try {
      if (root.THREE && root.WebGLRenderingContext) {
        var c3 = doc.createElement('canvas');
        var gl = c3.getContext('webgl2') || c3.getContext('webgl') || c3.getContext('experimental-webgl');
        caps.webgl = !!gl;
        if (gl) {
          var lose = gl.getExtension('WEBGL_lose_context');
          if (lose) lose.loseContext();
        }
      }
    } catch (e2) { caps.webgl = false; }
    return caps;
  };

  RendererManager.prototype.label = function () { return LABELS[this.kind] || 'No renderer'; };

  RendererManager.prototype._log = function (msg, err) {
    this.onLog(msg, err);
  };

  /**
   * Start rendering `scene`. Tries `preferred` first when given, otherwise
   * the best supported renderer. Resolves with the kind that is running,
   * or null if nothing could be started.
   */
  RendererManager.prototype.start = function (scene, preferred) {
    this.scene = scene;
    this.caps = this.detect() || {};
    var index = this.order.indexOf(preferred);
    return this._activateFrom(index < 0 ? 0 : index, 'startup');
  };

  /**
   * Kinds to try, starting at `index`. With `wrap`, the earlier (better)
   * renderers are tried last, so a forced choice that fails still shows something.
   */
  RendererManager.prototype._candidates = function (index, wrap) {
    var kinds = this.order.slice(index);
    if (wrap) kinds = kinds.concat(this.order.slice(0, index));
    var caps = this.caps || {}, factories = this.factories;
    return kinds.filter(function (k) { return caps[k] && typeof factories[k] === 'function'; });
  };

  RendererManager.prototype._activateFrom = function (index, reason, wrap) {
    var self = this;
    var kinds = this._candidates(index, wrap !== false);
    var token = ++this._token;
    this.switching = true;

    function tryNext(i) {
      if (token !== self._token) return Promise.resolve(self.kind);
      if (i >= kinds.length) {
        self.switching = false;
        self._pending = null;
        self.active = null;
        self.kind = null;
        self._log('No renderer could be started');
        self.onFatal(self.errors);
        return Promise.resolve(null);
      }
      var kind = kinds[i];
      var renderer = null;
      return Promise.resolve()
        .then(function () {
          renderer = self.factories[kind]();
          return renderer.init(self.host, self._hooksFor(renderer));
        })
        .then(function () {
          if (self.size.w > 0 && self.size.h > 0) renderer.resize(self.size.w, self.size.h);
          return renderer.load(self.scene);
        })
        .then(function () {
          if (token !== self._token) {
            try { renderer.dispose(); } catch (e) { /* ignore */ }
            return self.kind;
          }
          self.active = renderer;
          self.kind = kind;
          self.switching = false;
          self.suspended = false;
          self._pending = null;
          delete self.errors[kind];
          self._log('Renderer active: ' + kind + ' (' + reason + ')');
          self.onChange(kind, reason);
          return kind;
        }, function (err) {
          self.errors[kind] = err;
          self._log('Renderer "' + kind + '" failed to start', err);
          if (renderer) { try { renderer.dispose(); } catch (e) { /* ignore */ } }
          return tryNext(i + 1);
        });
    }

    this._pending = tryNext(0);
    return this._pending;
  };

  /** Hooks handed to a renderer; ignored once that renderer is no longer active. */
  RendererManager.prototype._hooksFor = function (renderer) {
    var self = this;
    return {
      onContextLost: function () { if (self.active === renderer) self.contextLost(); },
      onContextRestored: function () { if (self.active === renderer) self.contextRestored(); }
    };
  };

  RendererManager.prototype._teardown = function () {
    if (this._restoreTimer != null) {
      this._clearTimeout(this._restoreTimer);
      this._restoreTimer = null;
    }
    var old = this.active;
    this.active = null;
    this.kind = null;
    this.suspended = false;
    if (old) {
      try { old.dispose(); } catch (e) { this._log('Error while disposing renderer', e); }
    }
  };

  /** Load a new scene (location, skin...) into the active renderer. */
  RendererManager.prototype.load = function (scene) {
    var self = this;
    this.scene = scene;
    if (this.switching) return this._pending || Promise.resolve(this.kind);
    if (!this.active) return Promise.resolve(null);
    var renderer = this.active;
    return Promise.resolve()
      .then(function () { return renderer.load(scene); })
      .then(function () { return self.kind; }, function (err) {
        if (self.active !== renderer) return self.kind;
        return self.fallback('load-failed', err);
      });
  };

  /** Draw a frame. A renderer that throws is replaced by the next one. */
  RendererManager.prototype.render = function (state, alpha, dt) {
    if (!this.active || this.switching || this.suspended) return false;
    try {
      this.active.render(state, alpha, dt);
      return true;
    } catch (err) {
      this.fallback('render-error', err);
      return false;
    }
  };

  RendererManager.prototype.resize = function (w, h) {
    this.size.w = w;
    this.size.h = h;
    if (this.active && !this.switching) {
      try { this.active.resize(w, h); } catch (err) { this.fallback('resize-error', err); }
    }
  };

  /** Drop the active renderer and move to the next one in the priority list. */
  RendererManager.prototype.fallback = function (reason, err) {
    if (this.switching) return this._pending || Promise.resolve(this.kind);
    var failed = this.kind;
    this._log('Falling back from "' + failed + '": ' + reason, err);
    if (failed) this.errors[failed] = err || new Error(reason);
    this._teardown();
    // Only move down the list: never loop back to a renderer above the one that failed.
    return this._activateFrom(this.order.indexOf(failed) + 1, reason, false);
  };

  /** Manual switch (settings menu / testing). Falls through if it fails. */
  RendererManager.prototype.switchTo = function (kind) {
    if (this.switching) return this._pending || Promise.resolve(this.kind);
    if (kind === this.kind) return Promise.resolve(kind);
    var index = this.order.indexOf(kind);
    if (index < 0) return Promise.resolve(this.kind);
    this.caps = this.detect() || {};
    this._teardown();
    return this._activateFrom(index, 'manual');
  };

  /** Called by the WebGL renderer when its context is lost. */
  RendererManager.prototype.contextLost = function () {
    var self = this;
    if (this.kind !== 'webgl' || this.switching || this.suspended) return;
    this.suspended = true;
    this._log('WebGL context lost; waiting for it to be restored');
    this.onContextLost();
    this._restoreTimer = this._setTimeout(function () {
      self._restoreTimer = null;
      if (self.suspended) self.fallback('context-lost');
    }, this.restoreTimeout);
  };

  /** Called by the WebGL renderer when its context comes back. */
  RendererManager.prototype.contextRestored = function () {
    if (!this.suspended) return;
    if (this._restoreTimer != null) {
      this._clearTimeout(this._restoreTimer);
      this._restoreTimer = null;
    }
    this.suspended = false;
    this._log('WebGL context restored');
    this.onContextRestored();
  };

  RendererManager.prototype.dispose = function () {
    this._token++;
    this.switching = false;
    this._pending = null;
    this._teardown();
  };

  AAR.RendererManager = RendererManager;
})(typeof window !== 'undefined' ? window : globalThis);
