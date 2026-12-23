/*
 * main.js: wires everything together.
 *
 *   one GameSimulation (gameplay)  ->  one shared GameState
 *   one GameLoop (requestAnimationFrame)
 *   one RendererManager            ->  WebGL | Canvas 2D | HTML/CSS renderer
 *
 * Debug URL parameters:
 *   ?renderer=webgl|canvas2d|css   force a rendering mode
 *   ?nowebgl=1  ?nocanvas=1        pretend a capability is missing
 *   ?autostart=<locationId>        jump straight into a race
 *   ?time=day|evening|night        override the time of day
 *   ?nopause=1                     do not pause when the window loses focus
 */
(function (root) {
  'use strict';

  var AAR = root.AAR;
  var doc = root.document;

  function params() {
    var out = {};
    try {
      String(root.location.search || '').replace(/^\?/, '').split('&').forEach(function (pair) {
        if (!pair) return;
        var kv = pair.split('=');
        out[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
      });
    } catch (e) { /* ignore malformed query strings */ }
    return out;
  }

  function boot() {
    var query = params();
    var host = doc.getElementById('stage');
    var storage = new AAR.Storage();
    storage.load();
    var settings = storage.data.settings;

    var sim = new AAR.GameSimulation({ seed: (Date.now() & 0x7fffffff) || 1 });
    var state = sim.state;
    var audio = new AAR.AudioManager();
    var location = AAR.locations.get(query.autostart || storage.data.lastLocation);
    var sceneKey = '';
    var overTimer = 0;            // delay before the game-over screen appears
    var lastLandmark = -1;
    var returnTo = 'home';        // where "Back" leads from settings
    var fatal = false;
    var focusX = 0, focusFor = null;   // where the menu camera centres the rickshaw (0 = renderer default)
    var loop, rm, ui, input;

    // ------------------------------------------------------------- helpers

    function timeOverride() {
      var t = query.time || settings.time;
      return AAR.locations.TIME[t] ? t : null;
    }

    function makeScene() {
      return {
        location: location,
        track: sim.track,
        theme: AAR.locations.theme(location, timeOverride()),
        skin: AAR.Garage.skin(storage.data.garage.skin),
        quality: settings.quality
      };
    }

    function keyOfScene() {
      return [location.id, timeOverride() || 'auto', storage.data.garage.skin, settings.quality].join('|');
    }

    /** Make the active renderer show the current location, paint job and settings. */
    function syncScene(force) {
      var key = keyOfScene();
      if (!force && key === sceneKey) return;
      sceneKey = key;
      rm.load(makeScene());
    }

    function applyAudio() {
      audio.setVolumes({ master: settings.master, music: settings.music, sfx: settings.sfx, muted: settings.muted });
      audio.hornType = storage.data.garage.horn;
    }

    function applyTouch() {
      var on = settings.touch === 'on' ||
        (settings.touch === 'auto' && (('ontouchstart' in root) || (root.navigator && root.navigator.maxTouchPoints > 0)));
      ui.touch(on);
    }

    function unlockAudio() {
      if (audio.unlock()) applyAudio();
    }

    function resize() {
      var w = host.clientWidth || root.innerWidth || 1, h = host.clientHeight || root.innerHeight || 1;
      rm.resize(w, h);
      focusFor = null;
    }

    /** On the location selector the live preview is framed inside its panel. */
    function menuFocus() {
      if (ui.screen === focusFor) return focusX;
      focusFor = ui.screen;
      focusX = 0;
      var w = host.clientWidth || root.innerWidth || 1;
      var box = ui.screen === 'locations' ? doc.querySelector('.loc-preview')
        : ui.screen === 'garage' ? doc.querySelector('.garage-panel') : null;
      var r = box && box.getBoundingClientRect ? box.getBoundingClientRect() : null;
      var centre = 0;
      if (r && ui.screen === 'locations' && r.width > 60) centre = r.left + r.width / 2;
      // In the garage the rickshaw is shown in the space beside the panel.
      if (r && ui.screen === 'garage' && w - r.right > 120) centre = (r.right + w) / 2;
      if (centre) focusX = Math.min(0.86, Math.max(0.14, centre / w));
      return focusX;
    }

    function toggleFullscreen() {
      var el = doc.documentElement;
      try {
        if (doc.fullscreenElement || doc.webkitFullscreenElement) {
          (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
        } else {
          var req = el.requestFullscreen || el.webkitRequestFullscreen;
          if (req) {
            var p = req.call(el);
            if (p && p.catch) p.catch(function () { /* the browser refused: nothing to do */ });
          }
        }
      } catch (e) { /* fullscreen is optional */ }
    }

    // ---------------------------------------------------------------- flow

    function selectLocation(id) {
      var next = AAR.locations.get(id);
      if (!next) return;
      location = next;
      storage.data.lastLocation = next.id;
      storage.save();
      sim.startDemo(location);
      ui.setLocation(location);
      syncScene();
    }

    function showMenu(name) {
      overTimer = 0;
      if (state.phase !== 'menu') sim.startDemo(location);
      syncScene();
      audio.setMode('menu');
      ui.speedFx(0);
      ui.show(name || 'home');
    }

    function startRace() {
      unlockAudio();
      overTimer = 0;
      lastLandmark = -1;
      sim.start(location, {
        difficulty: settings.difficulty,
        upgrades: { engine: storage.data.garage.engine },
        countdown: query.autostart && query.nocountdown ? 0 : 3
      });
      syncScene();
      input.releaseAll();
      ui.resetHud();
      ui.setLocation(location);
      ui.show('race');
      audio.setMode('race');
      loop.resetClock();
    }

    function pause(reason) {
      if (!sim.pause(reason || 'user')) return;
      audio.setMode('paused');
      input.releaseAll();
      if (reason !== 'graphics') ui.pause(reason);
    }

    function resume() {
      if (state.phase !== 'paused') return;
      if (rm.suspended || rm.switching) return;      // wait for the graphics to come back
      unlockAudio();
      sim.resume();
      audio.setMode('race');
      ui.show('race');
      loop.resetClock();
    }

    function finishRun() {
      var summary = sim.summary();
      var result = storage.addRun(summary);
      audio.setMode('menu');
      ui.speedFx(0);
      ui.gameOver(summary, result);
    }

    function onAction(name, el) {
      if (fatal) return;
      var racing = state.phase === 'playing' || state.phase === 'paused' || state.phase === 'gameOver';
      if (el) { unlockAudio(); audio.ui(name === 'back' || name === 'menu' ? 'back' : 'click'); }
      switch (name) {
        case 'start': startRace(); break;
        case 'locations': returnTo = 'home'; showMenu('locations'); break;
        case 'garage': showMenu('garage'); break;
        case 'leaderboard': showMenu('leaderboard'); break;
        case 'settings':
          if (state.phase === 'playing') pause('user');
          returnTo = state.phase === 'paused' ? 'pause' : (ui.screen === 'settings' ? returnTo : ui.screen);
          ui.show('settings');
          break;
        case 'back':
          if (ui.screen === 'settings' && returnTo === 'pause') ui.pause(state.pauseReason);
          else if (ui.screen === 'settings' && returnTo === 'gameover') ui.show('gameover');
          else if (ui.screen === 'settings' && returnTo === 'locations') ui.show('locations');
          else if (ui.screen === 'pause') resume();
          else if (ui.screen === 'race') pause('user');
          else showMenu('home');
          break;
        case 'pause':
          if (state.phase === 'playing') pause('user');
          else if (state.phase === 'paused' && ui.screen === 'pause') resume();
          break;
        case 'resume': resume(); break;
        case 'restart': if (racing) startRace(); break;
        case 'change-location': returnTo = 'home'; showMenu('locations'); break;
        case 'menu': showMenu('home'); break;
        case 'confirm':
          if (ui.screen === 'home' || ui.screen === 'locations') startRace();
          else if (ui.screen === 'pause') resume();
          else if (ui.screen === 'gameover') startRace();
          break;
        case 'mute':
          settings.muted = !settings.muted;
          storage.save();
          applyAudio();
          ui.refresh();
          if (ui.screen === 'race') ui.toast(settings.muted ? 'Sound off' : 'Sound on', 'info');
          break;
        case 'fullscreen': toggleFullscreen(); break;
        case 'reset-progress':
          if (root.confirm && !root.confirm('Erase coins, garage unlocks, scores and settings?')) break;
          storage.reset();
          settings = storage.data.settings;
          applyAudio();
          applyTouch();
          ui.refresh();
          syncScene();
          ui.notice('Progress reset.', 2500);
          break;
      }
    }

    function onSetting(key, value) {
      settings[key] = value;
      storage.save();
      if (key === 'master' || key === 'music' || key === 'sfx' || key === 'muted') applyAudio();
      if (key === 'touch') applyTouch();
      if (key === 'quality') syncScene();
      if (key === 'renderer') {
        var target = value === 'auto' ? AAR.RendererManager.ORDER[0] : value;
        if (value === 'auto') {
          // "Auto" means the best mode this browser supports.
          var caps = rm.detect();
          for (var i = 0; i < rm.order.length; i++) if (caps[rm.order[i]]) { target = rm.order[i]; break; }
        }
        rm.switchTo(target).then(function (kind) {
          if (value !== 'auto' && kind && kind !== value) {
            ui.notice(AAR.RendererManager.LABELS[value] + ' is not available here. Using ' + AAR.RendererManager.LABELS[kind] + '.', 5000);
          }
        });
      }
      ui.refresh();
    }

    function onBuy(kind, id) {
      unlockAudio();
      var g = storage.data.garage;
      var before = kind === 'engine' ? g.engine : g[kind];
      var ownedBefore = kind === 'skin' ? g.skins.length : kind === 'horn' ? g.horns.length : g.engine;
      var ok = storage.buy(kind, id);
      var ownedAfter = kind === 'skin' ? g.skins.length : kind === 'horn' ? g.horns.length : g.engine;
      if (!ok) {
        audio.ui('deny');
        ui.notice('Not enough coins yet. Collect more on the road!', 2200);
      } else {
        applyAudio();
        if (ownedAfter !== ownedBefore) audio.ui('buy');
        else if (kind === 'horn') audio.horn(id);
        else if (before !== g[kind]) audio.ui('click');
        if (kind === 'horn' && ownedAfter !== ownedBefore) audio.horn(id);
        if (kind === 'skin') syncScene();
      }
      ui.renderGarage();
      ui.refresh();
    }

    // -------------------------------------------------------------- events

    var PICKUP_TEXT = { fuel: '+ Fuel', boost: 'Turbo boost!', shield: 'Shield on!', multiplier: 'Score x2!' };

    function handleEvents(events) {
      for (var i = 0; i < events.length; i++) {
        var e = events[i];
        switch (e.type) {
          case 'start': if (state.countdown > 0) ui.countdown(String(Math.ceil(state.countdown))); break;
          case 'count': ui.countdown(String(e.value)); break;
          case 'go': ui.countdown('GO!'); break;
          case 'pickup':
            if (e.kind !== 'coin') { ui.toast(PICKUP_TEXT[e.kind] || 'Bonus!', 'good'); ui.flash('good'); }
            break;
          case 'crash': ui.toast('Crash!', 'bad'); ui.flash('bad'); break;
          case 'smash': ui.toast('Smashed through!', 'good'); break;
          case 'nearMiss': ui.toast('Near miss +' + e.points, 'info'); break;
          case 'checkpoint': ui.toast('Stage ' + e.level + '  +' + e.bonus, 'big'); break;
          case 'lowFuel': ui.toast('Low fuel!', 'bad'); break;
          case 'fuelEmpty': ui.toast('Out of fuel!', 'bad'); break;
          case 'gameOver': overTimer = 0.9; ui.flash('bad'); break;
        }
      }
    }

    // ---------------------------------------------------------- the one loop

    function frame(dt) {
      var inp = input.poll();
      if (inp.horn && state.phase === 'playing') audio.horn();

      var alpha = sim.update(dt, inp);
      if (state.events.length) {
        handleEvents(state.events);
        audio.handleEvents(state.events);
      }
      audio.update(dt, state);
      state.focusX = menuFocus();
      rm.render(state, alpha, dt);

      if (state.phase === 'playing') {
        ui.updateHud(state);
        var p = state.player;
        ui.speedFx(Math.max(0, Math.abs(p.speed) / sim.tuning.maxSpeed - 0.62) * 2 + (state.effects.boost > 0 ? 0.35 : 0));
        var lm = sim.track.landmarkNear(p.z + 70);
        if (lm && lm.n !== lastLandmark && lm.z > p.z && lm.z - p.z < 110) {
          lastLandmark = lm.n;
          ui.toast(lm.def.name, 'info');
        }
      } else if (state.phase === 'gameOver' && overTimer > 0) {
        overTimer -= dt;
        if (overTimer <= 0) finishRun();
      }
      state.events.length = 0;
    }

    // ---------------------------------------------------------------- set-up

    ui = new AAR.UI({
      storage: storage,
      on: {
        action: onAction,
        location: function (id) { unlockAudio(); audio.ui('click'); selectLocation(id); },
        time: function (v) { settings.time = v; storage.save(); ui.refresh(); syncScene(); },
        setting: onSetting,
        buy: onBuy
      }
    });
    ui.init();
    ui.setLocation(location);

    input = new AAR.InputManager({
      onAction: function (name) {
        if (name === 'pause') {
          if (state.phase === 'playing' || (state.phase === 'paused' && ui.screen === 'pause')) onAction('pause');
        } else if (name === 'restart') {
          if (ui.screen === 'race' || ui.screen === 'pause' || ui.screen === 'gameover') onAction('restart');
        } else {
          onAction(name);
        }
      },
      isDriving: function () { return state.phase === 'playing'; }
    });
    input.attach(root);
    input.bindTouch(doc.getElementById('touch-controls'));

    var W = AAR.webgl || {}, C = AAR.canvas2d || {}, H = AAR.css || {};
    var factories = {};
    if (W.WebGLGameRenderer) factories.webgl = function () { return new W.WebGLGameRenderer(); };
    if (C.Canvas2DGameRenderer) factories.canvas2d = function () { return new C.Canvas2DGameRenderer(); };
    if (H.CssGameRenderer) factories.css = function () { return new H.CssGameRenderer(); };

    rm = new AAR.RendererManager({
      host: host,
      factories: factories,
      detect: function () {
        var caps = AAR.RendererManager.detect();
        if (query.nowebgl) caps.webgl = false;
        if (query.nocanvas) caps.canvas2d = false;
        return caps;
      },
      onLog: function (msg, err) {
        if (root.console) { if (err) root.console.warn('[AAR] ' + msg, err); else root.console.info('[AAR] ' + msg); }
      },
      onChange: function (kind, reason) {
        var labels = AAR.RendererManager.LABELS;
        ui.setRenderer(kind, labels[kind]);
        resize();
        if (reason !== 'startup' && reason !== 'manual') {
          ui.notice('3D graphics are unavailable (' + reason.replace(/-/g, ' ') + '). Switched to ' + labels[kind] + ' mode.', 6000);
        } else if (reason === 'startup' && kind !== 'webgl' && !query.renderer && settings.renderer === 'auto') {
          ui.notice('3D graphics are not available in this browser. Running in ' + labels[kind] + ' mode.', 6000);
        }
        if (state.phase === 'paused' && state.pauseReason === 'graphics') resume();
      },
      onContextLost: function () {
        ui.notice('Restoring graphics…');
        if (state.phase === 'playing') pause('graphics');
      },
      onContextRestored: function () {
        ui.notice('Graphics restored.', 2000);
        if (state.phase === 'paused' && state.pauseReason === 'graphics') resume();
      },
      onFatal: function (errors) {
        fatal = true;
        var why = [];
        for (var k in errors) why.push(k + ': ' + ((errors[k] && errors[k].message) || errors[k]));
        ui.fatal('Your browser could not start any rendering mode (3D WebGL, Canvas 2D or HTML/CSS). ' +
          'Please try a current version of Chrome, Edge, Firefox or Safari.' + (why.length ? ' [' + why.join('; ') + ']' : ''));
        if (loop) loop.stop();
      }
    });

    loop = new AAR.GameLoop(frame, {
      onError: function (err) {
        // A bug in one frame must not kill the game or leave a blank screen.
        if (root.console) root.console.error('[AAR] frame error', err);
      }
    });
    loop.bindVisibility(doc, function () {
      if (state.phase === 'playing') pause('hidden');
      if (audio.ctx && audio.ctx.state === 'running') { try { audio.ctx.suspend(); } catch (e) { /* ignore */ } }
    }, function () {
      if (audio.ctx && audio.ctx.state === 'suspended') { try { audio.ctx.resume(); } catch (e) { /* ignore */ } }
    });

    root.addEventListener('resize', resize);
    root.addEventListener('orientationchange', resize);
    root.addEventListener('blur', function () { if (state.phase === 'playing' && !query.nopause) pause('hidden'); });
    // Browsers only allow sound after a gesture: start it on the first one.
    function firstGesture() {
      unlockAudio();
      doc.removeEventListener('pointerdown', firstGesture, true);
      doc.removeEventListener('keydown', firstGesture, true);
    }
    doc.addEventListener('pointerdown', firstGesture, true);
    doc.addEventListener('keydown', firstGesture, true);

    applyAudio();
    applyTouch();
    audio.setMode('menu');

    sim.startDemo(location);
    sceneKey = keyOfScene();
    resize();
    var preferred = query.renderer || (settings.renderer !== 'auto' ? settings.renderer : null);
    ui.bootText(root.__threeMissing ? 'Starting in compatibility mode…' : 'Building the streets of Ahmedabad…');

    // Debug handle (also used by the browser checks described in the README).
    AAR.game = {
      sim: sim, state: state, ui: ui, storage: storage, audio: audio, input: input,
      get rm() { return rm; }, get loop() { return loop; },
      start: startRace, select: selectLocation, menu: showMenu
    };
    AAR.debug = {
      loseContext: function (restoreAfterMs) {
        return rm.active && rm.active.debugLoseContext ? rm.active.debugLoseContext(restoreAfterMs) : false;
      },
      info: function () {
        return { renderer: rm.kind, loopRunning: loop.running, frames: loop.frames, phase: state.phase,
          canvases: host.querySelectorAll('canvas').length, stageChildren: host.children.length,
          stats: rm.active && rm.active.info ? rm.active.info() : null };
      }
    };

    // Let the boot screen paint before the (synchronous) scene build.
    root.setTimeout(function () {
      rm.start(makeScene(), preferred).then(function (kind) {
        if (!kind) return;
        resize();
        loop.start();
        if (query.autostart) startRace(); else ui.show('home');
      });
    }, 30);
  }

  function safeBoot() {
    try {
      boot();
    } catch (err) {
      if (root.console) root.console.error('[AAR] failed to start', err);
      var f = doc.getElementById('fatal'), t = doc.getElementById('fatal-text');
      if (t) t.textContent = 'The game hit an unexpected error while starting: ' + (err && err.message ? err.message : err);
      if (f) f.classList.add('show');
    }
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', safeBoot);
  else safeBoot();
})(typeof window !== 'undefined' ? window : globalThis);
