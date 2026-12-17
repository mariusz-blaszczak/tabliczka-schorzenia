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
  const TEAM_MONSTER_FACTOR = 1.5;
  const HITS_TO_REVIVE = 3;
  const REVIVED_HP = 2;

  // Symbols that can sound the same when read aloud.
  const SOUND_ALIKE = { Ó: 'U', U: 'Ó' };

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

  function tableQuestion(fact, rng) {
    const [x, y] = rng() < 0.5 ? [fact.a, fact.b] : [fact.b, fact.a];
    return { key: fact.key, x, y, correct: x * y, answers: makeAnswers(x, y, rng), hint: makeHint(x, y) };
  }

  const isNumber = (symbol) => /^\d+$/.test(symbol);

  // Wrong answers are of the same kind: a letter among numbers would be given away, and O looks like 0.
  function symbolQuestion(symbol, symbols, rng = Math.random) {
    const usable = (s) => s !== symbol && s !== SOUND_ALIKE[symbol] && isNumber(s) === isNumber(symbol);
    // Among the wrong answers a sound-alike pair is harmless: neither is the symbol being read.
    return { key: symbol, symbol, correct: symbol, answers: shuffle([symbol, ...shuffle(symbols.filter(usable), rng).slice(0, 3)], rng) };
  }

  // Chooses questions: none returns before two others, and missed ones return right after them.
  // `preferred` items get `preferredShare` of the questions; within a group `weightOf` decides.
  function createPicker({ items, preferred, preferredShare, weightOf, makeQuestion, onRecord }, rng = Math.random) {
    let recent = [];
    let retries = [];

    function draw(pool) {
      let roll = rng() * pool.reduce((sum, item) => sum + weightOf(item), 0);
      return pool.find((item) => (roll -= weightOf(item)) < 0) || pool[pool.length - 1];
    }

    function choose() {
      const all = items();
      const rested = all.filter((item) => !recent.includes(item.key));
      retries.forEach((r) => r.wait--);
      const due = retries.find((r) => r.wait < 0 && rested.some((item) => item.key === r.key));
      if (due) {
        retries = retries.filter((r) => r !== due);
        return rested.find((item) => item.key === due.key);
      }
      const waiting = new Set(retries.map((r) => r.key));
      const free = rested.filter((item) => !waiting.has(item.key));
      const pool = free.length ? free : rested;
      const favourites = preferred();
      const groups = [pool.filter((item) => favourites.includes(item)), pool.filter((item) => !favourites.includes(item))];
      if (!groups[0].length || !groups[1].length) return draw(pool);
      return draw(groups[rng() < preferredShare ? 0 : 1]);
    }

    return {
      next() {
        const item = choose();
        recent = [item.key, ...recent].slice(0, QUESTIONS_BEFORE_RETRY);
        return makeQuestion(item);
      },
      record(key, correct) {
        if (!correct) {
          retries = retries.filter((r) => r.key !== key);
          retries.push({ key, wait: QUESTIONS_BEFORE_RETRY });
        }
        return onRecord(key, correct);
      },
    };
  }

  // ---------- Battle ----------
  const monsterMaxHp = (monster, players) =>
    Math.ceil(MONSTER_HP[monster] * (players > 1 ? TEAM_MONSTER_FACTOR : 1));

  function startBattle(monster = 0, hps = [PLAYER_HP]) {
    const maxHp = monsterMaxHp(monster, hps.length);
    const players = hps.map((hp) => ({ hp, streak: 0, rescue: 0 }));
    return { monster, players, turn: 0, monsterHp: maxHp, monsterMaxHp: maxHp, damage: 0, revived: null };
  }

  // Resolves the active player's answer. The turn does not change until passTurn().
  function applyAnswer(battle, correct) {
    const players = battle.players.map((p) => ({ ...p }));
    const me = players[battle.turn];
    if (!correct) {
      me.streak = 0;
      me.hp = Math.max(0, me.hp - 1);
      me.rescue = 0;
      return { ...battle, players, damage: 1, revived: null };
    }
    me.streak++;
    const damage = me.streak % STREAK_FOR_DOUBLE === 0 ? 2 : 1;
    let revived = null;
    const fallen = players.findIndex((p) => p.hp === 0);
    if (fallen >= 0) {
      players[fallen].rescue++;
      if (players[fallen].rescue >= HITS_TO_REVIVE) {
        players[fallen] = { hp: REVIVED_HP, streak: 0, rescue: 0 };
        revived = fallen;
      }
    }
    return { ...battle, players, damage, revived, monsterHp: Math.max(0, battle.monsterHp - damage) };
  }

  const isLost = (battle) => battle.players.every((p) => p.hp === 0);

  // Gives the turn to the next player who is still standing.
  function passTurn(battle) {
    const count = battle.players.length;
    for (let i = 1; i <= count; i++) {
      const turn = (battle.turn + i) % count;
      if (battle.players[turn].hp > 0) return { ...battle, turn };
    }
    return battle;
  }

  const restartBattle = (battle) => startBattle(battle.monster, battle.players.map(() => PLAYER_HP));

  const nextBattle = (battle) =>
    startBattle(battle.monster + 1, battle.players.map((p) => Math.min(PLAYER_HP, p.hp + HEAL_AFTER_WIN)));

  return {
    PLAYER_HP, MONSTER_HP, HITS_TO_REVIVE, SOUND_ALIKE,
    factKey, buildFacts, makeAnswers, makeHint, tableQuestion, symbolQuestion, createPicker,
    startBattle, applyAnswer, isLost, passTurn, restartBattle, nextBattle,
  };
});
