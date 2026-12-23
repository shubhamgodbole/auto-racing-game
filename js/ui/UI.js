/*
 * UI: menus, location selector, garage, leaderboard, settings, HUD, pause
 * and game-over screens. Plain DOM on top of whichever renderer is active,
 * so the interface is identical in WebGL, Canvas 2D and HTML/CSS modes.
 *
 * The UI never changes game state itself: it reports what the player asked
 * for through the callbacks in `opts.on` and main.js decides what happens.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  var U = AAR.util;

  var SCREENS = ['boot', 'home', 'locations', 'garage', 'leaderboard', 'settings', 'pause', 'gameover'];
  var EFFECTS = {
    boost: { label: 'Turbo', icon: '⚡', max: 4.5 },
    shield: { label: 'Shield', icon: '🛡', max: 7 },
    multiplier: { label: 'Score x2', icon: '✖2', max: 10 }
  };
  var REASONS = {
    wrecked: { title: 'Rickshaw Wrecked!', text: 'Too many dents. The mechanic in Mirzapur sends his regards.' },
    fuel: { title: 'Out of Fuel!', text: 'The CNG ran dry. Next time grab the green cans.' }
  };

  function $(id) { return root.document.getElementById(id); }
  function el(tag, cls, text) {
    var e = root.document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function pips(n, max) {
    var s = '';
    for (var i = 0; i < max; i++) s += i < n ? '●' : '○';
    return s;
  }
  function num(n) { return Math.round(n).toLocaleString('en-IN'); }

  function UI(opts) {
    this.storage = opts.storage;
    this.on = opts.on || {};
    this.screen = 'boot';
    this.location = null;
    this.hud = {};
    this.cache = {};
    this.toastTimer = 0;
    this.effectEls = {};
  }

  UI.prototype.init = function () {
    var self = this, doc = root.document;
    this.body = doc.body;
    this.app = $('app');

    ['locality', 'locality-gu', 'progress', 'stage', 'next', 'score', 'mult', 'time', 'distance', 'coins',
      'fuel', 'damage', 'speed', 'speedo', 'effects'].forEach(function (k) { self.hud[k] = $('hud-' + k); });

    // One delegated click handler for every button.
    this._onClick = function (e) {
      var t = e.target;
      while (t && t !== self.app && !(t.getAttribute && t.getAttribute('data-action'))) t = t.parentNode;
      if (!t || t === self.app || !t.getAttribute) return;
      var action = t.getAttribute('data-action');
      if (t.disabled) return;
      e.preventDefault();
      if (t.blur) t.blur();
      if (self.on.action) self.on.action(action, t);
    };
    this.app.addEventListener('click', this._onClick);

    this._segment('loc-time', 'data-time', function (v) { if (self.on.time) self.on.time(v); });
    this._segment('loc-diff', 'data-diff', function (v) { if (self.on.setting) self.on.setting('difficulty', v); });
    ['difficulty', 'muted', 'quality', 'renderer', 'touch'].forEach(function (key) {
      self._segment('set-' + key, 'data-value', function (v) {
        if (key === 'muted') v = v === 'true';
        if (self.on.setting) self.on.setting(key, v);
      });
    });
    ['master', 'music', 'sfx'].forEach(function (key) {
      $('set-' + key).addEventListener('input', function (e) {
        if (self.on.setting) self.on.setting(key, parseFloat(e.target.value));
      });
    });
    $('set-driver').addEventListener('change', function (e) {
      var name = String(e.target.value || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Driver';
      e.target.value = name;
      if (self.on.setting) self.on.setting('driver', name);
    });

    this._buildMap();
    this._buildCards();
    this.refresh();
  };

  UI.prototype._segment = function (id, attr, handler) {
    var box = $(id);
    if (!box) return;
    box.addEventListener('click', function (e) {
      var t = e.target;
      if (!t.getAttribute || t.getAttribute(attr) == null) return;
      handler(t.getAttribute(attr));
    });
  };

  UI.prototype._setSegment = function (id, attr, value) {
    var box = $(id);
    if (!box) return;
    var buttons = box.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('on', buttons[i].getAttribute(attr) === String(value));
    }
  };

  // ------------------------------------------------------------------ screens

  /** name: one of SCREENS, or 'race' (HUD only). */
  UI.prototype.show = function (name) {
    this.screen = name;
    this.body.setAttribute('data-screen', name);
    for (var i = 0; i < SCREENS.length; i++) {
      var s = $('screen-' + SCREENS[i]);
      if (s) s.classList.toggle('active', SCREENS[i] === name);
    }
    if (name === 'garage') this.renderGarage();
    if (name === 'leaderboard') this.renderLeaderboard();
    if (name === 'settings' || name === 'locations' || name === 'home') this.refresh();
    if (name === 'locations') this._revealCard();
  };

  /** Scroll the card strip so the selected location is visible. */
  UI.prototype._revealCard = function () {
    var card = root.document.querySelector('.loc-card.on');
    if (card && card.scrollIntoView) { try { card.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* ignore */ } }
  };

  /** Re-read everything that depends on saved data. */
  UI.prototype.refresh = function () {
    var d = this.storage.data, s = d.settings;
    var best = 0;
    for (var k in d.best) if (d.best[k] > best) best = d.best[k];
    $('home-coins').querySelector('b').textContent = num(d.coins);
    $('home-best').querySelector('b').textContent = num(best);
    $('garage-coins').querySelector('b').textContent = num(d.coins);

    $('set-driver').value = s.driver;
    $('set-master').value = s.master;
    $('set-music').value = s.music;
    $('set-sfx').value = s.sfx;
    this._setSegment('set-difficulty', 'data-value', s.difficulty);
    this._setSegment('set-muted', 'data-value', s.muted);
    this._setSegment('set-quality', 'data-value', s.quality);
    this._setSegment('set-renderer', 'data-value', s.renderer);
    this._setSegment('set-touch', 'data-value', s.touch);
    this._setSegment('loc-diff', 'data-diff', s.difficulty);
    this._setSegment('loc-time', 'data-time', s.time);
    $('pause-mute').textContent = 'Sound: ' + (s.muted ? 'Muted' : 'On');
    if (this.location) this.setLocation(this.location);
  };

  // ---------------------------------------------------------------- locations

  UI.prototype._buildMap = function () {
    var self = this, locs = AAR.locations.all();
    var svg = '<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" class="map-svg">' +
      '<defs><linearGradient id="mapRiver" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#4fc3f7"/><stop offset="1" stop-color="#1976d2"/></linearGradient></defs>' +
      // Sabarmati river, flowing north to south through the middle of the city.
      '<path d="M69 -2 C 66 14, 76 26, 73 40 S 69 60, 72 72 S 78 90, 74 102" fill="none" stroke="url(#mapRiver)" stroke-width="4.2" stroke-linecap="round" opacity="0.85"/>' +
      // SG Highway, the ring road, Ashram Road and CG Road.
      '<path d="M22 2 C 30 24, 36 44, 33 66 S 20 92, 14 100" class="map-road map-road-major"/>' +
      '<path d="M4 62 C 24 58, 44 60, 58 58 S 78 62, 96 58" class="map-road"/>' +
      '<path d="M66 6 C 64 30, 66 50, 67 70 S 68 88, 66 98" class="map-road"/>' +
      '<path d="M60 40 L 62 74" class="map-road"/>' +
      '<path d="M34 44 C 46 46, 56 50, 63 56" class="map-road"/>' +
      '<path d="M72 60 C 80 62, 86 70, 90 86" class="map-road"/>' +
      // Kankaria lake and the old walled city.
      '<circle cx="89" cy="87" r="4.2" fill="#2f8fd6" opacity="0.8"/>' +
      '<path d="M75 56 C 84 54, 88 60, 86 68 S 78 72, 75 66 Z" fill="rgba(255,183,3,0.12)" stroke="rgba(255,183,3,0.5)" stroke-width="0.4" stroke-dasharray="1.2 1"/>' +
      '<text x="80" y="53" class="map-label">OLD CITY</text>' +
      '<text x="63" y="18" class="map-label" transform="rotate(78 63 18)">SABARMATI</text>' +
      '<text x="18" y="30" class="map-label" transform="rotate(72 18 30)">SG HIGHWAY</text>' +
      '</svg>';
    var map = $('loc-map');
    map.innerHTML = svg;
    this.pins = {};
    locs.forEach(function (loc, i) {
      var pin = el('button', 'map-pin');
      pin.type = 'button';
      pin.style.left = (loc.map.x * 100) + '%';
      pin.style.top = (loc.map.y * 100) + '%';
      pin.setAttribute('aria-label', loc.name);
      pin.appendChild(el('span', 'map-pin-dot', String(i + 1)));
      pin.appendChild(el('span', 'map-pin-name', loc.name));
      pin.addEventListener('click', function () { if (self.on.location) self.on.location(loc.id); });
      map.appendChild(pin);
      self.pins[loc.id] = pin;
    });
  };

  UI.prototype._buildCards = function () {
    var self = this, box = $('loc-cards');
    this.cards = {};
    AAR.locations.all().forEach(function (loc, i) {
      var card = el('button', 'loc-card');
      card.type = 'button';
      var p = loc.palette || {};
      card.style.setProperty('--card-a', p.accent || '#ffb703');
      card.style.setProperty('--card-b', (p.buildings && p.buildings[0]) || '#888');
      card.appendChild(el('span', 'loc-card-num', String(i + 1)));
      card.appendChild(el('span', 'loc-card-gu', loc.gujarati));
      card.appendChild(el('span', 'loc-card-name', loc.name));
      card.appendChild(el('span', 'loc-card-tag', loc.tagline));
      var meta = el('span', 'loc-card-meta');
      meta.appendChild(el('span', null, 'Difficulty ' + pips(loc.difficulty, 3)));
      meta.appendChild(el('span', null, 'Traffic ' + pips(loc.trafficLevel, 5)));
      card.appendChild(meta);
      card.addEventListener('click', function () { if (self.on.location) self.on.location(loc.id); });
      box.appendChild(card);
      self.cards[loc.id] = card;
    });
  };

  /** Show a location as selected everywhere in the UI. */
  UI.prototype.setLocation = function (loc) {
    this.location = loc;
    var id, road = loc.road;
    for (id in this.cards) this.cards[id].classList.toggle('on', id === loc.id);
    for (id in this.pins) this.pins[id].classList.toggle('on', id === loc.id);
    $('home-location').textContent = loc.name;
    $('loc-gu').textContent = loc.gujarati;
    $('loc-name').textContent = loc.name;
    $('loc-tagline').textContent = loc.tagline;
    $('loc-desc').textContent = loc.description;
    $('loc-difficulty').textContent = pips(loc.difficulty, 3);
    $('loc-traffic').textContent = pips(loc.trafficLevel, 5);
    $('loc-road').textContent = road.lanes + ' lanes' + (road.oncoming ? ', two-way' : ', one-way');
    $('loc-best').textContent = num(this.storage.data.best[loc.id] || 0);
    $('hud-locality').textContent = loc.name;
    $('hud-locality-gu').textContent = loc.gujarati;
    var accent = (loc.palette && loc.palette.accent) || '#ffb703';
    this.app.style.setProperty('--accent', accent);
    if (this.screen === 'locations') this._revealCard();
  };

  // ------------------------------------------------------------------- garage

  UI.prototype.renderGarage = function () {
    var self = this, d = this.storage.data, g = d.garage, G = AAR.Garage;
    $('garage-coins').querySelector('b').textContent = num(d.coins);

    function item(kind, def, owned, selected, swatch) {
      var b = el('button', 'garage-item' + (selected ? ' on' : '') + (owned ? ' owned' : ''));
      b.type = 'button';
      if (swatch) {
        var sw = el('span', 'garage-swatch');
        sw.style.background = 'linear-gradient(180deg,' + def.canopy + ' 0 42%,' + def.body + ' 42% 100%)';
        sw.style.borderColor = def.stripe;
        b.appendChild(sw);
      } else {
        b.appendChild(el('span', 'garage-icon', '📣'));
      }
      b.appendChild(el('span', 'garage-name', def.name));
      var state = selected ? 'Equipped' : owned ? 'Owned' : '🪙 ' + num(def.cost);
      var tag = el('span', 'garage-cost', state);
      if (!owned && d.coins < def.cost) { tag.classList.add('short'); b.classList.add('locked'); }
      b.appendChild(tag);
      b.addEventListener('click', function () { if (self.on.buy) self.on.buy(kind, def.id); });
      return b;
    }

    var skins = $('garage-skins'); skins.textContent = '';
    G.skins.forEach(function (s) { skins.appendChild(item('skin', s, g.skins.indexOf(s.id) >= 0, g.skin === s.id, true)); });
    var horns = $('garage-horns'); horns.textContent = '';
    G.horns.forEach(function (h) { horns.appendChild(item('horn', h, g.horns.indexOf(h.id) >= 0, g.horn === h.id, false)); });

    var eng = $('garage-engine'); eng.textContent = '';
    var row = el('div', 'engine-row');
    var info = el('div', 'engine-info');
    info.appendChild(el('b', null, G.engine[g.engine].name));
    var bar = el('div', 'engine-pips');
    for (var i = 1; i < G.engine.length; i++) bar.appendChild(el('span', i <= g.engine ? 'on' : ''));
    info.appendChild(bar);
    info.appendChild(el('small', null, 'Each level adds top speed and acceleration.'));
    row.appendChild(info);
    var next = G.engine[g.engine + 1];
    var btn = el('button', 'btn' + (next && d.coins >= next.cost ? ' btn-primary' : ''), next ? 'Upgrade: ' + next.name + '  🪙 ' + num(next.cost) : 'Fully upgraded');
    btn.type = 'button';
    if (!next) btn.disabled = true;
    btn.addEventListener('click', function () { if (self.on.buy) self.on.buy('engine', null); });
    row.appendChild(btn);
    eng.appendChild(row);
  };

  // -------------------------------------------------------------- leaderboard

  UI.prototype.renderLeaderboard = function () {
    var rows = this.storage.data.leaderboard, body = $('board-body');
    body.textContent = '';
    $('board-empty').style.display = rows.length ? 'none' : 'block';
    rows.forEach(function (r, i) {
      var tr = el('tr');
      if (i < 3) tr.className = 'top top-' + (i + 1);
      [String(i + 1), r.name, num(r.score), U.formatDistance(r.distance), r.location,
        String(r.difficulty || '').replace(/^./, function (c) { return c.toUpperCase(); })]
        .forEach(function (v) { tr.appendChild(el('td', null, v)); });
      body.appendChild(tr);
    });
  };

  // ---------------------------------------------------------------------- HUD

  UI.prototype._set = function (key, node, value) {
    if (this.cache[key] === value) return false;
    this.cache[key] = value;
    node.textContent = value;
    return true;
  };

  UI.prototype._style = function (key, node, prop, value) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    node.style[prop] = value;
  };

  UI.prototype._class = function (key, node, cls, on) {
    if (this.cache[key] === on) return;
    this.cache[key] = on;
    node.classList.toggle(cls, on);
  };

  /** Called every frame while racing; only touches the DOM when a value changes. */
  UI.prototype.updateHud = function (state) {
    var h = this.hud, p = state.player, fx = state.effects;
    var kmh = Math.round(Math.abs(p.speed) * 3.6);
    this._set('speed', h.speed, String(kmh));
    var ratio = U.clamp(Math.abs(p.speed) / 42, 0, 1);
    var deg = Math.round(ratio * 270);
    if (this.cache.speedDeg !== deg) {
      this.cache.speedDeg = deg;
      h.speedo.style.setProperty('--speed-deg', deg + 'deg');
    }
    this._set('score', h.score, num(state.score));
    this._set('time', h.time, U.formatTime(state.time));
    this._set('distance', h.distance, U.formatDistance(state.distance));
    this._set('coins', h.coins, String(state.coins));
    this._set('stage', h.stage, 'Stage ' + state.level);
    var into = state.distance - (state.nextCheckpoint - state.checkpointEvery);
    var left = Math.max(0, state.nextCheckpoint - state.distance);
    this._set('next', h.next, 'Checkpoint ' + Math.ceil(left / 10) * 10 + ' m');
    this._style('progress', h.progress, 'width', Math.round(U.clamp(into / state.checkpointEvery, 0, 1) * 100) + '%');
    this._style('fuel', h.fuel, 'width', Math.round(p.fuel) + '%');
    this._class('fuelLow', h.fuel.parentNode, 'low', p.fuel < 20);
    this._style('damage', h.damage, 'width', Math.round(p.damage) + '%');
    this._class('damageHigh', h.damage.parentNode, 'low', p.damage > 70);
    this._class('mult', h.mult, 'on', state.multiplier > 1);

    for (var k in EFFECTS) {
      var t = fx[k], node = this.effectEls[k];
      if (t > 0) {
        if (!node) {
          node = this.effectEls[k] = el('div', 'effect effect-' + k);
          node.appendChild(el('span', 'effect-icon', EFFECTS[k].icon));
          node.appendChild(el('span', 'effect-name', EFFECTS[k].label));
          var bar = el('span', 'effect-bar');
          node._fill = el('i');
          bar.appendChild(node._fill);
          node.appendChild(bar);
          h.effects.appendChild(node);
        }
        var w = Math.round(U.clamp(t / EFFECTS[k].max, 0, 1) * 100);
        if (node._w !== w) { node._w = w; node._fill.style.width = w + '%'; }
      } else if (node) {
        h.effects.removeChild(node);
        this.effectEls[k] = null;
      }
    }
  };

  UI.prototype.resetHud = function () {
    this.cache = {};
    this.hud.effects.textContent = '';
    this.effectEls = {};
    $('toasts').textContent = '';
    this.countdown('');
  };

  /** Big centre text: 3, 2, 1, GO. Empty string hides it. */
  UI.prototype.countdown = function (text) {
    var c = $('countdown');
    c.textContent = text;
    c.className = '';
    if (text) {
      void c.offsetWidth;   // restart the CSS animation
      c.className = 'show' + (text === 'GO!' ? ' go' : '');
    }
  };

  /** Short floating message. kind: good | bad | info | big */
  UI.prototype.toast = function (text, kind) {
    var box = $('toasts');
    while (box.childNodes.length >= 4) box.removeChild(box.firstChild);
    var t = el('div', 'toast toast-' + (kind || 'info'), text);
    box.appendChild(t);
    root.setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 1700);
  };

  /** Red flash on a crash, white flash on a power-up. */
  UI.prototype.flash = function (kind) {
    var f = $('fx-flash');
    f.className = '';
    void f.offsetWidth;
    f.className = 'flash-' + kind;
  };

  /** Speed streaks at the screen edges (a cheap stand-in for motion blur). */
  UI.prototype.speedFx = function (amount) {
    var v = Math.round(amount * 20) / 20;
    if (this.cache.speedFx === v) return;
    this.cache.speedFx = v;
    $('fx-speed').style.opacity = String(v);
  };

  // ------------------------------------------------------------ pause / over

  UI.prototype.pause = function (reason) {
    var text = '';
    if (reason === 'hidden') text = 'Paused because the game lost focus.';
    else if (reason === 'graphics') text = 'Paused while the graphics were being restored.';
    $('pause-sub').textContent = text;
    $('pause-mute').textContent = 'Sound: ' + (this.storage.data.settings.muted ? 'Muted' : 'On');
    this.show('pause');
  };

  UI.prototype.gameOver = function (summary, result) {
    var r = REASONS[summary.reason] || { title: 'Game Over', text: '' };
    $('over-title').textContent = r.title;
    $('over-reason').textContent = r.text;
    $('over-score').textContent = num(summary.score);
    $('over-distance').textContent = U.formatDistance(summary.distance);
    $('over-speed').textContent = Math.round(summary.maxSpeed) + ' km/h';
    $('over-coins').textContent = '🪙 ' + summary.coins;
    $('over-time').textContent = U.formatTime(summary.time);
    $('over-near').textContent = String(summary.nearMisses);
    $('over-stage').textContent = String(summary.level);
    var badge = '';
    if (result && result.best) badge = '★ New best for ' + summary.locationName + '!';
    else if (result && result.rank) badge = 'Leaderboard rank #' + result.rank;
    $('over-badge').textContent = badge;
    $('over-badge').style.display = badge ? 'block' : 'none';
    this.show('gameover');
  };

  // ------------------------------------------------------ renderer indicators

  UI.prototype.setRenderer = function (kind, label) {
    var badge = $('renderer-badge');
    badge.textContent = label;
    badge.setAttribute('data-kind', kind || 'none');
    badge.title = 'Active rendering mode: ' + label + ' (click for settings)';
    $('set-renderer-active').textContent = 'Active: ' + label;
    this.body.setAttribute('data-renderer', kind || 'none');
    $('lite-banner').classList.toggle('show', kind === 'css');
  };

  /** Persistent message about the graphics (empty string hides it). */
  UI.prototype.notice = function (text, timeout) {
    var n = $('notice'), self = this;
    root.clearTimeout(this.noticeTimer);
    n.textContent = text || '';
    n.classList.toggle('show', !!text);
    if (text && timeout) this.noticeTimer = root.setTimeout(function () { self.notice(''); }, timeout);
  };

  UI.prototype.touch = function (on) {
    this.body.classList.toggle('touch', !!on);
  };

  UI.prototype.bootText = function (text) { $('boot-text').textContent = text; };

  UI.prototype.fatal = function (text) {
    if (text) $('fatal-text').textContent = text;
    $('fatal').classList.add('show');
  };

  AAR.UI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
