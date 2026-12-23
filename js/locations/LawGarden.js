(function (root) {
  'use strict';
  root.AAR.locations.register({
    id: 'law-garden',
    name: 'Law Garden',
    gujarati: 'લો ગાર્ડન',
    tagline: 'Chaniya choli evening market',
    description: 'Garden-side shopping street lined with colourful traditional Gujarati clothing stalls.',
    difficulty: 2,
    trafficLevel: 3,
    timeOfDay: 'evening',
    seed: 37,
    map: { x: 0.58, y: 0.71 },
    road: { lanes: 4, width: 12.8, curviness: 0.3, hills: 0.04, divider: false, oncoming: true, surface: '#3c3a3d', footpath: 3.4 },
    traffic: {
      density: 0.55,
      speedRange: [7, 13],
      mix: { scooter: 5, bike: 4, auto: 4, car: 3 },
      obstacles: { cone: 2, cow: 1 },
      obstacleShare: 0.1
    },
    ground: { left: 'grass', right: 'pavement' },
    edge: { left: 'none', right: 'none' },
    scenery: {
      back: [
        { type: 'park', weight: 5, side: 'left' },
        { type: 'wall', weight: 2, side: 'left' },
        { type: 'shop', weight: 5, side: 'right' },
        { type: 'apartment', weight: 2, side: 'right' }
      ],
      front: [
        { type: 'stall', weight: 5 },
        { type: 'tree', weight: 3 },
        { type: 'pedestrian', weight: 4 },
        { type: 'bench', weight: 1, side: 'left' },
        { type: 'none', weight: 1 }
      ],
      streetlightEvery: 3,
      signalEvery: 30,
      billboardEvery: 0
    },
    landmarks: ['choliMarket', 'gardenGate'],
    landmarkSpacing: 380,
    backdrop: 'green',
    palette: {
      ground: '#6d665c',
      grass: '#4c8a3a',
      footpath: '#a39a8b',
      buildings: ['#e0b98a', '#d98f6b', '#c9c2a3', '#b7866b', '#e6d2a8', '#c77f88'],
      accent: '#e63973',
      neon: ['#ff4d8d', '#ffd23d', '#3dd6ff', '#ff8a3d'],
      haze: '#c9785a'
    },
    signs: ['ચણિયા ચોળી', 'બાંધણી', 'લો ગાર્ડન', 'પાવભાજી', 'દાબેલી', 'નાસ્તા હાઉસ', 'આઇસ્ક્રીમ', 'સાડી સેન્ટર']
  });
})(typeof window !== 'undefined' ? window : globalThis);
