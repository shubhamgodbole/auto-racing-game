/*
 * Location registry, time-of-day presets and the shared scenery/landmark
 * vocabulary. Locations are pure data; the simulation reads road and traffic
 * settings from them, and every renderer reads the same scenery, landmark and
 * palette settings, so a location looks and plays differently everywhere.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};
  var U = AAR.util;

  var TIME = {
    day: {
      skyTop: '#2b7bd3', skyBottom: '#cfe7f7', fog: '#cddfeb', ambient: 1.0, sun: 1.0,
      sunColor: '#fff3d6', lightsOn: false, stars: false, sunDir: [0.45, 0.8, 0.35],
      light: 1.0, tint: '#ffffff', tintAmount: 0
    },
    evening: {
      skyTop: '#2c2f6e', skyBottom: '#ff9d5c', fog: '#dd9b7c', ambient: 0.72, sun: 0.8,
      sunColor: '#ffb273', lightsOn: true, stars: false, sunDir: [-0.55, 0.22, -0.8],
      light: 0.8, tint: '#ff9a5a', tintAmount: 0.16
    },
    night: {
      skyTop: '#050816', skyBottom: '#1b2350', fog: '#131a3c', ambient: 0.45, sun: 0.3,
      sunColor: '#9fb6ff', lightsOn: true, stars: true, sunDir: [0.4, 0.7, -0.6],
      light: 0.46, tint: '#2b3a7a', tintAmount: 0.3
    }
  };

  /*
   * Roadside scenery types. `h` is a [min, max] height range in metres; the
   * exact height comes from the item's variant so all renderers agree.
   * `setback` is the gap between the footpath's outer edge and the object.
   */
  var SCENERY = {
    shop:        { layer: 'back',  w: 10, d: 8,   h: [4.6, 7.4],  setback: 0.3 },
    oldHouse:    { layer: 'back',  w: 10, d: 8,   h: [8, 12],     setback: 0.2 },
    tower:       { layer: 'back',  w: 10, d: 14,  h: [24, 50],    setback: 4 },
    apartment:   { layer: 'back',  w: 10, d: 12,  h: [15, 27],    setback: 3 },
    wall:        { layer: 'back',  w: 10, d: 0.4, h: [2.2, 2.2],  setback: 0.6 },
    park:        { layer: 'back',  w: 10, d: 10,  h: [9, 12],     setback: 1.5 },
    billboard:   { layer: 'back',  w: 9,  d: 0.5, h: [12, 12],    setback: 2 },
    tree:        { layer: 'front', w: 5,  d: 5,   h: [6.5, 9] },
    palm:        { layer: 'front', w: 4,  d: 4,   h: [8, 10.5] },
    stall:       { layer: 'front', w: 2.6, d: 1.8, h: [2.8, 2.8] },
    pedestrian:  { layer: 'front', w: 0.7, d: 0.5, h: [1.7, 1.7] },
    bench:       { layer: 'front', w: 1.8, d: 0.6, h: [0.9, 0.9] },
    streetlight: { layer: 'front', w: 2.6, d: 0.3, h: [8, 8] },
    signal:      { layer: 'front', w: 1.2, d: 0.4, h: [5.5, 5.5] }
  };

  /*
   * Landmarks. `over: true` spans the road (the player drives through it);
   * otherwise it stands beside the road and reserves `slots` scenery slots.
   */
  var LANDMARKS = {
    mall:           { name: 'CG Square Mall',        slots: 3, setback: 4,  w: 28, h: 20, d: 16 },
    corporateTower: { name: 'Corporate Tower',       slots: 3, setback: 8,  w: 22, h: 62, d: 22 },
    teenDarwaza:    { name: 'Teen Darwaza',          over: true, h: 13 },
    jamaMasjid:     { name: 'Jama Masjid',           slots: 3, setback: 5,  w: 28, h: 24, d: 14 },
    sidiSaiyyed:    { name: 'Sidi Saiyyed Mosque',   slots: 3, setback: 4,  w: 24, h: 11, d: 12 },
    choliMarket:    { name: 'Chaniya Choli Market',  slots: 3, setback: 1,  w: 28, h: 5,  d: 5 },
    gardenGate:     { name: 'Law Garden Gate',       over: true, h: 9 },
    flyover:        { name: 'Flyover',               over: true, h: 10 },
    iskcon:         { name: 'ISKCON Temple',         slots: 3, setback: 10, w: 26, h: 30, d: 18 },
    atalBridge:     { name: 'Atal Bridge',           over: true, h: 11 },
    gandhiAshram:   { name: 'Sabarmati Ashram',      slots: 3, setback: 5,  w: 28, h: 7,  d: 12 },
    kankariaGate:   { name: 'Kankaria Gate',         over: true, h: 11 },
    kankariaWheel:  { name: 'Kankaria Carnival',     slots: 3, setback: 10, w: 26, h: 30, d: 6 },
    balloon:        { name: 'Tethered Balloon',      slots: 1, setback: 12, w: 12, h: 38, d: 12 },
    scienceDome:    { name: 'Science City Globe',    slots: 3, setback: 12, w: 26, h: 24, d: 26 },
    rocket:         { name: 'Space Pavilion',        slots: 1, setback: 8,  w: 8,  h: 30, d: 8 },
    ellisTruss:     { name: 'Ellis Bridge Arches',   over: true, h: 10 },
    patang:         { name: 'Patang Tower',          slots: 1, setback: 26, w: 16, h: 46, d: 16, onWater: true },
    societyGate:    { name: 'Society Gate',          over: true, h: 8 },
    waterTank:      { name: 'Water Tank',            slots: 1, setback: 7,  w: 10, h: 20, d: 10 },
    construction:   { name: 'Construction Site',     slots: 3, setback: 5,  w: 24, h: 34, d: 16 }
  };

  var list = [];
  var byId = {};

  function register(config) {
    if (!config || !config.id) throw new Error('Location needs an id');
    if (byId[config.id]) {
      list[list.indexOf(byId[config.id])] = config;
    } else {
      list.push(config);
    }
    byId[config.id] = config;
    return config;
  }

  function get(id) { return byId[id] || list[0] || null; }
  function all() { return list.slice(); }

  /**
   * Resolve the colours and lighting every renderer should use for a
   * location, optionally overriding its default time of day.
   */
  function theme(location, timeOverride) {
    var time = TIME[timeOverride] ? timeOverride : location.timeOfDay;
    var t = TIME[time] || TIME.day;
    var p = location.palette || {};
    var fog = p.haze ? U.mixHex(t.fog, p.haze, 0.3) : t.fog;
    var cache = {};
    return {
      time: time,
      skyTop: t.skyTop,
      skyBottom: U.mixHex(t.skyBottom, fog, 0.25),
      fog: fog,
      ambient: t.ambient,
      sun: t.sun,
      sunColor: t.sunColor,
      sunDir: t.sunDir.slice(),
      lightsOn: t.lightsOn,
      stars: t.stars,
      light: t.light,
      road: (location.road && location.road.surface) || '#3b3b42',
      footpath: p.footpath || '#9c968b',
      ground: p.ground || '#8d8678',
      grass: p.grass || '#4f8a3c',
      water: p.water || '#2d6f9c',
      buildings: p.buildings || ['#c9b79c', '#b9c4cf', '#d8c3a5'],
      accent: p.accent || '#ffb703',
      neon: p.neon || ['#ff3d7f', '#3df5ff', '#ffe14d', '#7dff6b'],
      backdrop: location.backdrop || 'modern',
      /** Colour as it should appear in renderers that have no real lighting. */
      lit: function (hex) {
        var c = cache[hex];
        if (!c) {
          c = U.mixHex(U.mixHex('#000000', hex, t.light), t.tint, t.tintAmount);
          cache[hex] = c;
        }
        return c;
      }
    };
  }

  AAR.locations = { register: register, get: get, all: all, theme: theme, TIME: TIME };
  AAR.Scenery = SCENERY;
  AAR.Landmarks = LANDMARKS;
})(typeof window !== 'undefined' ? window : globalThis);
