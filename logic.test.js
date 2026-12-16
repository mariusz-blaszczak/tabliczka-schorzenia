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
  const picker = L.createPicker([7]);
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
    const picker = L.createPicker([6, 7]);
    const missed = picker.next().key;
    picker.record(missed, false);
    const keys = [picker.next(), picker.next(), picker.next()].map((q) => q.key);
    assert.equal(keys.indexOf(missed), 2);
  }
});

test('missed facts gain weight and correct answers lower it, within limits', () => {
  const picker = L.createPicker([6]);
  for (let i = 0; i < 10; i++) picker.record('6x7', false);
  assert.equal(picker.weights['6x7'], 10);
  for (let i = 0; i < 20; i++) picker.record('6x7', true);
  assert.equal(picker.weights['6x7'], 1);
});

test('damage: one per hit, double on every third in a row, reset by a mistake', () => {
  let b = L.startBattle(4);
  const damages = [true, true, true, true, false, true].map((ok) => (b = L.applyAnswer(b, ok)).damage);
  assert.deepEqual(damages, [1, 1, 2, 1, 1, 1]);
  assert.equal(b.monsterHp, 4);
  assert.equal(b.playerHp, 4);
  assert.equal(b.streak, 1);
});

test('HP never drops below zero and healing stops at the maximum', () => {
  let b = { ...L.startBattle(0), monsterHp: 1, streak: 2 };
  assert.equal(L.applyAnswer(b, true).monsterHp, 0);
  assert.equal(L.applyAnswer({ ...b, playerHp: 0 }, false).playerHp, 0);
  assert.equal(L.nextBattle({ ...b, playerHp: 4 }).playerHp, 5);
  assert.equal(L.nextBattle({ ...b, playerHp: 1 }).playerHp, 3);
  assert.equal(L.nextBattle(b).monsterHp, 6);
});
