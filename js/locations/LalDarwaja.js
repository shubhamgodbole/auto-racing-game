(function (root) {
  'use strict';
  root.AAR.locations.register({
    id: 'lal-darwaja',
    name: 'Lal Darwaja',
    gujarati: 'લાલ દરવાજા',
    tagline: 'Bus terminus bedlam',
    description: 'Busy commercial streets, traditional markets, AMTS buses everywhere and heavy two-way traffic.',
    difficulty: 3,
    trafficLevel: 5,
    timeOfDay: 'day',
    seed: 79,
    map: { x: 0.775, y: 0.6 },
    road: { lanes: 4, width: 13, curviness: 0.3, hills: 0, divider: false, oncoming: true, surface: '#413d3a', footpath: 2.8 },
    traffic: {
      density: 0.9,
      speedRange: [6, 12],
      mix: { bus: 4, auto: 5, bike: 4, scooter: 4, car: 2 },
      obstacles: { cow: 2, barrier: 1, cone: 1 },
      obstacleShare: 0.1
    },
    ground: { left: 'pavement', right: 'pavement' },
    edge: { left: 'none', right: 'none' },
    scenery: {
      back: [
        { type: 'shop', weight: 6 },
        { type: 'oldHouse', weight: 3 }
      ],
      front: [
        { type: 'stall', weight: 3 },
        { type: 'pedestrian', weight: 5 },
        { type: 'none', weight: 2 }
      ],
      streetlightEvery: 4,
      signalEvery: 22,
      billboardEvery: 23
    },
    landmarks: ['teenDarwaza', 'sidiSaiyyed'],
    landmarkSpacing: 380,
    backdrop: 'old',
    palette: {
      ground: '#7a6f62',
      footpath: '#a4978a',
      buildings: ['#d6b889', '#c48f63', '#e3cfa6', '#b97a5a', '#cdb79a', '#a5876f'],
      accent: '#d62828',
      haze: '#d9b98f'
    },
    signs: ['લાલ દરવાજા', 'કાપડ બજાર', 'કિરાણા સ્ટોર', 'મેડિકલ સ્ટોર', 'બુક સ્ટોલ', 'પાન પાર્લર', 'ચા', 'ફાફડા જલેબી', 'મીઠાઈ']
  });
})(typeof window !== 'undefined' ? window : globalThis);
