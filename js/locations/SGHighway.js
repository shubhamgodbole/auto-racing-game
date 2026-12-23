(function (root) {
  'use strict';
  root.AAR.locations.register({
    id: 'sg-highway',
    name: 'SG Highway',
    gujarati: 'એસ.જી. હાઇવે',
    tagline: 'Six lanes, flyovers, full throttle',
    description: 'Wide modern highway with corporate towers, rolling flyovers and fast-moving traffic.',
    difficulty: 2,
    trafficLevel: 4,
    timeOfDay: 'day',
    seed: 41,
    map: { x: 0.35, y: 0.44 },
    road: { lanes: 6, width: 21, curviness: 0.15, hills: 0.6, divider: true, oncoming: false, surface: '#3a3b40', footpath: 2.4 },
    traffic: {
      density: 0.72,
      speedRange: [13, 22],
      mix: { car: 6, truck: 2, bus: 2, bike: 2, auto: 1 },
      obstacles: { barrier: 2, cone: 2 },
      obstacleShare: 0.06
    },
    ground: { left: 'pavement', right: 'pavement' },
    edge: { left: 'none', right: 'none' },
    scenery: {
      back: [
        { type: 'tower', weight: 5 },
        { type: 'apartment', weight: 1 },
        { type: 'shop', weight: 1 },
        { type: 'none', weight: 2 }
      ],
      front: [
        { type: 'palm', weight: 2 },
        { type: 'none', weight: 6 }
      ],
      streetlightEvery: 3,
      signalEvery: 0,
      billboardEvery: 11
    },
    landmarks: ['flyover', 'iskcon', 'corporateTower'],
    landmarkSpacing: 460,
    backdrop: 'modern',
    palette: {
      ground: '#8b8578',
      footpath: '#a5a096',
      buildings: ['#7fa7c9', '#9fb4c4', '#5f86ad', '#b8c6cf', '#6d8ea6', '#8aa0b3'],
      accent: '#00b4d8',
      haze: '#d8d2c4'
    },
    signs: ['એસ.જી. હાઇવે', 'હોટેલ', 'શોરૂમ', 'બેંક', 'મોલ', 'અમદાવાદ', 'કાફે', 'ઓફિસ']
  });
})(typeof window !== 'undefined' ? window : globalThis);
