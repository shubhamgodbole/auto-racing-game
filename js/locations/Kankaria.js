(function (root) {
  'use strict';
  root.AAR.locations.register({
    id: 'kankaria',
    name: 'Kankaria Lake',
    gujarati: 'કાંકરિયા',
    tagline: 'Carnival loop around the lake',
    description: 'Curving lakeside road with landscaped gardens, the carnival wheel and a tethered balloon.',
    difficulty: 1,
    trafficLevel: 2,
    timeOfDay: 'day',
    seed: 67,
    map: { x: 0.89, y: 0.85 },
    road: { lanes: 4, width: 13, curviness: 0.6, hills: 0.05, divider: true, oncoming: false, surface: '#3e3f43', footpath: 3.6 },
    traffic: {
      density: 0.45,
      speedRange: [7, 13],
      mix: { scooter: 4, bike: 3, car: 3, auto: 3 },
      obstacles: { cone: 2, cow: 1 },
      obstacleShare: 0.06
    },
    ground: { left: 'grass', right: 'water' },
    edge: { left: 'none', right: 'railing' },
    scenery: {
      back: [
        { type: 'park', weight: 5, side: 'left' },
        { type: 'shop', weight: 2, side: 'left' },
        { type: 'wall', weight: 2, side: 'left' }
      ],
      front: [
        { type: 'tree', weight: 4, side: 'left' },
        { type: 'stall', weight: 2, side: 'left' },
        { type: 'pedestrian', weight: 3 },
        { type: 'bench', weight: 2, side: 'right' },
        { type: 'none', weight: 3 }
      ],
      streetlightEvery: 3,
      signalEvery: 0,
      billboardEvery: 0
    },
    landmarks: ['kankariaGate', 'kankariaWheel', 'balloon'],
    landmarkSpacing: 340,
    backdrop: 'green',
    palette: {
      ground: '#7c776b',
      grass: '#4f9a3d',
      water: '#2f88a8',
      footpath: '#b8ae9d',
      buildings: ['#f0d9a8', '#e2a76f', '#d7c3a1', '#c98b6b', '#e8c9b0', '#b9d0c0'],
      accent: '#ff4f9a',
      haze: '#cfe8d8'
    },
    signs: ['કાંકરિયા', 'આઇસ્ક્રીમ', 'પતંગ', 'નાસ્તા હાઉસ', 'કુલ્ફી', 'ચા', 'દાબેલી']
  });
})(typeof window !== 'undefined' ? window : globalThis);
