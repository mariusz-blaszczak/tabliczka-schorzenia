// Pure game rules. No DOM access, so the same file runs in the browser and in Node tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Logic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PLAYER_HP = 5;
  const HEAL_AFTER_WIN = 2;
  const STREAK_FOR_DOUBLE = 3;
  const MONSTER_HP = [5, 6, 7, 8, 10];
  const QUESTIONS_BEFORE_RETRY = 2;
  const MAX_WEIGHT = 10;

  // 6x7 and 7x6 are the same fact.
  const factKey = (a, b) => `${Math.min(a, b)}x${Math.max(a, b)}`;

  function shuffle(items, rng = Math.random) {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function buildFacts(tables) {
    const facts = new Map();
    for (const a of tables) {
      for (let b = 1; b <= 10; b++) {
        const key = factKey(a, b);
        if (!facts.has(key)) facts.set(key, { key, a, b });
      }
    }
    return [...facts.values()];
  }

  function makeAnswers(x, y, rng = Math.random) {
    const product = x * y;
    const near = [x * (y - 1), x * (y + 1), (x - 1) * y, (x + 1) * y];
    const spare = [product + 1, product + 2, product - 1, product + 10, product + 3];
    const usable = (n) => n > 0 && n !== product;
    const wrong = [...new Set([...shuffle(near, rng), ...spare].filter(usable))].slice(0, 3);
    return shuffle([product, ...wrong], rng);
  }

  // A worked example that reaches the result through easier steps.
  function makeHint(x, y) {
    const p = x * y;
    const head = `${x} × ${y}`;
    if (x === 1 || y === 1 || x === 10 || y === 10) return `${head} = ${p}`;
    if (y === 2) return `${head} = ${x} + ${x} = ${p}`;
    if (y === 3) return `${head} = ${x} × 2 + ${x} = ${x * 2} + ${x} = ${p}`;
    if (y === 4) return `${head} = ${x} × 2 + ${x} × 2 = ${x * 2} + ${x * 2} = ${p}`;
    if (y === 5) return `${head} = ${x} × 10 : 2 = ${x * 10} : 2 = ${p}`;
    if (y === 9) return `${head} = ${x} × 10 − ${x} = ${x * 10} − ${x} = ${p}`;
    return `${head} = ${x} × 5 + ${x} × ${y - 5} = ${x * 5} + ${x * (y - 5)} = ${p}`;
  }

  // Chooses questions: missed facts return after two others and are drawn more often later.
  function createPicker(tables, weights = {}, rng = Math.random) {
    const facts = buildFacts(tables);
    let lastKey = null;
    let retries = [];

    function choose() {
      retries.forEach((r) => r.wait--);
      const due = retries.find((r) => r.wait < 0 && r.key !== lastKey);
      if (due) {
        retries = retries.filter((r) => r !== due);
        return facts.find((f) => f.key === due.key);
      }
      const waiting = new Set(retries.map((r) => r.key));
      let pool = facts.filter((f) => f.key !== lastKey && !waiting.has(f.key));
      if (!pool.length) pool = facts.filter((f) => f.key !== lastKey);
      const weightOf = (f) => weights[f.key] || 1;
      let roll = rng() * pool.reduce((sum, f) => sum + weightOf(f), 0);
      return pool.find((f) => (roll -= weightOf(f)) < 0) || pool[pool.length - 1];
    }

    return {
      weights,
      next() {
        const fact = choose();
        lastKey = fact.key;
        const [x, y] = rng() < 0.5 ? [fact.a, fact.b] : [fact.b, fact.a];
        return { key: fact.key, x, y, product: x * y, answers: makeAnswers(x, y, rng), hint: makeHint(x, y) };
      },
      record(key, correct) {
        const weight = weights[key] || 1;
        if (correct) {
          weights[key] = Math.max(1, weight - 1);
        } else {
          weights[key] = Math.min(MAX_WEIGHT, weight + 3);
          retries = retries.filter((r) => r.key !== key);
          retries.push({ key, wait: QUESTIONS_BEFORE_RETRY });
        }
      },
    };
  }

  function startBattle(monster = 0, playerHp = PLAYER_HP) {
    return { monster, playerHp, monsterHp: MONSTER_HP[monster], streak: 0, damage: 0 };
  }

  function applyAnswer(battle, correct) {
    if (!correct) return { ...battle, streak: 0, damage: 1, playerHp: Math.max(0, battle.playerHp - 1) };
    const streak = battle.streak + 1;
    const damage = streak % STREAK_FOR_DOUBLE === 0 ? 2 : 1;
    return { ...battle, streak, damage, monsterHp: Math.max(0, battle.monsterHp - damage) };
  }

  function nextBattle(battle) {
    return startBattle(battle.monster + 1, Math.min(PLAYER_HP, battle.playerHp + HEAL_AFTER_WIN));
  }

  return {
    PLAYER_HP, MONSTER_HP, factKey, buildFacts, makeAnswers, makeHint, createPicker,
    startBattle, applyAnswer, nextBattle,
  };
});
