(function (root) {
  'use strict';
  root.AAR.locations.register({
    id: 'ellis-bridge',
    name: 'Ellis Bridge',
    gujarati: 'એલિસ બ્રિજ',
    tagline: 'Steel arches over the Sabarmati',
    description: 'Iconic arched bridge crossing with two-way traffic and the glittering city skyline.',
    difficulty: 2,
    trafficLevel: 3,
    timeOfDay: 'night',
    seed: 97,
    map: { x: 0.715, y: 0.69 },
    road: { lanes: 4, width: 12.4, curviness: 0.08, hills: 0.35, divider: false, oncoming: true, surface: '#38393f', footpath: 2 },
    traffic: {
      density: 0.6,
      speedRange: [9, 15],
      mix: { car: 4, scooter: 4, bike: 3, auto: 4, bus: 1 },
      obstacles: { cone: 1, barrier: 1 },
      obstacleShare: 0.05
    },
    ground: { left: 'water', right: 'water' },
    edge: { left: 'railing', right: 'railing' },
    scenery: {
      back: [],
      front: [
        { type: 'pedestrian', weight: 1 },
        { type: 'none', weight: 6 }
      ],
      streetlightEvery: 2,
      signalEvery: 0,
      billboardEvery: 0
    },
    landmarks: ['ellisTruss', 'ellisTruss', 'ellisTruss', 'patang', 'ellisTruss', 'ellisTruss'],
    landmarkSpacing: 70,
    backdrop: 'river',
    palette: {
      ground: '#5c5c64',
      water: '#1c4468',
      footpath: '#8e8d92',
      buildings: ['#40506e', '#56607a', '#6a6f85', '#4a5a72'],
      accent: '#f4a261',
      neon: ['#ffd166', '#3df5ff', '#ff6b9d', '#b8ff6b'],
      haze: '#1f2a55'
    },
    signs: ['એલિસ બ્રિજ', 'અમદાવાદ']
  });
})(typeof window !== 'undefined' ? window : globalThis);
