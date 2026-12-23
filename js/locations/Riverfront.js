(function (root) {
  'use strict';
  root.AAR.locations.register({
    id: 'riverfront',
    name: 'Sabarmati Riverfront',
    gujarati: 'રિવરફ્રન્ટ',
    tagline: 'Sunset cruise by the river',
    description: 'Sweeping promenade road beside the Sabarmati with river views, parks and the Atal Bridge.',
    difficulty: 1,
    trafficLevel: 2,
    timeOfDay: 'evening',
    seed: 53,
    map: { x: 0.735, y: 0.46 },
    road: { lanes: 4, width: 14, curviness: 0.35, hills: 0.08, divider: true, oncoming: false, surface: '#3d3e44', footpath: 4 },
    traffic: {
      density: 0.4,
      speedRange: [9, 15],
      mix: { car: 5, scooter: 3, bike: 3, auto: 2 },
      obstacles: { cone: 1 },
      obstacleShare: 0.04
    },
    ground: { left: 'water', right: 'grass' },
    edge: { left: 'railing', right: 'none' },
    scenery: {
      back: [
        { type: 'park', weight: 4, side: 'right' },
        { type: 'apartment', weight: 2, side: 'right' },
        { type: 'tower', weight: 2, side: 'right' },
        { type: 'wall', weight: 1, side: 'right' }
      ],
      front: [
        { type: 'bench', weight: 2, side: 'left' },
        { type: 'pedestrian', weight: 3, side: 'left' },
        { type: 'none', weight: 3, side: 'left' },
        { type: 'tree', weight: 3, side: 'right' },
        { type: 'palm', weight: 3, side: 'right' },
        { type: 'none', weight: 2, side: 'right' }
      ],
      streetlightEvery: 3,
      signalEvery: 0,
      billboardEvery: 0
    },
    landmarks: ['atalBridge', 'gandhiAshram'],
    landmarkSpacing: 440,
    backdrop: 'river',
    palette: {
      ground: '#7f7a6e',
      grass: '#55913f',
      water: '#3f7fa6',
      footpath: '#b3aca0',
      buildings: ['#d9cdb8', '#b9c6d2', '#c8b79e', '#9fb2c2', '#e3d9c6', '#a9b7a0'],
      accent: '#ff7b54',
      haze: '#e8a37a'
    },
    signs: ['રિવરફ્રન્ટ', 'કાફે', 'આઇસ્ક્રીમ', 'પતંગ', 'અમદાવાદ', 'ચા']
  });
})(typeof window !== 'undefined' ? window : globalThis);
