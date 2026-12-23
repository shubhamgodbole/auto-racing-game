(function (root) {
  'use strict';
  root.AAR.locations.register({
    id: 'bopal',
    name: 'Bopal',
    gujarati: 'બોપલ',
    tagline: 'New suburb, unfinished roads',
    description: 'Modern residential roads, apartment societies, construction sites and surprise barricades.',
    difficulty: 2,
    trafficLevel: 2,
    timeOfDay: 'day',
    seed: 101,
    map: { x: 0.1, y: 0.62 },
    road: { lanes: 4, width: 13, curviness: 0.4, hills: 0.15, divider: false, oncoming: true, surface: '#3f3e40', footpath: 2.6 },
    traffic: {
      density: 0.45,
      speedRange: [8, 14],
      mix: { car: 4, scooter: 4, bike: 3, auto: 3, truck: 1 },
      obstacles: { barrier: 4, cone: 3, cow: 2 },
      obstacleShare: 0.2
    },
    ground: { left: 'pavement', right: 'grass' },
    edge: { left: 'none', right: 'none' },
    scenery: {
      back: [
        { type: 'apartment', weight: 6 },
        { type: 'shop', weight: 2 },
        { type: 'wall', weight: 1 },
        { type: 'none', weight: 2 }
      ],
      front: [
        { type: 'tree', weight: 3 },
        { type: 'pedestrian', weight: 2 },
        { type: 'stall', weight: 1 },
        { type: 'none', weight: 3 }
      ],
      streetlightEvery: 4,
      signalEvery: 32,
      billboardEvery: 21
    },
    landmarks: ['societyGate', 'waterTank', 'construction'],
    landmarkSpacing: 360,
    backdrop: 'mixed',
    palette: {
      ground: '#9a8f7c',
      grass: '#6a9a48',
      footpath: '#b0a899',
      buildings: ['#f1e3c8', '#e8c9a3', '#d4dce2', '#f3d7b5', '#c9d6c3', '#e6b8a2'],
      accent: '#2a9d8f',
      haze: '#e6dcc6'
    },
    signs: ['બોપલ', 'કિરાણા સ્ટોર', 'મેડિકલ સ્ટોર', 'ચા', 'પાન પાર્લર', 'નાસ્તા હાઉસ', 'હોટેલ']
  });
})(typeof window !== 'undefined' ? window : globalThis);
