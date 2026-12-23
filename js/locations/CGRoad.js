(function (root) {
  'use strict';
  root.AAR.locations.register({
    id: 'cg-road',
    name: 'CG Road',
    gujarati: 'સી.જી. રોડ',
    tagline: 'Neon shopping boulevard',
    description: 'Modern commercial streets, glowing showrooms, busy evening traffic and nightlife.',
    difficulty: 2,
    trafficLevel: 3,
    timeOfDay: 'night',
    seed: 11,
    map: { x: 0.63, y: 0.56 },
    road: { lanes: 4, width: 14, curviness: 0.25, hills: 0.05, divider: true, oncoming: false, surface: '#34343c', footpath: 3.2 },
    traffic: {
      density: 0.6,
      speedRange: [9, 16],
      mix: { car: 5, bike: 4, scooter: 4, auto: 3, bus: 1 },
      obstacles: { cone: 2, barrier: 1 },
      obstacleShare: 0.08
    },
    ground: { left: 'pavement', right: 'pavement' },
    edge: { left: 'none', right: 'none' },
    scenery: {
      back: [
        { type: 'shop', weight: 5 },
        { type: 'tower', weight: 3 },
        { type: 'apartment', weight: 1 }
      ],
      front: [
        { type: 'tree', weight: 2 },
        { type: 'pedestrian', weight: 3 },
        { type: 'stall', weight: 1 },
        { type: 'none', weight: 3 }
      ],
      streetlightEvery: 3,
      signalEvery: 26,
      billboardEvery: 17
    },
    landmarks: ['mall', 'corporateTower'],
    landmarkSpacing: 420,
    backdrop: 'modern',
    palette: {
      ground: '#55555c',
      footpath: '#8f8a86',
      buildings: ['#2f3a55', '#3f4a66', '#59506b', '#444b52', '#6a5a4f', '#38506a'],
      accent: '#ff3d7f',
      neon: ['#ff3d7f', '#3df5ff', '#ffe14d', '#9d6bff', '#5dff9b'],
      haze: '#2a1f4a'
    },
    signs: ['જ્વેલર્સ', 'સાડી સેન્ટર', 'મોબાઇલ શોપ', 'આઇસ્ક્રીમ', 'સી.જી. રોડ', 'કાફે', 'ફેશન હાઉસ', 'બેંક']
  });
})(typeof window !== 'undefined' ? window : globalThis);
