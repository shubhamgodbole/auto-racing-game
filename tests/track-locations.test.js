'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const AAR = load();

const EXPECTED = [
  'cg-road', 'manek-chowk', 'law-garden', 'sg-highway', 'riverfront',
  'kankaria', 'lal-darwaja', 'science-city', 'ellis-bridge', 'bopal'
];

test('all ten Ahmedabad locations are registered', () => {
  const ids = AAR.locations.all().map((l) => l.id);
  assert.deepEqual(ids.slice().sort(), EXPECTED.slice().sort());
});

test('every location is complete and refers only to known scenery, vehicles and landmarks', () => {
  AAR.locations.all().forEach((loc) => {
    assert.ok(loc.name && loc.description && loc.gujarati, loc.id + ' text');
    assert.ok([1, 2, 3].includes(loc.difficulty), loc.id + ' difficulty');
    assert.ok(['day', 'evening', 'night'].includes(loc.timeOfDay), loc.id + ' time');
    assert.ok(loc.road.lanes >= 2 && loc.road.width / loc.road.lanes >= 3, loc.id + ' lane width');
    assert.ok(loc.map.x >= 0 && loc.map.x <= 1 && loc.map.y >= 0 && loc.map.y <= 1);
    Object.keys(loc.traffic.mix).concat(Object.keys(loc.traffic.obstacles || {})).forEach((k) => {
      assert.ok(AAR.VehicleKinds[k], loc.id + ' unknown vehicle ' + k);
    });
    loc.scenery.back.concat(loc.scenery.front).forEach((r) => {
      assert.ok(r.type === 'none' || AAR.Scenery[r.type], loc.id + ' unknown scenery ' + r.type);
    });
    assert.ok(loc.landmarks.length > 0, loc.id + ' has landmarks');
    loc.landmarks.forEach((id) => assert.ok(AAR.Landmarks[id], loc.id + ' unknown landmark ' + id));
    const theme = AAR.locations.theme(loc);
    assert.equal(theme.time, loc.timeOfDay);
    assert.match(theme.lit('#ff0000'), /^#[0-9a-f]{6}$/);
  });
});

test('time of day can be overridden', () => {
  const loc = AAR.locations.get('sg-highway');
  assert.equal(AAR.locations.theme(loc, 'night').time, 'night');
  assert.equal(AAR.locations.theme(loc, 'nonsense').time, 'day');
});

test('the track is deterministic for a location', () => {
  const loc = AAR.locations.get('kankaria');
  const a = AAR.Track.create(loc), b = AAR.Track.create(loc);
  for (let z = 0; z < 3000; z += 37) {
    assert.equal(a.centerX(z), b.centerX(z));
    assert.equal(a.height(z), b.height(z));
  }
  assert.deepEqual(a.scenery(42), b.scenery(42));
  assert.strictEqual(a.scenery(42), a.scenery(42), 'slots are cached');
});

test('the start of every road is straight and flat', () => {
  AAR.locations.all().forEach((loc) => {
    const t = AAR.Track.create(loc);
    assert.equal(t.centerX(0), 0);
    assert.equal(t.centerX(30), 0);
    assert.equal(t.height(20), 0);
  });
});

test('locations produce different roads, not just different names', () => {
  const tracks = AAR.locations.all().map((l) => AAR.Track.create(l));
  const signatures = tracks.map((t) => [
    t.lanes, t.width, t.oncoming,
    t.centerX(700).toFixed(2), t.height(700).toFixed(2),
    t.scenery(40).map((i) => i.type + (i.id || '')).join(',')
  ].join('|'));
  assert.equal(new Set(signatures).size, tracks.length);

  const kankaria = AAR.Track.create(AAR.locations.get('kankaria'));
  const ellis = AAR.Track.create(AAR.locations.get('ellis-bridge'));
  let bendK = 0, bendE = 0;
  for (let z = 300; z < 3000; z += 10) {
    bendK = Math.max(bendK, Math.abs(kankaria.slope(z)));
    bendE = Math.max(bendE, Math.abs(ellis.slope(z)));
  }
  assert.ok(bendK > bendE * 3, 'the lake loop bends far more than the bridge');
});

test('lanes, directions and lane lookup are consistent', () => {
  AAR.locations.all().forEach((loc) => {
    const t = AAR.Track.create(loc);
    for (let i = 0; i < t.lanes; i++) {
      assert.equal(t.laneAt(t.laneCenter(i)), i);
      assert.equal(t.laneDir(i), loc.road.oncoming && i >= t.lanes / 2 ? -1 : 1);
    }
    assert.ok(t.lanesFor(1).length >= 1);
    assert.equal(t.laneDir(0), 1, 'the left lane always travels with the player');
  });
});

test('scenery stays off the carriageway and landmarks appear where expected', () => {
  AAR.locations.all().forEach((loc) => {
    const t = AAR.Track.create(loc);
    const seen = new Set();
    for (let i = 0; i < 400; i++) {
      t.scenery(i).forEach((item) => {
        if (item.type === 'landmark') {
          seen.add(item.id);
          if (item.over) { assert.equal(item.x, 0); return; }
        }
        assert.ok(Math.abs(item.x) >= t.halfWidth, loc.id + ' ' + item.type + ' is on the road');
        assert.ok(item.h > 0 && Number.isFinite(item.z));
      });
    }
    loc.landmarks.forEach((id) => assert.ok(seen.has(id), loc.id + ' never shows ' + id));
  });
});

test('water sides have no buildings', () => {
  const t = AAR.Track.create(AAR.locations.get('riverfront'));
  for (let i = 0; i < 300; i++) {
    t.scenery(i).forEach((item) => {
      if (item.side === -1 && AAR.Scenery[item.type]) {
        assert.equal(AAR.Scenery[item.type].layer, 'front', 'only footpath items on the river side');
      }
    });
  }
});
