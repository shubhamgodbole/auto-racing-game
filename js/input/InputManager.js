/*
 * InputManager: keyboard (arrows + WASD) and optional touch buttons, merged
 * into one plain input object that the simulation consumes. Listeners are
 * registered once in attach() and removed in detach().
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};

  var DRIVE_KEYS = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'handbrake'
  };
  var ACTION_KEYS = {
    KeyP: 'pause', KeyR: 'restart', KeyM: 'mute', KeyF: 'fullscreen',
    Escape: 'back', Enter: 'confirm', NumpadEnter: 'confirm'
  };
  // Fallback for browsers that do not report event.code.
  var KEY_TO_CODE = {
    ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
    Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight',
    w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD', W: 'KeyW', A: 'KeyA', S: 'KeyS', D: 'KeyD',
    ' ': 'Space', Spacebar: 'Space',
    p: 'KeyP', P: 'KeyP', r: 'KeyR', R: 'KeyR', m: 'KeyM', M: 'KeyM', f: 'KeyF', F: 'KeyF',
    h: 'KeyH', H: 'KeyH', Escape: 'Escape', Esc: 'Escape', Enter: 'Enter'
  };

  function codeOf(e) { return e.code || KEY_TO_CODE[e.key] || ''; }

  function isTyping(e) {
    var t = e.target;
    if (!t || !t.tagName) return false;
    var tag = t.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || t.isContentEditable;
  }

  /**
   * @param opts { onAction(name), isDriving() } - isDriving decides whether
   *             driving keys should be swallowed (to stop the page scrolling).
   */
  function InputManager(opts) {
    opts = opts || {};
    this.onAction = opts.onAction || function () {};
    this.isDriving = opts.isDriving || function () { return false; };
    this.held = { up: false, down: false, left: false, right: false, handbrake: false };
    this.touch = { up: false, down: false, left: false, right: false, handbrake: false };
    this.hornQueued = false;
    this.state = { throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false };
    this._attached = false;
    this._removers = [];
  }

  InputManager.prototype._listen = function (target, type, fn, options) {
    target.addEventListener(type, fn, options);
    this._removers.push(function () { target.removeEventListener(type, fn, options); });
  };

  InputManager.prototype.attach = function (win) {
    if (this._attached) return;
    this._attached = true;
    win = win || root;
    var self = this;

    this._listen(win, 'keydown', function (e) {
      if (isTyping(e)) return;
      var code = codeOf(e);
      var drive = DRIVE_KEYS[code];
      if (drive) {
        self.held[drive] = true;
        if (self.isDriving()) e.preventDefault();
        return;
      }
      if (e.repeat) return;
      if (code === 'KeyH') { self.hornQueued = true; return; }
      var action = ACTION_KEYS[code];
      if (action) {
        if (action !== 'confirm') e.preventDefault();
        self.onAction(action, e);
      }
    });
    this._listen(win, 'keyup', function (e) {
      var drive = DRIVE_KEYS[codeOf(e)];
      if (drive) self.held[drive] = false;
    });
    this._listen(win, 'blur', function () { self.releaseAll(); });
  };

  /** Wire on-screen buttons: any element with a data-control attribute. */
  InputManager.prototype.bindTouch = function (container) {
    if (!container) return;
    var self = this;
    var buttons = container.querySelectorAll('[data-control]');
    Array.prototype.forEach.call(buttons, function (btn) {
      var name = btn.getAttribute('data-control');
      function down(e) {
        e.preventDefault();
        if (name === 'horn') self.hornQueued = true; else self.touch[name] = true;
        btn.classList.add('pressed');
      }
      function up(e) {
        if (e) e.preventDefault();
        if (name !== 'horn') self.touch[name] = false;
        btn.classList.remove('pressed');
      }
      self._listen(btn, 'pointerdown', down);
      self._listen(btn, 'pointerup', up);
      self._listen(btn, 'pointercancel', up);
      self._listen(btn, 'pointerleave', up);
      self._listen(btn, 'contextmenu', function (e) { e.preventDefault(); });
    });
  };

  InputManager.prototype.releaseAll = function () {
    var k;
    for (k in this.held) this.held[k] = false;
    for (k in this.touch) this.touch[k] = false;
  };

  /** Read the current input. Call once per frame. */
  InputManager.prototype.poll = function () {
    var h = this.held, t = this.touch, s = this.state;
    s.throttle = (h.up || t.up) ? 1 : 0;
    s.brake = (h.down || t.down) ? 1 : 0;
    s.steer = ((h.right || t.right) ? 1 : 0) - ((h.left || t.left) ? 1 : 0);
    s.handbrake = h.handbrake || t.handbrake;
    s.horn = this.hornQueued;
    this.hornQueued = false;
    return s;
  };

  InputManager.prototype.detach = function () {
    for (var i = 0; i < this._removers.length; i++) this._removers[i]();
    this._removers.length = 0;
    this._attached = false;
    this.releaseAll();
  };

  AAR.InputManager = InputManager;
})(typeof window !== 'undefined' ? window : globalThis);
