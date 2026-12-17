// Pure rules of learning: paths, levels, treasures and saved profiles. No DOM access, like logic.js.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./logic.js'));
  else root.Progress = factory(root.Logic);
})(typeof self !== 'undefined' ? self : this, function (Logic) {
  'use strict';

  const STREAK_TO_LEARN = 5;
  const MISTAKE_COST = 2;
  const NEW_SHARE = 0.7; // how often a question comes from the newest level
  const UNLEARNED_BOOST = 3; // how much more often an unlearned item of that level is drawn
  const MAX_WEIGHT = 10;
  const DIFFICULT_WEIGHT = 5;
  const NAME_LENGTH = 14;
  const KNIGHTS = ['robert', 'edzio', 'solo'];
  const APP = 'potworna-tabliczka';

  const SYMBOL_LEVELS = ['A O E I', '1 2 3 4', 'U Y M L', 'T K P B', '5 6 7', 'D S N W', 'R J G Z', '8 9 0 10', 'C F H', 'Ł Ą Ę Ó', 'Ć Ń Ś Ź Ż'];
  const TABLE_LEVELS = [2, 10, 5, 3, 4, 9, 6, 8, 7];

  // Each level holds only the facts that no earlier level has.
  const seen = new Set();
  const factLevels = TABLE_LEVELS.map((table) => Logic.buildFacts([table]).filter(({ key }) => !seen.has(key) && seen.add(key)));

  const PATHS = {
    symbols: {
      name: 'Literki i cyferki',
      levels: SYMBOL_LEVELS.map((text) => ({ label: text, items: text.split(' ').map((key) => ({ key })) })),
      question: (item, unlocked, rng) => Logic.symbolQuestion(item.key, unlocked.map((i) => i.key), rng),
    },
    table: {
      name: 'Tabliczka mnożenia',
      levels: factLevels.map((items, i) => ({ label: `× ${TABLE_LEVELS[i]}`, items })),
      question: (item, unlocked, rng) => Logic.tableQuestion(item, rng),
    },
  };
  const PATH_IDS = Object.keys(PATHS);
  const allItems = (path) => PATHS[path].levels.flatMap((level) => level.items);

  // ---------- Progress on one path ----------
  // introduced: the highest level whose material has been presented; map: a treasure is waiting to be found.
  const newProgress = () => ({ level: 1, introduced: 0, map: false, crown: false, streaks: {}, weights: {} });

  const newestItems = (path, progress) => PATHS[path].levels[progress.level - 1].items;
  const unlockedItems = (path, progress) => PATHS[path].levels.slice(0, progress.level).flatMap((level) => level.items);
  const isLearned = (progress, key) => progress.streaks[key] >= STREAK_TO_LEARN;
  const isLastLevel = (path, progress) => progress.level === PATHS[path].levels.length;

  // Returns true when this answer completes the learning of the item.
  function recordAnswer(progress, key, correct) {
    const weight = progress.weights[key] || 1;
    progress.weights[key] = correct ? Math.max(1, weight - 1) : Math.min(MAX_WEIGHT, weight + 3);
    if (isLearned(progress, key)) return false;
    const streak = progress.streaks[key] || 0;
    progress.streaks[key] = correct ? streak + 1 : Math.max(0, streak - MISTAKE_COST);
    return isLearned(progress, key);
  }

  const earnsMap = (path, progress) =>
    !progress.map && !(isLastLevel(path, progress) && progress.crown) && newestItems(path, progress).every((i) => isLearned(progress, i.key));

  function openTreasure(path, progress) {
    if (!progress.map) return;
    progress.map = false;
    if (isLastLevel(path, progress)) progress.crown = true;
    else progress.level++;
  }

  // Going back means practising again, so everything from the chosen level on has to be learned anew.
  function setLevel(path, progress, level) {
    if (level < progress.level) {
      for (const item of PATHS[path].levels.slice(level - 1).flatMap((l) => l.items)) delete progress.streaks[item.key];
      progress.introduced = Math.min(progress.introduced, level - 1);
    }
    if (level !== progress.level) progress.map = false;
    progress.level = level;
  }

  // `getProgress` is called every time, because saved data may be reloaded during a battle.
  function createPathPicker(path, getProgress, rng = Math.random) {
    return Logic.createPicker({
      items: () => unlockedItems(path, getProgress()),
      preferred: () => newestItems(path, getProgress()),
      preferredShare: NEW_SHARE,
      weightOf(item) {
        const progress = getProgress();
        const boost = newestItems(path, progress).includes(item) && !isLearned(progress, item.key) ? UNLEARNED_BOOST : 1;
        return (progress.weights[item.key] || 1) * boost;
      },
      makeQuestion: (item) => PATHS[path].question(item, unlockedItems(path, getProgress()), rng),
      onRecord: (key, correct) => recordAnswer(getProgress(), key, correct),
    }, rng);
  }

  function report(path, progress) {
    const items = unlockedItems(path, progress);
    return {
      learned: items.filter((i) => isLearned(progress, i.key)),
      learning: items.filter((i) => !isLearned(progress, i.key)),
      difficult: items.filter((i) => progress.weights[i.key] >= DIFFICULT_WEIGHT),
    };
  }

  // ---------- Profiles ----------
  const newProfile = (id, name, knight) =>
    ({ id, name, knight, path: 'symbols', paths: Object.fromEntries(PATH_IDS.map((path) => [path, newProgress()])) });

  const defaultProfiles = () => [
    { ...newProfile('robert', 'Robert', 'robert'), path: 'table' },
    newProfile('edzio', 'Edzio', 'edzio'),
  ];

  const crowns = (profile) => PATH_IDS.filter((path) => profile.paths[path].crown).length;
  const cleanName = (name) => (typeof name === 'string' ? name.trim().slice(0, NAME_LENGTH).trim() : '');

  const isObject = (value) => typeof value === 'object' && value !== null;
  const whole = (value, min, max, fallback) => (Number.isInteger(value) ? Math.min(max, Math.max(min, value)) : fallback);

  function copyNumbers(path, from, to, min, max) {
    if (!isObject(from)) return;
    for (const { key } of allItems(path)) {
      if (from[key] >= min && from[key] <= max) to[key] = Math.round(from[key]);
    }
  }

  function readProgress(path, from) {
    const progress = newProgress();
    if (!isObject(from)) return progress;
    progress.level = whole(from.level, 1, PATHS[path].levels.length, 1);
    progress.introduced = whole(from.introduced, 0, progress.level, 0);
    progress.map = from.map === true;
    progress.crown = from.crown === true;
    copyNumbers(path, from.streaks, progress.streaks, 0, STREAK_TO_LEARN);
    copyNumbers(path, from.weights, progress.weights, 1, MAX_WEIGHT);
    return progress;
  }

  // Keeps only what is valid; returns an empty list when nothing is.
  function readProfiles(list) {
    const ids = new Set();
    return (Array.isArray(list) ? list : []).flatMap((from) => {
      const name = isObject(from) ? cleanName(from.name) : '';
      if (!name || typeof from.id !== 'string' || ids.has(from.id)) return [];
      ids.add(from.id);
      return [{
        id: from.id,
        name,
        knight: KNIGHTS.includes(from.knight) ? from.knight : KNIGHTS[0],
        path: PATH_IDS.includes(from.path) ? from.path : PATH_IDS[0],
        paths: Object.fromEntries(PATH_IDS.map((path) => [path, readProgress(path, isObject(from.paths) ? from.paths[path] : null)])),
      }];
    });
  }

  // Before profiles there were two fixed players, and earlier still a single one stored at the top level.
  function profilesFromOldSave(data) {
    const players = Array.isArray(data.players) ? data.players : [data];
    const profiles = defaultProfiles();
    profiles.forEach((profile, i) => {
      for (const path of PATH_IDS) copyNumbers(path, isObject(players[i]) ? players[i].weights : null, profile.paths[path].weights, 1, MAX_WEIGHT);
    });
    return profiles;
  }

  const exportFile = (profiles, date) => JSON.stringify({ app: APP, version: 2, exported: date.toISOString(), profiles }, null, 2);

  // Returns the profiles from an exported file, or null when it is not one.
  function importFile(text) {
    try {
      const data = JSON.parse(text);
      if (!isObject(data) || data.app !== APP) return null;
      const profiles = readProfiles(data.profiles);
      return profiles.length ? profiles : null;
    } catch { return null; }
  }

  return {
    STREAK_TO_LEARN, NAME_LENGTH, KNIGHTS, PATHS, PATH_IDS,
    newProgress, newestItems, unlockedItems, isLearned, isLastLevel, recordAnswer, earnsMap, openTreasure, setLevel,
    createPathPicker, report,
    newProfile, defaultProfiles, crowns, cleanName, readProfiles, profilesFromOldSave, exportFile, importFile,
  };
});
