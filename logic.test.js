'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./logic.js');

const eachFact = (fn) => {
  for (let x = 1; x <= 10; x++) for (let y = 1; y <= 10; y++) fn(x, y);
};

test('every fact has four distinct positive answers including the product', () => {
  eachFact((x, y) => {
    for (let i = 0; i < 20; i++) {
      const answers = L.makeAnswers(x, y);
      assert.equal(answers.length, 4);
      assert.equal(new Set(answers).size, 4, `${x}x${y}: ${answers}`);
      assert.equal(answers.filter((n) => n === x * y).length, 1);
      assert.ok(answers.every((n) => n > 0));
    }
  });
});

test('the correct answer appears in every position', () => {
  const seen = new Set();
  for (let i = 0; i < 300; i++) seen.add(L.makeAnswers(6, 7).indexOf(42));
  assert.equal(seen.size, 4);
});

test('every step of every hint is arithmetically correct', () => {
  eachFact((x, y) => {
    const steps = L.makeHint(x, y).split(' = ');
    assert.equal(steps[0], `${x} × ${y}`);
    for (const step of steps) {
      const js = step.replaceAll('×', '*').replaceAll(':', '/').replaceAll('−', '-');
      assert.match(js, /^[\d\s*/+-]+$/);
      assert.equal(Function(`return ${js}`)(), x * y, step);
    }
  });
});

test('questions never repeat immediately and stay within the chosen table', () => {
  const picker = L.createTablePicker([7]);
  let last = null;
  for (let i = 0; i < 1000; i++) {
    const q = picker.next();
    assert.notEqual(q.key, last);
    assert.ok(q.x === 7 || q.y === 7);
    picker.record(q.key, i % 3 !== 0);
    last = q.key;
  }
});

test('a missed fact returns after exactly two other questions', () => {
  for (let i = 0; i < 200; i++) {
    const picker = L.createTablePicker([6, 7]);
    const missed = picker.next().key;
    picker.record(missed, false);
    const keys = [picker.next(), picker.next(), picker.next()].map((q) => q.key);
    assert.equal(keys.indexOf(missed), 2);
  }
});

test('missed facts gain weight and correct answers lower it, within limits', () => {
  const picker = L.createTablePicker([6]);
  for (let i = 0; i < 10; i++) picker.record('6x7', false);
  assert.equal(picker.weights['6x7'], 10);
  for (let i = 0; i < 20; i++) picker.record('6x7', true);
  assert.equal(picker.weights['6x7'], 1);
});

const ALL_SYMBOLS = Object.values(L.SYMBOL_GROUPS).flat();

test('the symbol set has 32 Polish letters and the numbers 0-10', () => {
  assert.equal(ALL_SYMBOLS.length, 43);
  assert.equal(new Set(ALL_SYMBOLS).size, 43);
});

test('symbol questions have four distinct answers from the chosen range, never a sound-alike', () => {
  for (const range of [ALL_SYMBOLS, ['A', 'U', 'Ó', 'B', 'C'], ['1', '2', '3', '10']]) {
    const picker = L.createSymbolPicker(range);
    let last = null;
    for (let i = 0; i < 2000; i++) {
      const q = picker.next();
      assert.equal(q.answers.length, 4);
      assert.equal(new Set(q.answers).size, 4);
      assert.ok(q.answers.includes(q.symbol) && q.correct === q.symbol);
      assert.ok(q.answers.every((s) => range.includes(s)));
      assert.ok(!q.answers.includes(L.SOUND_ALIKE[q.symbol]));
      assert.notEqual(q.key, last);
      picker.record(q.key, i % 4 !== 0);
      last = q.key;
    }
  }
});

test('a symbol range is playable only when every symbol has three safe wrong answers', () => {
  assert.equal(L.canPlaySymbols(['A', 'B', 'C']), false);
  assert.equal(L.canPlaySymbols(['A', 'B', 'C', 'D']), true);
  assert.equal(L.canPlaySymbols(['A', 'B', 'U', 'Ó']), false);
  assert.equal(L.canPlaySymbols(['A', 'B', 'C', 'U', 'Ó']), true);
});

test('damage: one per hit, double on every third in a row, reset by a mistake', () => {
  let b = L.startBattle(4);
  const damages = [true, true, true, true, false, true].map((ok) => (b = L.applyAnswer(b, ok)).damage);
  assert.deepEqual(damages, [1, 1, 2, 1, 1, 1]);
  assert.equal(b.monsterHp, 4);
  assert.deepEqual(b.players[0], { hp: 4, streak: 1, rescue: 0 });
});

test('one player: HP stays within limits, healing after a win, restart with full HP', () => {
  const b = { ...L.startBattle(0, [1]), monsterHp: 1 };
  assert.equal(L.applyAnswer(b, true).monsterHp, 0);
  const lost = L.applyAnswer(b, false);
  assert.equal(L.applyAnswer(lost, false).players[0].hp, 0);
  assert.ok(L.isLost(lost));
  assert.equal(L.restartBattle(lost).players[0].hp, 5);
  assert.equal(L.nextBattle(b).players[0].hp, 3);
  assert.equal(L.nextBattle(L.startBattle(0, [4])).players[0].hp, 5);
  assert.equal(L.nextBattle(b).monsterHp, 6);
  assert.equal(L.passTurn(b).turn, 0);
});

test('two players: tougher monsters, alternating turns, separate HP and streaks', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((m) => L.startBattle(m, [5, 5]).monsterHp), [8, 9, 11, 12, 15]);
  let b = L.startBattle(0, [5, 5]);
  b = L.passTurn(L.applyAnswer(b, true));
  assert.equal(b.turn, 1);
  b = L.passTurn(L.applyAnswer(b, false));
  assert.equal(b.turn, 0);
  assert.deepEqual(b.players.map((p) => [p.hp, p.streak]), [[5, 1], [4, 0]]);
});

test('a fallen player skips turns and returns after three correct answers', () => {
  let b = { ...L.startBattle(4, [5, 1]), turn: 1 };
  b = L.applyAnswer(b, false);
  assert.ok(!L.isLost(b));
  b = L.passTurn(b);
  for (const [correct, revived] of [[true, null], [false, null], [true, null], [true, 1]]) {
    assert.equal(b.turn, 0);
    b = L.applyAnswer(b, correct);
    assert.equal(b.revived, revived);
    b = L.passTurn(b);
  }
  assert.equal(b.players[1].hp, 2);
  assert.equal(b.turn, 1);
});

test('the battle is lost only when both players have fallen', () => {
  let b = L.startBattle(0, [1, 1]);
  b = L.passTurn(L.applyAnswer(b, false));
  assert.ok(!L.isLost(b));
  b = L.applyAnswer(b, false);
  assert.ok(L.isLost(b));
  assert.deepEqual(L.nextBattle(b).players.map((p) => p.hp), [2, 2]);
});
