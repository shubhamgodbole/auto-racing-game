/*
 * Garage catalogue: rickshaw paint schemes, horns and engine upgrades that
 * can be bought with collected coins. Pure data, shared by the UI, the
 * simulation (engine level) and every renderer (paint colours).
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};

  var SKINS = [
    { id: 'classic',  name: 'Amdavadi Classic', cost: 0,    body: '#1f8a3b', canopy: '#f2c014', stripe: '#f2c014', seat: '#4a2f1c' },
    { id: 'kaali',    name: 'Kaali Peeli',      cost: 150,  body: '#1c1c1f', canopy: '#f2c014', stripe: '#f2c014', seat: '#6b1f1f' },
    { id: 'navratri', name: 'Navratri Special', cost: 400,  body: '#d81b60', canopy: '#ff9800', stripe: '#ffeb3b', seat: '#4a148c' },
    { id: 'royal',    name: 'Sabarmati Blue',   cost: 700,  body: '#1565c0', canopy: '#e3f2fd', stripe: '#ffca28', seat: '#263238' },
    { id: 'kite',     name: 'Uttarayan Kite',   cost: 1000, body: '#7b1fa2', canopy: '#00e5ff', stripe: '#ff4081', seat: '#311b92' },
    { id: 'gold',     name: 'Golden Raja',      cost: 2000, body: '#c99a1a', canopy: '#fff3c4', stripe: '#8d1b1b', seat: '#5d1010' }
  ];

  var HORNS = [
    { id: 'pom',     name: 'Classic Pom-Pom', cost: 0 },
    { id: 'musical', name: 'Filmi Melody',    cost: 200 },
    { id: 'air',     name: 'Truck Air Horn',  cost: 350 }
  ];

  /** Engine levels; index = level. Cost is what it takes to reach that level. */
  var ENGINE = [
    { name: 'Stock 2-stroke',  cost: 0 },
    { name: 'Tuned carburettor', cost: 300 },
    { name: 'CNG turbo kit',   cost: 800 },
    { name: 'Rocket rickshaw', cost: 1600 }
  ];

  function skin(id) {
    for (var i = 0; i < SKINS.length; i++) if (SKINS[i].id === id) return SKINS[i];
    return SKINS[0];
  }
  function horn(id) {
    for (var i = 0; i < HORNS.length; i++) if (HORNS[i].id === id) return HORNS[i];
    return HORNS[0];
  }

  AAR.Garage = { skins: SKINS, horns: HORNS, engine: ENGINE, skin: skin, horn: horn };
})(typeof window !== 'undefined' ? window : globalThis);
