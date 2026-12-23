/*
 * Ahmedabad Auto Rush - shared namespace and small helpers.
 * Every file is a classic script that attaches to the single global `AAR`,
 * so the game runs from file:// without a build step. The same files load
 * under Node (tests) where the namespace lives on globalThis.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  /** Frame-rate independent smoothing toward a target. */
  function damp(a, b, lambda, dt) { return a + (b - a) * (1 - Math.exp(-lambda * dt)); }
  function smoothstep(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function approach(v, target, maxDelta) {
    if (v < target) return Math.min(target, v + maxDelta);
    return Math.max(target, v - maxDelta);
  }

  /** Small seeded PRNG so runs and tests are reproducible. */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Stateless integer hash to [0, 1): used for deterministic scenery. */
  function hash(a, b, c) {
    var h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 0x5bd1e995);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  /** Pick from [{weight, ...}] or from a {key: weight} map using r in [0, 1). */
  function weightedPick(table, r) {
    var i, total = 0, keys = null;
    if (!Array.isArray(table)) {
      keys = Object.keys(table);
      for (i = 0; i < keys.length; i++) total += table[keys[i]] || 0;
      if (total <= 0) return null;
      r *= total;
      for (i = 0; i < keys.length; i++) {
        r -= table[keys[i]] || 0;
        if (r < 0) return keys[i];
      }
      return keys[keys.length - 1];
    }
    for (i = 0; i < table.length; i++) total += table[i].weight || 0;
    if (total <= 0) return null;
    r *= total;
    for (i = 0; i < table.length; i++) {
      r -= table[i].weight || 0;
      if (r < 0) return table[i];
    }
    return table[table.length - 1];
  }

  function hexToRgb(hex) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    var n = (clamp(Math.round(r), 0, 255) << 16) | (clamp(Math.round(g), 0, 255) << 8) | clamp(Math.round(b), 0, 255);
    return '#' + ('000000' + n.toString(16)).slice(-6);
  }
  function mixHex(a, b, t) {
    var x = hexToRgb(a), y = hexToRgb(b);
    return rgbToHex(lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t));
  }
  /** amt > 0 lightens toward white, amt < 0 darkens toward black. */
  function shade(hex, amt) {
    return amt >= 0 ? mixHex(hex, '#ffffff', amt) : mixHex(hex, '#000000', -amt);
  }
  function rgba(hex, alpha) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha + ')';
  }

  function formatTime(seconds) {
    var s = Math.max(0, Math.floor(seconds));
    var m = Math.floor(s / 60);
    s -= m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function formatDistance(meters) {
    if (meters >= 1000) return (meters / 1000).toFixed(2) + ' km';
    return Math.floor(meters) + ' m';
  }

  /** Font stack for Gujarati shop signs; relies on fonts the OS already ships. */
  AAR.GUJARATI_FONT = '"Noto Sans Gujarati", "Nirmala UI", "Shruti", "Gujarati Sangam MN", "Lohit Gujarati", sans-serif';

  AAR.util = {
    clamp: clamp, lerp: lerp, damp: damp, smoothstep: smoothstep, approach: approach,
    mulberry32: mulberry32, hash: hash, weightedPick: weightedPick,
    hexToRgb: hexToRgb, rgbToHex: rgbToHex, mixHex: mixHex, shade: shade, rgba: rgba,
    formatTime: formatTime, formatDistance: formatDistance
  };
})(typeof window !== 'undefined' ? window : globalThis);
