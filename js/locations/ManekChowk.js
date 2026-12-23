(function (root) {
  'use strict';
  root.AAR.locations.register({
    id: 'manek-chowk',
    name: 'Manek Chowk',
    gujarati: 'માણેક ચોક',
    tagline: 'Old-city night food market',
    description: 'Narrow traditional market lanes, food stalls, crowds, cows and two-way chaos.',
    difficulty: 3,
    trafficLevel: 5,
    timeOfDay: 'night',
    seed: 23,
    map: { x: 0.81, y: 0.66 },
    road: { lanes: 2, width: 8.6, curviness: 0.45, hills: 0, divider: false, oncoming: true, surface: '#403a36', footpath: 2.2 },
    traffic: {
      density: 0.62,
      speedRange: [5, 10],
      mix: { bike: 5, scooter: 5, auto: 4, car: 1 },
      obstacles: { cow: 3, cone: 1 },
      obstacleShare: 0.16
    },
    ground: { left: 'pavement', right: 'pavement' },
    edge: { left: 'none', right: 'none' },
    scenery: {
      back: [
        { type: 'oldHouse', weight: 6 },
        { type: 'shop', weight: 4 }
      ],
      front: [
        { type: 'stall', weight: 6 },
        { type: 'pedestrian', weight: 5 },
        { type: 'none', weight: 1 }
      ],
      streetlightEvery: 4,
      signalEvery: 0,
      billboardEvery: 0
    },
    landmarks: ['teenDarwaza', 'jamaMasjid'],
    landmarkSpacing: 360,
    backdrop: 'old',
    palette: {
      ground: '#5a4f45',
      footpath: '#8a7a68',
      buildings: ['#c8a46e', '#b5805a', '#d9c08c', '#a8674c', '#cfae86', '#8f6e58'],
      accent: '#ffb703',
      neon: ['#ffcf4d', '#ff7a3d', '#ff4d6d', '#5dff9b'],
      haze: '#4a2f1c'
    },
    signs: ['ભજીયા', 'પાવભાજી', 'કુલ્ફી', 'ઢોસા', 'સોના ચાંદી', 'સેન્ડવિચ', 'ગાંઠિયા', 'માણેક ચોક', 'ચા', 'ફરસાણ']
  });
})(typeof window !== 'undefined' ? window : globalThis);
