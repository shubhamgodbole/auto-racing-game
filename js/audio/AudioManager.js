/*
 * AudioManager: everything is synthesised with the Web Audio API, so there
 * are no sound files to load. The AudioContext is only created after the
 * first user gesture (unlock()). Music and ambience are scheduled from
 * update(), which the single game loop calls, so there are no extra timers.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  var U = AAR.util;

  // Scale degrees in semitones above the tonic.
  var SCALES = {
    menu: [0, 2, 4, 6, 7, 9, 11],   // Yaman-like: bright and calm
    race: [0, 1, 4, 5, 7, 8, 11]    // Bhairav-like: urgent and unmistakably Indian
  };
  var SONGS = {
    menu: {
      bpm: 88, tonic: 146.83,
      lead: [0, -1, 2, -1, 4, -1, 2, 3, 4, -1, 6, -1, 4, 2, 1, -1, 0, -1, 2, -1, 4, 5, 4, -1, 2, -1, 1, -1, 0, -1, -1, -1],
      bass: [0, -1, -1, -1, 4, -1, -1, -1, 3, -1, -1, -1, 4, -1, -1, -1],
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      tick: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0]
    },
    race: {
      bpm: 136, tonic: 110,
      lead: [0, -1, 0, 2, 4, -1, 2, 4, 5, -1, 4, 2, 1, -1, 0, -1, 4, -1, 4, 5, 7, -1, 5, 4, 2, 4, 2, 1, 0, -1, 0, -1],
      bass: [0, -1, 0, -1, 0, -1, 4, -1, 0, -1, 0, -1, 3, -1, 4, -1],
      kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0],
      tick: [0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1]
    }
  };

  function AudioManager() {
    this.ctx = null;
    this.supported = !!(root.AudioContext || root.webkitAudioContext);
    this.volumes = { master: 0.8, music: 0.5, sfx: 0.9, muted: false };
    this.mode = 'off';            // off | menu | race | paused
    this.hornType = 'pom';
    this.step = 0;
    this.nextStep = 0;
    this.ambientTimer = 3;
    this.engine = null;
    this.noise = null;
  }

  /** Create or resume the AudioContext. Must be called from a user gesture. */
  AudioManager.prototype.unlock = function () {
    if (!this.supported) return false;
    try {
      if (!this.ctx) {
        var Ctx = root.AudioContext || root.webkitAudioContext;
        this.ctx = new Ctx();
        this._build();
        // Apply whatever mode was requested before audio was allowed to start.
        var mode = this.mode;
        this.mode = 'none';
        this.setMode(mode);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    } catch (e) {
      this.supported = false;
      this.ctx = null;
      return false;
    }
  };

  AudioManager.prototype._build = function () {
    var ctx = this.ctx;
    this.master = ctx.createGain();
    this.comp = ctx.createDynamicsCompressor();
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);

    // Two seconds of white noise, reused for brakes, crashes and percussion.
    var len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;

    // Engine: two oscillators with a "putt-putt" tremolo, like a two-stroke auto.
    var e = this.engine = {};
    e.osc1 = ctx.createOscillator(); e.osc1.type = 'sawtooth';
    e.osc2 = ctx.createOscillator(); e.osc2.type = 'square';
    e.filter = ctx.createBiquadFilter(); e.filter.type = 'lowpass'; e.filter.frequency.value = 500;
    e.gain = ctx.createGain(); e.gain.gain.value = 0;
    e.lfo = ctx.createOscillator(); e.lfo.type = 'square'; e.lfo.frequency.value = 14;
    e.lfoGain = ctx.createGain(); e.lfoGain.gain.value = 0;
    e.osc1.connect(e.filter); e.osc2.connect(e.filter);
    e.filter.connect(e.gain); e.gain.connect(this.sfxBus);
    e.lfo.connect(e.lfoGain); e.lfoGain.connect(e.gain.gain);
    e.osc1.start(); e.osc2.start(); e.lfo.start();

    // Brake / tyre squeal: filtered noise whose level follows braking.
    var s = this.squeal = {};
    s.src = ctx.createBufferSource(); s.src.buffer = buf; s.src.loop = true;
    s.filter = ctx.createBiquadFilter(); s.filter.type = 'bandpass'; s.filter.frequency.value = 1900; s.filter.Q.value = 6;
    s.gain = ctx.createGain(); s.gain.gain.value = 0;
    s.src.connect(s.filter); s.filter.connect(s.gain); s.gain.connect(this.sfxBus);
    s.src.start();

    // City ambience: a low rumble under everything while racing.
    var a = this.ambience = {};
    a.src = ctx.createBufferSource(); a.src.buffer = buf; a.src.loop = true;
    a.filter = ctx.createBiquadFilter(); a.filter.type = 'lowpass'; a.filter.frequency.value = 320;
    a.gain = ctx.createGain(); a.gain.gain.value = 0;
    a.src.connect(a.filter); a.filter.connect(a.gain); a.gain.connect(this.sfxBus);
    a.src.start();

    // Drone (tanpura-like) under the music.
    var d = this.drone = {};
    d.gain = ctx.createGain(); d.gain.gain.value = 0;
    d.filter = ctx.createBiquadFilter(); d.filter.type = 'lowpass'; d.filter.frequency.value = 700;
    d.oscs = [1, 1.5, 2.005].map(function (m) {
      var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 110 * m;
      o.connect(d.filter); o.start();
      return { osc: o, mult: m };
    });
    d.filter.connect(d.gain); d.gain.connect(this.musicBus);

    this._applyVolumes();
  };

  AudioManager.prototype._applyVolumes = function () {
    if (!this.ctx) return;
    var v = this.volumes, t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v.muted ? 0 : v.master, t, 0.03);
    this.musicBus.gain.setTargetAtTime(v.music * (this.mode === 'paused' ? 0.35 : 1), t, 0.1);
    this.sfxBus.gain.setTargetAtTime(v.sfx, t, 0.03);
  };

  AudioManager.prototype.setVolumes = function (v) {
    for (var k in v) if (k in this.volumes) this.volumes[k] = v[k];
    this._applyVolumes();
  };

  AudioManager.prototype.toggleMute = function () {
    this.volumes.muted = !this.volumes.muted;
    this._applyVolumes();
    return this.volumes.muted;
  };

  /** off | menu | race | paused */
  AudioManager.prototype.setMode = function (mode) {
    if (mode === this.mode) return;
    var song = (mode === 'race' || (mode === 'paused')) ? 'race' : mode;
    if (song !== this.song) { this.step = 0; this.nextStep = 0; }
    this.song = song;
    this.mode = mode;
    if (!this.ctx) return;
    var t = this.ctx.currentTime, d = this.drone, s = SONGS[song];
    if (s) d.oscs.forEach(function (o) { o.osc.frequency.setTargetAtTime(s.tonic * o.mult * 0.5, t, 0.2); });
    d.gain.gain.setTargetAtTime(s ? 0.05 : 0, t, 0.4);
    this.ambience.gain.gain.setTargetAtTime(mode === 'race' ? 0.16 : 0, t, 0.5);
    if (mode !== 'race') {
      this.engine.gain.gain.setTargetAtTime(0, t, 0.08);
      this.engine.lfoGain.gain.setTargetAtTime(0, t, 0.08);
      this.squeal.gain.gain.setTargetAtTime(0, t, 0.05);
    }
    this._applyVolumes();
  };

  // ---------------------------------------------------------------- one-shots

  AudioManager.prototype._tone = function (freq, dur, type, gain, when, slideTo, bus) {
    var ctx = this.ctx;
    if (!ctx) return;
    var t = when != null ? when : ctx.currentTime;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.03);
  };

  AudioManager.prototype._noise = function (dur, filterType, freq, q, gain, when, bus) {
    var ctx = this.ctx;
    if (!ctx) return;
    var t = when != null ? when : ctx.currentTime;
    var src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise;
    f.type = filterType; f.frequency.value = freq; f.Q.value = q || 1;
    g.gain.setValueAtTime(Math.max(0.0002, gain), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(bus || this.sfxBus);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.03);
  };

  /** Player horn; type comes from the garage (pom | musical | air). */
  AudioManager.prototype.horn = function (type) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime, self = this;
    type = type || this.hornType;
    if (type === 'musical') {
      [523, 659, 784, 659, 880, 784].forEach(function (f, i) { self._tone(f, 0.12, 'square', 0.2, t + i * 0.11); });
    } else if (type === 'air') {
      this._tone(233, 0.7, 'sawtooth', 0.3, t);
      this._tone(277, 0.7, 'sawtooth', 0.26, t);
    } else {
      [0, 0.24].forEach(function (d) {
        self._tone(392, 0.19, 'square', 0.2, t + d);
        self._tone(494, 0.19, 'square', 0.16, t + d);
      });
    }
  };

  /** A horn from surrounding traffic, quieter and varied. */
  AudioManager.prototype.trafficHorn = function (kind, gain) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime, g = gain || 0.12;
    if (kind === 'bus' || kind === 'truck') {
      this._tone(196, 0.5, 'sawtooth', g, t);
      this._tone(247, 0.5, 'sawtooth', g * 0.8, t);
    } else if (kind === 'bike' || kind === 'scooter') {
      this._tone(880, 0.1, 'square', g * 0.7, t);
      this._tone(880, 0.16, 'square', g * 0.7, t + 0.15);
    } else if (kind === 'auto') {
      this._tone(392, 0.16, 'square', g * 0.8, t);
      this._tone(494, 0.16, 'square', g * 0.7, t + 0.2);
    } else {
      this._tone(440, 0.28, 'square', g * 0.7, t);
      this._tone(554, 0.28, 'square', g * 0.6, t);
    }
  };

  AudioManager.prototype.ui = function (name) {
    if (!this.ctx) return;
    if (name === 'hover') this._tone(660, 0.05, 'sine', 0.04);
    else if (name === 'back') this._tone(440, 0.1, 'triangle', 0.12, null, 300);
    else if (name === 'buy') { this._tone(784, 0.1, 'triangle', 0.16); this._tone(1175, 0.18, 'triangle', 0.16, this.ctx.currentTime + 0.1); }
    else if (name === 'deny') this._tone(160, 0.2, 'square', 0.12, null, 110);
    else this._tone(520, 0.09, 'triangle', 0.14, null, 780);
  };

  /** React to the simulation's events for this frame. */
  AudioManager.prototype.handleEvents = function (events) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime, self = this;
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      switch (e.type) {
        case 'pickup':
          if (e.kind === 'coin') {
            this._tone(988, 0.07, 'square', 0.1, t);
            this._tone(1319, 0.16, 'square', 0.1, t + 0.06);
          } else if (e.kind === 'fuel') {
            [392, 523, 659].forEach(function (f, n) { self._tone(f, 0.12, 'triangle', 0.18, t + n * 0.07); });
          } else {
            [523, 659, 784, 1047].forEach(function (f, n) { self._tone(f, 0.14, 'sawtooth', 0.1, t + n * 0.06); });
          }
          break;
        case 'crash':
          this._noise(0.5, 'lowpass', 900, 1, 0.7, t);
          this._tone(120, 0.4, 'sine', 0.6, t, 38);
          this._noise(0.25, 'highpass', 3000, 1, 0.25, t + 0.03);
          break;
        case 'smash':
          this._noise(0.35, 'bandpass', 1400, 1, 0.5, t);
          this._tone(220, 0.3, 'sawtooth', 0.25, t, 660);
          break;
        case 'bump':
        case 'scrape':
          this._noise(0.16, 'bandpass', 700, 2, 0.3, t);
          break;
        case 'nearMiss':
          this._noise(0.3, 'bandpass', 500, 0.7, 0.2, t);
          this._tone(700, 0.2, 'sine', 0.08, t, 1400);
          break;
        case 'checkpoint':
          [523, 659, 784, 1047, 1319].forEach(function (f, n) { self._tone(f, 0.2, 'triangle', 0.16, t + n * 0.09); });
          break;
        case 'lowFuel':
          this._tone(880, 0.12, 'square', 0.12, t);
          this._tone(880, 0.12, 'square', 0.12, t + 0.2);
          break;
        case 'count':
        case 'start':
          this._tone(440, 0.16, 'square', 0.14, t);
          break;
        case 'go':
          this._tone(880, 0.4, 'square', 0.16, t);
          break;
        case 'trafficHorn':
          this.trafficHorn(e.kind, 0.14);
          break;
        case 'gameOver':
          [392, 330, 262, 196].forEach(function (f, n) { self._tone(f, 0.3, 'triangle', 0.2, t + n * 0.18); });
          break;
      }
    }
  };

  // ------------------------------------------------------------- continuous

  AudioManager.prototype._scheduleStep = function (song, step, t) {
    var s = SONGS[song], scale = SCALES[song], bus = this.musicBus;
    var stepDur = 60 / s.bpm / 4;
    function freq(degree, octave) {
      var d = ((degree % 7) + 7) % 7, o = Math.floor(degree / 7) + (octave || 0);
      return s.tonic * Math.pow(2, scale[d] / 12 + o);
    }
    var lead = s.lead[step % s.lead.length];
    if (lead >= 0) {
      // Plucked, santoor-like lead with a soft octave on top.
      this._tone(freq(lead, 1), stepDur * 2.4, 'triangle', 0.13, t, null, bus);
      this._tone(freq(lead, 2), stepDur * 1.2, 'sine', 0.05, t, null, bus);
    }
    var bass = s.bass[step % s.bass.length];
    if (bass >= 0) this._tone(freq(bass, -1), stepDur * 1.8, song === 'race' ? 'sawtooth' : 'triangle', 0.12, t, null, bus);
    if (s.kick[step % 16]) this._tone(150, 0.16, 'sine', 0.3, t, 48, bus);          // dhol-like thump
    if (s.tick[step % 16]) {
      this._tone(420, 0.05, 'sine', 0.06, t, 300, bus);                             // tabla "tin"
      this._noise(0.03, 'highpass', 5000, 1, 0.05, t, bus);
    }
  };

  /** Call once per frame. Drives the engine sound, ambience and music. */
  AudioManager.prototype.update = function (dt, state) {
    var ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    var t = ctx.currentTime;

    // Music sequencer with a short look-ahead.
    var song = SONGS[this.song];
    if (song && this.mode !== 'off') {
      var stepDur = 60 / song.bpm / 4;
      if (this.nextStep < t) this.nextStep = t + 0.06;
      var guard = 0;
      while (this.nextStep < t + 0.22 && guard++ < 8) {
        this._scheduleStep(this.song, this.step, this.nextStep);
        this.nextStep += stepDur;
        this.step = (this.step + 1) % 64;
      }
    }

    if (this.mode !== 'race' || !state) return;
    var p = state.player;
    var running = state.countdown <= 0 && p.fuel > 0;
    var ratio = U.clamp(Math.abs(p.speed) / 28, 0, 1.5);
    var e = this.engine;
    var rpm = 42 + ratio * 105 + p.throttle * 14 + (state.effects.boost > 0 ? 25 : 0);
    e.osc1.frequency.setTargetAtTime(rpm, t, 0.05);
    e.osc2.frequency.setTargetAtTime(rpm * 0.5, t, 0.05);
    e.lfo.frequency.setTargetAtTime(11 + ratio * 26, t, 0.05);
    e.filter.frequency.setTargetAtTime(380 + ratio * 900 + p.throttle * 500, t, 0.05);
    var level = running ? 0.1 + p.throttle * 0.1 + ratio * 0.05 : (p.fuel > 0 ? 0.08 : 0);
    e.gain.gain.setTargetAtTime(level, t, 0.06);
    e.lfoGain.gain.setTargetAtTime(level * 0.45, t, 0.06);

    var squeal = (p.handbrake && ratio > 0.2) ? 0.22 : (p.braking && ratio > 0.5 ? 0.1 : 0);
    if (p.offroad && ratio > 0.1) squeal = Math.max(squeal, 0.06);
    this.squeal.filter.frequency.setTargetAtTime(p.offroad && !p.handbrake ? 500 : 1900, t, 0.05);
    this.squeal.gain.gain.setTargetAtTime(squeal, t, 0.05);

    // Distant horns drift in and out of the city ambience.
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = 1.8 + Math.random() * 4.5;
      var kinds = ['car', 'bike', 'auto', 'bus', 'scooter'];
      this.trafficHorn(kinds[Math.floor(Math.random() * kinds.length)], 0.03 + Math.random() * 0.04);
    }
  };

  AudioManager.prototype.dispose = function () {
    if (this.ctx) { try { this.ctx.close(); } catch (e) { /* ignore */ } }
    this.ctx = null;
  };

  AAR.AudioManager = AudioManager;
})(typeof window !== 'undefined' ? window : globalThis);
