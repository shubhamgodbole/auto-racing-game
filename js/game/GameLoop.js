/*
 * GameLoop: the one and only requestAnimationFrame loop. Renderers never
 * own a loop, so switching renderers cannot leave a second loop running.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};

  /**
   * @param onFrame function (dtSeconds, nowMs)
   * @param opts    { raf, caf, maxDt, onError } - raf/caf are injectable for tests
   */
  function GameLoop(onFrame, opts) {
    opts = opts || {};
    var self = this;
    this.onFrame = onFrame;
    this.onError = opts.onError || null;
    this.maxDt = opts.maxDt || 0.1;
    this.raf = opts.raf || function (cb) { return root.requestAnimationFrame(cb); };
    this.caf = opts.caf || function (id) { return root.cancelAnimationFrame(id); };
    this.running = false;
    this.handle = null;
    this.last = -1;
    this.frames = 0;
    this._tick = function (now) { self._frame(now); };
  }

  /** Start the loop. Returns false (and does nothing) if it is already running. */
  GameLoop.prototype.start = function () {
    if (this.running) return false;
    this.running = true;
    this.last = -1;
    this.handle = this.raf(this._tick);
    return true;
  };

  GameLoop.prototype.stop = function () {
    if (!this.running) return false;
    this.running = false;
    if (this.handle != null) this.caf(this.handle);
    this.handle = null;
    return true;
  };

  /** Forget the previous timestamp so a long gap does not become one huge step. */
  GameLoop.prototype.resetClock = function () { this.last = -1; };

  GameLoop.prototype._frame = function (now) {
    this.handle = null;
    if (!this.running) return;
    var dt = this.last < 0 ? 0 : (now - this.last) / 1000;
    this.last = now;
    if (dt < 0) dt = 0;
    if (dt > this.maxDt) dt = this.maxDt;
    this.frames++;
    try {
      this.onFrame(dt, now);
    } catch (err) {
      if (this.onError) this.onError(err); else throw err;
    } finally {
      if (this.running && this.handle == null) this.handle = this.raf(this._tick);
    }
  };

  /**
   * Stop the loop while the tab is hidden and restart it when visible again.
   * Returns a function that removes the listener.
   */
  GameLoop.prototype.bindVisibility = function (doc, onHidden, onVisible) {
    var self = this;
    function handler() {
      if (doc.hidden) {
        self.stop();
        if (onHidden) onHidden();
      } else {
        if (onVisible) onVisible();
        self.start();
      }
    }
    doc.addEventListener('visibilitychange', handler);
    return function () { doc.removeEventListener('visibilitychange', handler); };
  };

  AAR.GameLoop = GameLoop;
})(typeof window !== 'undefined' ? window : globalThis);
