/*
 * Scoring rules, kept in one place so every source of points is consistent.
 */
(function (root) {
  'use strict';

  var AAR = root.AAR = root.AAR || {};

  /** Add points, scaled by the active multiplier and the difficulty. */
  function add(state, points, diff) {
    state.score += points * state.multiplier * (diff ? diff.score : 1);
  }

  /** One point per metre driven forwards. */
  function addDistance(state, meters, diff) {
    if (meters > 0) add(state, meters, diff);
  }

  /** Bonus for reaching a checkpoint; grows with each stage. */
  function checkpointBonus(level) { return 400 + 100 * level; }

  /** Final numbers for the game-over screen and the leaderboard. */
  function summary(state, location) {
    return {
      score: Math.floor(state.score),
      distance: Math.floor(state.distance),
      maxSpeed: Math.round(state.maxSpeed * 3.6),
      coins: state.coins,
      time: state.time,
      level: state.level,
      nearMisses: state.nearMisses,
      crashes: state.crashes,
      reason: state.gameOverReason,
      locationId: location ? location.id : state.locationId,
      locationName: location ? location.name : '',
      difficulty: state.difficulty
    };
  }

  AAR.Scoring = { add: add, addDistance: addDistance, checkpointBonus: checkpointBonus, summary: summary };
})(typeof window !== 'undefined' ? window : globalThis);
