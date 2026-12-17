'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./logic.js');
const P = require('./progress.js');

const keysOf = (items) => items.map((i) => i.key);
const at = (level, extra = {}) => ({ ...P.newProgress(), level, ...extra });
const learnNewest = (path, progress) => {
  for (const { key } of P.newestItems(path, progress)) progress.streaks[key] = P.STREAK_TO_LEARN;
};
const eachLevel = (fn) => {
  for (const path of P.PATH_IDS) P.PATHS[path].levels.forEach((_, i) => fn(path, i + 1));
};

test('the paths cover all 43 symbols and all 54 facts, each exactly once', () => {
  const all = (path) => keysOf(P.PATHS[path].levels.flatMap((l) => l.items));
  assert.equal(P.PATHS.symbols.levels.length, 11);
  assert.equal(all('symbols').length, 43);
  assert.equal(new Set(all('symbols')).size, 43);
  assert.deepEqual(P.PATHS.table.levels.map((l) => l.items.length), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  assert.equal(new Set(all('table')).size, 54);
});

test('on every level questions are valid and return after at least two others', () => {
  eachLevel((path, level) => {
    const progress = at(level);
    const unlocked = keysOf(P.unlockedItems(path, progress));
    const picker = P.createPathPicker(path, () => progress);
    let recent = [];
    for (let i = 0; i < 1500; i++) {
      const q = picker.next();
      assert.ok(unlocked.includes(q.key));
      assert.ok(!recent.includes(q.key), `${path} ${level}`);
      assert.equal(new Set(q.answers).size, 4);
      assert.ok(q.answers.includes(q.correct));
      if (path === 'symbols') {
        assert.ok(q.answers.every((s) => unlocked.includes(s) && /\d/.test(s) === /\d/.test(q.symbol)));
        assert.ok(!q.answers.includes(L.SOUND_ALIKE[q.symbol]));
      }
      picker.record(q.key, i % 4 !== 0);
      recent = [q.key, ...recent].slice(0, 2);
    }
  });
});

test('a missed question returns after exactly two others', () => {
  for (let i = 0; i < 300; i++) {
    const progress = at(1 + (i % 9));
    const picker = P.createPathPicker(i % 2 ? 'table' : 'symbols', () => progress);
    const missed = picker.next().key;
    picker.record(missed, false);
    assert.equal([picker.next(), picker.next(), picker.next()].map((q) => q.key).indexOf(missed), 2);
  }
});

test('about 70% of questions come from the newest level', () => {
  const progress = at(6);
  const newest = keysOf(P.newestItems('symbols', progress));
  const picker = P.createPathPicker('symbols', () => progress);
  let hits = 0;
  for (let i = 0; i < 10000; i++) if (newest.includes(picker.next().key)) hits++;
  assert.ok(hits > 6500 && hits < 7500, String(hits));
});

test('an item is learned after five in a row; a mistake takes back two', () => {
  const p = P.newProgress();
  const answers = [true, true, true, true, false, true, true, true];
  assert.deepEqual(answers.map((ok) => P.recordAnswer(p, 'A', ok)), [false, false, false, false, false, false, false, true]);
  P.recordAnswer(p, 'E', false);
  assert.equal(p.streaks.E, 0);
});

test('a learned item stays learned, but a mistake brings it back more often', () => {
  const p = at(1, { streaks: { A: 5 } });
  assert.equal(P.recordAnswer(p, 'A', false), false);
  assert.ok(P.isLearned(p, 'A'));
  assert.equal(p.weights.A, 4);
  assert.equal(P.recordAnswer(p, 'A', true), false);
  for (let i = 0; i < 9; i++) P.recordAnswer(p, 'A', false);
  assert.equal(p.weights.A, 10);
});

test('only the newest level decides about the map, and its treasure unlocks the next level', () => {
  const p = at(3);
  assert.ok(!P.earnsMap('table', p));
  P.openTreasure('table', p);
  assert.equal(p.level, 3);
  learnNewest('table', p);
  assert.ok(P.earnsMap('table', p));
  p.map = true;
  assert.ok(!P.earnsMap('table', p));
  P.openTreasure('table', p);
  assert.deepEqual([p.level, p.map, p.crown], [4, false, false]);
});

test('the last treasure is a crown, given once', () => {
  const p = at(9);
  learnNewest('table', p);
  assert.ok(P.earnsMap('table', p));
  p.map = true;
  P.openTreasure('table', p);
  assert.deepEqual([p.level, p.map, p.crown], [9, false, true]);
  assert.ok(!P.earnsMap('table', p));
});

test('a parent moving the level back resets learning from there on; moving forward keeps it', () => {
  const p = at(3, { introduced: 3, map: true, streaks: { A: 5, 1: 5, U: 5 } });
  P.setLevel('symbols', p, 2);
  assert.deepEqual([p.level, p.introduced, p.map, p.streaks], [2, 1, false, { A: 5 }]);
  P.setLevel('symbols', p, 6);
  assert.deepEqual([p.level, p.introduced, p.streaks], [6, 1, { A: 5 }]);
});

test('old saves become Robert and Edzio at level 1 with their difficult questions', () => {
  const [robert, edzio] = P.profilesFromOldSave({ players: [{ weights: { '6x7': 8, A: 3, junk: 5 } }, { weights: { B: 4, C: 99 } }] });
  assert.deepEqual([robert.name, robert.paths.table.level, robert.paths.table.weights, robert.paths.symbols.weights], ['Robert', 1, { '6x7': 8 }, { A: 3 }]);
  assert.deepEqual([edzio.name, edzio.paths.symbols.weights], ['Edzio', { B: 4 }]);
  assert.deepEqual(P.profilesFromOldSave({ weights: { '2x3': 2 } })[0].paths.table.weights, { '2x3': 2 });
});

test('an exported file can be imported unchanged; anything else is refused', () => {
  const profiles = P.defaultProfiles();
  Object.assign(profiles[0].paths.table, { level: 4, introduced: 4, map: true, streaks: { '2x2': 5 }, weights: { '2x3': 7 } });
  assert.deepEqual(P.importFile(P.exportFile(profiles, new Date())), profiles);
  for (const bad of ['', '{', 'null', '[]', '{"app":"other","profiles":[]}', '{"app":"potworna-tabliczka","profiles":[null,{"id":"x"}]}']) assert.equal(P.importFile(bad), null);
});

test('damaged profile data is brought back to valid values', () => {
  const [p, ...rest] = P.readProfiles([
    { id: 'x', name: '  Ala  ', knight: '<b>', path: '?', paths: { table: { level: 99, introduced: -3, map: 1, streaks: { '2x2': 50, '2x3': 3 }, weights: 7 } } },
    { id: 'x', name: 'Duplicate' },
  ]);
  assert.equal(rest.length, 0);
  assert.deepEqual([p.name, p.knight, p.path], ['Ala', 'robert', 'symbols']);
  assert.deepEqual(p.paths.table, { level: 9, introduced: 0, map: false, crown: false, streaks: { '2x3': 3 }, weights: {} });
  assert.deepEqual(p.paths.symbols, P.newProgress());
});
