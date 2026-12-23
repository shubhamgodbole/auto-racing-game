/*
 * Storage: settings, coins, garage unlocks and the local leaderboard, kept
 * in localStorage. Falls back to memory when storage is blocked (private
 * mode, some file:// setups) so the game still works.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  var KEY = 'ahmedabad-auto-rush:v1';
  var MAX_SCORES = 10;

  function defaults() {
    return {
      settings: {
        driver: 'Rickshaw Raja',
        difficulty: 'medium',
        master: 0.8,
        music: 0.5,
        sfx: 0.9,
        muted: false,
        quality: 'auto',      // auto | high | medium | low
        renderer: 'auto',     // auto | webgl | canvas2d | css
        time: 'auto',         // auto | day | evening | night
        touch: 'auto'         // auto | on | off
      },
      lastLocation: 'cg-road',
      coins: 0,
      garage: { skin: 'classic', horn: 'pom', engine: 0, skins: ['classic'], horns: ['pom'] },
      leaderboard: [],
      best: {},
      stats: { runs: 0, distance: 0 }
    };
  }

  function merge(base, saved) {
    if (!saved || typeof saved !== 'object') return base;
    for (var k in base) {
      if (!Object.prototype.hasOwnProperty.call(saved, k)) continue;
      var b = base[k], s = saved[k];
      if (b && typeof b === 'object' && !Array.isArray(b)) {
        base[k] = (k === 'best') ? (s && typeof s === 'object' ? s : {}) : merge(b, s);
      } else if (Array.isArray(b)) {
        if (Array.isArray(s)) base[k] = s;
      } else if (typeof s === typeof b) {
        base[k] = s;
      }
    }
    return base;
  }

  function Storage(backend) {
    this.backend = backend === undefined ? Storage.detectBackend() : backend;
    this.data = defaults();
    this.persistent = !!this.backend;
  }

  Storage.detectBackend = function () {
    try {
      var ls = root.localStorage;
      if (!ls) return null;
      ls.setItem(KEY + ':probe', '1');
      ls.removeItem(KEY + ':probe');
      return ls;
    } catch (e) {
      return null;
    }
  };

  Storage.prototype.load = function () {
    this.data = defaults();
    if (!this.backend) return this.data;
    try {
      var raw = this.backend.getItem(KEY);
      if (raw) merge(this.data, JSON.parse(raw));
    } catch (e) { /* corrupt data: keep defaults */ }
    var g = this.data.garage;
    if (g.skins.indexOf('classic') < 0) g.skins.push('classic');
    if (g.horns.indexOf('pom') < 0) g.horns.push('pom');
    return this.data;
  };

  Storage.prototype.save = function () {
    if (!this.backend) return false;
    try {
      this.backend.setItem(KEY, JSON.stringify(this.data));
      return true;
    } catch (e) {
      return false;
    }
  };

  /** Record a finished run. Returns { rank (1-based or 0), best (bool) }. */
  Storage.prototype.addRun = function (summary) {
    var d = this.data;
    d.coins += summary.coins || 0;
    d.stats.runs++;
    d.stats.distance += summary.distance || 0;
    var entry = {
      name: d.settings.driver || 'Driver',
      score: summary.score,
      distance: summary.distance,
      maxSpeed: summary.maxSpeed,
      coins: summary.coins,
      time: Math.round(summary.time),
      location: summary.locationName,
      locationId: summary.locationId,
      difficulty: summary.difficulty,
      date: Date.now()
    };
    var best = !(d.best[summary.locationId] >= summary.score) && summary.score > 0;
    if (best) d.best[summary.locationId] = summary.score;
    var rank = 0;
    if (summary.score > 0) {
      d.leaderboard.push(entry);
      d.leaderboard.sort(function (a, b) { return b.score - a.score; });
      if (d.leaderboard.length > MAX_SCORES) d.leaderboard.length = MAX_SCORES;
      rank = d.leaderboard.indexOf(entry) + 1;
    }
    this.save();
    return { rank: rank, best: best };
  };

  /** Buy (or just equip) a garage item. Returns true on success. */
  Storage.prototype.buy = function (kind, id) {
    var g = this.data.garage, G = AAR.Garage;
    if (kind === 'engine') {
      var next = g.engine + 1;
      if (next >= G.engine.length || this.data.coins < G.engine[next].cost) return false;
      this.data.coins -= G.engine[next].cost;
      g.engine = next;
      this.save();
      return true;
    }
    var list = kind === 'skin' ? G.skins : G.horns;
    var owned = kind === 'skin' ? g.skins : g.horns;
    var item = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) item = list[i];
    if (!item) return false;
    if (owned.indexOf(id) < 0) {
      if (this.data.coins < item.cost) return false;
      this.data.coins -= item.cost;
      owned.push(id);
    }
    g[kind] = id;
    this.save();
    return true;
  };

  Storage.prototype.reset = function () {
    this.data = defaults();
    this.save();
  };

  AAR.Storage = Storage;
})(typeof window !== 'undefined' ? window : globalThis);
