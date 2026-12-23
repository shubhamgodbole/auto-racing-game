(function (root) {
  'use strict';
  root.AAR.locations.register({
    id: 'science-city',
    name: 'Science City',
    gujarati: 'સાયન્સ સિટી',
    tagline: 'Futuristic wide-open roads',
    description: 'Modern infrastructure, wide landscaped roads, the giant globe and the space pavilion.',
    difficulty: 1,
    trafficLevel: 1,
    timeOfDay: 'day',
    seed: 83,
    map: { x: 0.27, y: 0.13 },
    road: { lanes: 4, width: 15, curviness: 0.32, hills: 0.25, divider: true, oncoming: false, surface: '#393b42', footpath: 3 },
    traffic: {
      density: 0.35,
      speedRange: [10, 17],
      mix: { car: 5, bus: 1, scooter: 2, bike: 2, auto: 2 },
      obstacles: { cone: 1 },
      obstacleShare: 0.04
    },
    ground: { left: 'grass', right: 'grass' },
    edge: { left: 'none', right: 'none' },
    scenery: {
      back: [
        { type: 'park', weight: 3 },
        { type: 'tower', weight: 2 },
        { type: 'wall', weight: 2 },
        { type: 'none', weight: 2 }
      ],
      front: [
        { type: 'palm', weight: 4 },
        { type: 'tree', weight: 2 },
        { type: 'pedestrian', weight: 1 },
        { type: 'none', weight: 3 }
      ],
      streetlightEvery: 3,
      signalEvery: 34,
      billboardEvery: 19
    },
    landmarks: ['scienceDome', 'rocket'],
    landmarkSpacing: 400,
    backdrop: 'green',
    palette: {
      ground: '#86867c',
      grass: '#5aa046',
      footpath: '#b5b3aa',
      buildings: ['#dfe7ee', '#a9c4d8', '#c4d4de', '#8fb3c9', '#e9edf0', '#9fbfd0'],
      accent: '#00c2a8',
      haze: '#d6ecf2'
    },
    signs: ['સાયન્સ સિટી', 'અમદાવાદ', 'કાફે', 'આઇસ્ક્રીમ', 'હોટેલ']
  });
})(typeof window !== 'undefined' ? window : globalThis);
