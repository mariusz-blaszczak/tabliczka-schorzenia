(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SLOTS = ['y', 'x', 'b', 'a'];
  const STORAGE_KEY = 'potworna-tabliczka-2';
  const OLD_STORAGE_KEY = 'potworna-tabliczka'; // from before profiles; only read
  const HIT_TIME = 1100;
  const QUESTION_GUARD = 250; // ignores a press left over from the previous answer
  const SCREEN_GUARD = 600; // gives time to notice a new panel before it can be dismissed
  const REPEAT_SPEECH = 6000;
  const CELEBRATION_TIME = 1400;
  const LEARNED_TIME = 1900; // how long the message about a newly learned item stays
  const WALK_TIME = 3000;
  const systemCalm = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- Saved settings and progress ----------
  let saved = {
    sound: true,
    motion: null, // null: follow the system setting
    last: ['robert', 'edzio'], // profiles used most recently by player 1 and 2
    profiles: Progress.defaultProfiles(),
  };
  let canSave = true;
  function load() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const data = JSON.parse(stored || localStorage.getItem(OLD_STORAGE_KEY));
      if (!data) return;
      const profiles = stored ? Progress.readProfiles(data.profiles) : Progress.profilesFromOldSave(data);
      saved = {
        sound: typeof data.sound === 'boolean' ? data.sound : saved.sound,
        motion: typeof data.motion === 'boolean' ? data.motion : saved.motion,
        last: Array.isArray(data.last) ? data.last : saved.last,
        profiles: profiles.length ? profiles : saved.profiles,
      };
    } catch { /* storage unavailable or damaged: keep the current values */ }
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { canSave = false; }
    $('menu-storage').hidden = canSave;
  }
  // Another tab may have saved something since the last read, so every change starts from the stored values.
  // This replaces `saved`, so nothing may hold on to a profile between changes: use profileOf() and progressOf().
  function update(change) {
    if (canSave) load();
    change();
    save();
  }
  load();
  save(); // shows at once whether the browser lets us save

  const audio = createAudio({ effectsOn: () => saved.sound });
  const soundLabel = () => (saved.sound ? 'Odgłosy: włączone' : 'Odgłosy: wyłączone');
  function toggleSound() {
    update(() => { saved.sound = !saved.sound; });
    $('menu-sound').textContent = soundLabel();
    audio.chime();
  }

  const isCalm = () => (saved.motion === null ? systemCalm.matches : !saved.motion);
  const motionLabel = () => (isCalm() ? 'Animacje: wyłączone' : 'Animacje: włączone');
  function toggleMotion() {
    update(() => { saved.motion = isCalm(); });
    $('menu-motion').textContent = motionLabel();
  }

  // ---------- State ----------
  // phase: menu | join | who | path | treasure | gate | parent | question | hit | feedback
  let phase = 'menu';
  let team = 1; // number of players
  let pads = [null, null]; // gamepad index of each player in a two-player game
  let missing = null; // player whose gamepad was disconnected
  let chosen = []; // profile of each player; a copy, kept in case another tab deletes the profile
  let choosing = 0; // player who is choosing a profile or a path
  let pickers = [];
  let battle = null;
  let question = null;
  let acceptAt = 0;
  let pauseWhenReady = false;
  let padConnected = false;
  let repeatTimer = 0;

  const guard = (ms) => { acceptAt = performance.now() + ms; };
  const ready = () => performance.now() >= acceptAt;
  const dialogOpen = () => !$('dialog').hidden;
  const focus = (el) => el.focus({ preventScroll: true });
  const unfocus = () => { if (document.activeElement) document.activeElement.blur(); };
  const profileOf = (i) => {
    const current = saved.profiles.find((p) => p.id === chosen[i].id);
    if (current) chosen[i] = current;
    return chosen[i];
  };
  const nameOf = (i) => profileOf(i).name;
  const progressOf = (i) => profileOf(i).paths[profileOf(i).path];
  const portrait = (profile) => Art.knight(profile.knight, Progress.crowns(profile));
  const hero = (i) => $(`hero-${i}`);
  // Each player has the colour of their knight; with two identical knights the second one gets another colour.
  const colourOf = (i) => {
    const { knight } = profileOf(i);
    return i === 1 && knight === profileOf(0).knight ? Progress.KNIGHTS.find((k) => k !== knight) : knight;
  };

  function showScreen(name) {
    for (const id of ['menu', 'join', 'who', 'path', 'treasure', 'gate', 'parent', 'battle']) $(id).hidden = id !== name;
  }

  // ---------- Menu ----------
  const defaultStatus = () =>
    padConnected ? 'Kontroler gotowy. Wybieraj krzyżakiem, zatwierdzaj A.' : 'Masz kontroler? Naciśnij na nim dowolny przycisk.';

  function showMenu() {
    phase = 'menu';
    pauseWhenReady = false;
    missing = null;
    quiet();
    stopIdle();
    closeDialog();
    showScreen('menu');
    $('menu-status').textContent = defaultStatus();
    focus($(team === 2 ? 'two-players' : 'one-player'));
  }

  function choosePlayers(count) {
    if (count > saved.profiles.length) {
      $('menu-status').textContent = 'Do gry we dwóch potrzebne są dwa profile. Dodasz je w panelu rodzica.';
      return;
    }
    team = count;
    pads = [null, null];
    if (count === 2) showJoin();
    else showWho(0);
  }

  // ---------- Joining: each player presses A on their own gamepad ----------
  function showJoin() {
    phase = 'join';
    showScreen('join');
    ['robert', 'edzio'].forEach((knight, i) => { $(`join-art-${i}`).innerHTML = Art.knight(knight); });
    renderJoin();
    unfocus();
    guard(QUESTION_GUARD);
  }

  function renderJoin() {
    const next = pads.indexOf(null);
    pads.forEach((_, i) => {
      $(`join-${i}`).classList.toggle('joined', pads[i] !== null);
      $(`join-text-${i}`).textContent = pads[i] !== null ? 'Gotowy!' : i === next ? 'Naciśnij A na swoim padzie' : 'Poczekaj chwilę';
    });
  }

  function join(padIndex) {
    if (pads.includes(padIndex)) return;
    pads[pads.indexOf(null)] = padIndex;
    audio.chime();
    renderJoin();
    if (pads.includes(null)) return;
    guard(1000);
    setTimeout(() => { if (phase === 'join') showWho(0); }, 700);
  }

  // ---------- Who plays, and which path they take ----------
  function showWho(player) {
    phase = 'who';
    choosing = player;
    chosen = chosen.slice(0, player);
    showScreen('who');
    $('who-title').textContent = team === 2 ? `Gracz ${player + 1}: kim jesteś?` : 'Kto gra?';
    const free = saved.profiles.filter((p) => !chosen.some((c) => c.id === p.id));
    const cards = free.map((profile) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'who-card';
      card.dataset.team = profile.knight;
      card.innerHTML = portrait(profile);
      const name = document.createElement('strong');
      name.textContent = profile.name;
      card.append(name);
      card.addEventListener('click', () => {
        if (!ready()) return;
        chosen[player] = profile;
        showPath(player);
      });
      return card;
    });
    $('who-cards').replaceChildren(...cards);
    focus(cards[Math.max(0, free.findIndex((p) => p.id === saved.last[player]))]);
    guard(QUESTION_GUARD);
  }

  // Treasures found so far: each one opened the next level, and the last one is the crown.
  const treasureMap = (path, progress, extra = {}) =>
    Art.map({ count: Progress.PATHS[path].levels.length, found: progress.level - 1 + (Progress.isLastLevel(path, progress) && progress.crown ? 1 : 0), ...extra });

  function showPath(player) {
    phase = 'path';
    choosing = player;
    showScreen('path');
    const profile = profileOf(player);
    $('path').dataset.team = colourOf(player);
    $('path-art').innerHTML = portrait(profile);
    $('path-title').textContent = `${profile.name}, dokąd idziemy?`;
    const cards = Progress.PATH_IDS.map((path) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'path-card';
      const title = document.createElement('strong');
      title.textContent = Progress.PATHS[path].name;
      const note = document.createElement('span');
      note.textContent = profile.paths[path].map ? 'Czeka na ciebie skarb!' : '';
      card.innerHTML = treasureMap(path, profile.paths[path]);
      card.prepend(title);
      card.append(note);
      card.addEventListener('click', () => { if (ready()) choosePath(path); });
      return card;
    });
    $('path-cards').replaceChildren(...cards);
    focus(cards[Progress.PATH_IDS.indexOf(profile.path)]);
    guard(QUESTION_GUARD);
  }

  function choosePath(path) {
    update(() => {
      profileOf(choosing).path = path;
      saved.last[choosing] = chosen[choosing].id;
    });
    if (choosing + 1 < team) showWho(choosing + 1);
    else startExpedition();
  }

  function leaveChoice() {
    if (phase === 'path') showWho(choosing);
    else if (choosing > 0) showPath(choosing - 1);
    else showMenu();
  }

  // ---------- Treasures and new material ----------
  const players = () => Array.from({ length: team }, (_, i) => i);
  const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

  // Treasures left from an interrupted game come first, then material nobody has shown to the player yet.
  async function startExpedition() {
    await findTreasures();
    for (const i of players()) {
      if (progressOf(i).introduced < progressOf(i).level) await presentLevel(i);
    }
    startGame();
  }

  async function findTreasures() {
    for (const i of players()) if (progressOf(i).map) await findTreasure(i);
  }

  function showTreasure(player, title) {
    phase = 'treasure';
    quiet();
    stopIdle();
    closeDialog();
    showScreen('treasure');
    $('treasure').dataset.team = colourOf(player);
    $('treasure-title').textContent = title;
    $('treasure-map').replaceChildren();
    $('treasure-items').replaceChildren();
    $('treasure-next').style.visibility = 'hidden';
    $('treasure-friend').innerHTML = team === 2 ? portrait(profileOf(1 - player)) : '';
    unfocus();
  }

  async function findTreasure(player) {
    const { path } = profileOf(player);
    const count = Progress.PATHS[path].levels.length;
    const target = progressOf(player).level - 1;
    showTreasure(player, `${nameOf(player)} idzie po skarb!`);
    $('treasure-map').innerHTML = treasureMap(path, progressOf(player), { target, walker: portrait(profileOf(player)) });
    await walk($('treasure-map').querySelector('.walker'), target / count, (target + 1) / count);

    let crown = false;
    update(() => {
      crown = Progress.isLastLevel(path, progressOf(player));
      Progress.openTreasure(path, progressOf(player));
    });
    const spot = $('treasure-map').querySelector(`[data-spot="${target}"]`);
    spot.innerHTML = Art.foundSpot(crown);
    if (!isCalm()) spot.animate(['scale(1)', 'scale(1.9)', 'scale(1)'].map((transform) => ({ transform })), { duration: 600, easing: 'ease-out' });
    audio.win();
    if (team === 2 && !isCalm()) gesture($('treasure-friend'), Art.celebration);
    if (!crown) { await wait(900); await presentItems(player, 'Skarb! W skrzyni czekało coś nowego:'); return; }

    $('treasure-title').textContent = `${nameOf(player)} zdobywa koronę!`;
    const prize = document.createElement('div');
    prize.className = 'prize';
    prize.innerHTML = portrait(profileOf(player));
    $('treasure-items').append(prize);
    if (!isCalm()) gesture(prize, Art.celebration);
    await wait(CELEBRATION_TIME);
    await nextPressed();
  }

  // The knight hops along the trail and stops just before the X.
  async function walk(walker, from, to) {
    const place = (t, lift = 0) => { const { x, y } = Art.trail(t); return `translate(${x}px, ${y - lift}px)`; };
    if (!isCalm()) {
      const STEPS = 48;
      const frames = Array.from({ length: STEPS + 1 }, (_, i) =>
        ({ transform: place(from + (to - from) * (i / STEPS), 7 * Math.abs(Math.sin((i / STEPS) * Math.PI * 6))) }));
      await wait(500);
      await walker.animate(frames, WALK_TIME).finished;
    } else await wait(800);
    walker.style.transform = `${place(to)} translateX(-34px)`;
  }

  async function presentLevel(player) {
    showTreasure(player, '');
    await presentItems(player, `${nameOf(player)}, zobacz, co cię czeka:`);
  }

  // Shows the newest items one by one; symbols are also read aloud and can be listened to again.
  async function presentItems(player, title) {
    const { path } = profileOf(player);
    const { level } = progressOf(player);
    $('treasure-title').textContent = title;
    for (const item of Progress.newestItems(path, progressOf(player))) {
      const spoken = path === 'symbols';
      const tile = document.createElement(spoken ? 'button' : 'div');
      if (spoken) {
        tile.type = 'button';
        tile.className = 'symbol';
        tile.addEventListener('click', () => audio.speak(item.key));
      }
      tile.textContent = spoken ? item.key : `${item.a} × ${item.b} = ${item.a * item.b}`;
      $('treasure-items').append(tile);
      if (!isCalm()) tile.animate([{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.7 }, { transform: 'none' }], 350);
      if (spoken) audio.speak(item.key);
      await wait(spoken ? 1500 : 350);
    }
    update(() => { progressOf(player).introduced = Math.max(progressOf(player).introduced, level); });
    await nextPressed();
  }

  function nextPressed() {
    $('treasure-next').style.visibility = '';
    focus($('treasure-next'));
    guard(QUESTION_GUARD);
    return new Promise((resolve) => {
      $('treasure-next').onclick = () => {
        if (!ready()) return;
        $('treasure-next').onclick = null;
        quiet();
        resolve();
      };
    });
  }

  // ---------- Battle ----------
  function startGame() {
    pickers = players().map((i) => Progress.createPathPicker(profileOf(i).path, () => progressOf(i)));
    $('battle').classList.toggle('duo', team === 2);
    $('fighter-1').hidden = team === 1;
    for (let i = 0; i < team; i++) {
      hero(i).innerHTML = portrait(profileOf(i));
      $(`name-${i}`).textContent = nameOf(i);
    }
    showScreen('battle');
    enterBattle(Logic.startBattle(0, Array(team).fill(Logic.PLAYER_HP)));
  }

  function enterBattle(next) {
    battle = next;
    closeDialog();
    const monster = Art.monsters[battle.monster];
    $('monster').innerHTML = monster.art;
    $('monster-name').textContent = monster.name;
    startIdle();
    renderHealth();
    askQuestion();
  }

  const HEART = '<svg viewBox="0 0 24 24" class="CLASS"><path d="M12 21C5 15 2 12 2 8a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 4-3 7-10 13z"/></svg>';
  function renderHealth() {
    const repeat = (max, hp, html) =>
      Array.from({ length: max }, (_, i) => html.replace('CLASS', i < hp ? '' : 'lost')).join('');
    battle.players.forEach((player, i) => {
      const box = $(`hp-${i}`);
      const resting = team === 2 && player.hp === 0;
      const left = Logic.HITS_TO_REVIVE - player.rescue;
      $(`fighter-${i}`).classList.toggle('fallen', resting);
      if (resting) box.textContent = `Wraca po ${left} ${left === 1 ? 'ciosie' : 'ciosach'}`;
      else box.innerHTML = repeat(Logic.PLAYER_HP, player.hp, HEART);
      box.setAttribute('aria-label', resting ? box.textContent : `HP: ${player.hp} z ${Logic.PLAYER_HP}`);
    });
    $('monster-hp').innerHTML = repeat(battle.monsterMaxHp, battle.monsterHp, '<i class="CLASS"></i>');
    $('monster-hp').setAttribute('aria-label', `HP potwora: ${battle.monsterHp} z ${battle.monsterMaxHp}`);
  }

  function renderTurn() {
    $('battle').dataset.team = team === 2 ? colourOf(battle.turn) : '';
    for (let i = 0; i < team; i++) $(`fighter-${i}`).classList.toggle('waiting', i !== battle.turn);
    const double = battle.players[battle.turn].streak % 3 === 2;
    $('turn').textContent = team === 2 ? `Teraz ${nameOf(battle.turn)}!` : '';
    $('turn').hidden = team === 1;
    $('double').textContent = double ? 'Podwójny cios!' : '';
  }

  const answerButton = (slot) => document.querySelector(`[data-slot="${slot}"]`);

  function askQuestion() {
    question = pickers[battle.turn].next();
    phase = 'question';
    renderTurn();
    const spoken = question.symbol !== undefined;
    $('feedback').hidden = true;
    $('answers').hidden = false;
    $('answers').classList.toggle('spoken', spoken);
    $('question').hidden = spoken;
    $('listen').hidden = !spoken;
    $('question').textContent = spoken ? '' : `${question.x} × ${question.y}`;
    SLOTS.forEach((slot, i) => {
      const button = answerButton(slot);
      button.classList.remove('good', 'bad');
      button.querySelector('span').textContent = question.answers[i];
    });
    unfocus();
    guard(QUESTION_GUARD);
    if (pauseWhenReady) pause();
    else sayQuestion();
  }

  // ---------- Reading symbols aloud ----------
  function quiet() {
    clearTimeout(repeatTimer);
    audio.hush();
  }
  function sayQuestion() {
    quiet();
    if (phase !== 'question' || question.symbol === undefined) return;
    audio.speak(question.symbol);
    repeatTimer = setTimeout(sayQuestion, REPEAT_SPEECH);
  }

  // ---------- Answering ----------
  function answer(slot) {
    if (phase !== 'question' || dialogOpen() || !ready()) return;
    phase = 'hit';
    quiet();
    settleGestures();
    const active = battle.turn;
    const correct = question.answers[SLOTS.indexOf(slot)] === question.correct;
    let learned = false;
    update(() => { learned = pickers[active].record(question.key, correct); });
    battle = Logic.applyAnswer(battle, correct);
    answerButton(slot).classList.add(correct ? 'good' : 'bad');

    if (correct) {
      const length = swordAttack(active, battle.damage, () => {
        audio.blow(Art.monsters[battle.monster].voice, battle.monsterHp === 0);
        if (battle.revived !== null) audio.chime();
        renderHealth();
        if (learned) showLearned(active);
      });
      setTimeout(battle.monsterHp === 0 ? celebrate : nextTurn, learned ? length + LEARNED_TIME : length);
    } else {
      const beaten = battle.players[active].hp === 0;
      monsterAttack(hero(active), () => {
        audio.knightHurt(beaten);
        input.rumble(team === 2 ? pads[active] : null);
        renderHealth();
      });
      setTimeout(showFeedback, HIT_TIME);
    }
  }

  function showLearned(player) {
    const { symbol } = question;
    const what = symbol === undefined ? `${question.x} × ${question.y}` : /\d/.test(symbol) ? `liczbę ${symbol}` : `literkę ${symbol}`;
    const toast = $('toast');
    toast.textContent = team === 2 ? `${nameOf(player)} umie już ${what}!` : `Umiesz już ${what}!`;
    toast.hidden = false;
    if (!isCalm()) toast.animate([{ scale: 0.3, opacity: 0 }, { scale: 1.1, opacity: 1, offset: 0.7 }, { scale: 1 }], 350);
    audio.chime();
    if (symbol !== undefined) audio.speak(symbol);
    setTimeout(() => { toast.hidden = true; }, LEARNED_TIME);
  }

  function nextTurn() {
    battle = Logic.passTurn(battle);
    askQuestion();
  }

  function showFeedback() {
    phase = 'feedback';
    const spoken = question.symbol !== undefined;
    $('feedback').classList.toggle('spoken', spoken);
    $('feedback-title').textContent = spoken ? question.symbol : `${question.x} × ${question.y} to ${question.correct}`;
    // Symbols have no hint, and facts with 1 or 10 have no easier steps to show.
    const hint = spoken || question.hint.split('=').length === 2 ? '' : question.hint;
    $('hint').textContent = hint;
    $('hint').hidden = $('hint-label').hidden = !hint;
    $('answers').hidden = true;
    $('feedback').hidden = false;
    focus($('continue'));
    guard(SCREEN_GUARD);
    if (pauseWhenReady) pause();
    else if (spoken) audio.speak(question.symbol);
  }

  function continueAfterFeedback() {
    quiet();
    if (!Logic.isLost(battle)) return nextTurn();
    audio.lose();
    openDialog({
      art: Art.monsters[battle.monster].art,
      title: 'Tym razem wygrał potwór',
      text: team === 2 ? 'Odzyskujecie wszystkie serca i możecie spróbować jeszcze raz.' : 'Odzyskujesz wszystkie serca i możesz spróbować jeszcze raz.',
      buttons: [['Jeszcze raz!', () => enterBattle(Logic.restartBattle(battle))], ['Wróć do menu', showMenu]],
    });
  }

  function celebrate() {
    audio.win();
    if (isCalm()) { monsterDefeated(); return; }
    standing().forEach((figure) => gesture(figure, Art.celebration));
    setTimeout(monsterDefeated, CELEBRATION_TIME);
  }

  function monsterDefeated() {
    const name = Art.monsters[battle.monster].name;
    if (battle.monster === Logic.MONSTER_HP.length - 1) { finishExpedition(); return; }
    const next = Logic.nextBattle(battle);
    openDialog({
      art: Art.monsters[next.monster].art,
      title: `${name} pokonany!`,
      text: `Teraz czeka na ${team === 2 ? 'was' : 'ciebie'} ${Art.monsters[next.monster].name}.`,
      buttons: [['Walcz dalej', () => enterBattle(next)], ['Wróć do menu', showMenu]],
    });
  }

  function finishExpedition() {
    const { name } = Art.monsters[battle.monster];
    const finders = players().filter((i) => Progress.earnsMap(profileOf(i).path, progressOf(i)));
    const knights = players().map((i) => portrait(profileOf(i))).join('');
    const again = [['Zagraj od nowa', startExpedition], ['Wróć do menu', showMenu]];
    if (!finders.length) {
      openDialog({ art: knights, title: 'Wszystkie potwory pokonane!', text: `${name} oddaje koronę. Brawo!`, buttons: again });
      return;
    }
    update(() => finders.forEach((i) => { progressOf(i).map = true; }));
    const found = finders.map((i) => profileOf(i));
    openDialog({
      art: found.map((profile) => treasureMap(profile.path, profile.paths[profile.path], { target: profile.paths[profile.path].level - 1 })).join(''),
      title: 'Wszystkie potwory pokonane!',
      text: found.length > 1 ? `${name} upuścił dwie mapy skarbów!` : team === 2 ? `${name} upuścił mapę skarbu. Znajduje ją ${found[0].name}!` : `${name} upuścił mapę skarbu!`,
      buttons: [['Idziemy po skarb!', async () => {
        await findTreasures();
        openDialog({ art: players().map((i) => portrait(profileOf(i))).join(''), title: 'Wyprawa zakończona!', text: 'Wracamy do potworów?', buttons: again });
      }], ['Wróć do menu', showMenu]],
    });
  }

  // ---------- Idle motion: breathing (in style.css), blinking and gestures ----------
  let blinkTimers = [];
  let gestureTimer = 0;
  function startIdle() {
    stopIdle();
    const calm = isCalm();
    $('battle').classList.toggle('lively', !calm);
    if (calm) return;
    const figures = [$('monster'), ...battle.players.map((_, i) => hero(i))];
    figures.forEach((figure, i) => {
      const blinkLater = () => {
        blinkTimers[i] = setTimeout(() => { blink(figure); blinkLater(); }, 1500 + Math.random() * 4000);
      };
      blinkLater();
    });
    // One timer for everybody, so there is never more than one gesture at a time.
    const gestureLater = () => {
      gestureTimer = setTimeout(() => { if (phase === 'question') randomGesture(); gestureLater(); }, 6000 + Math.random() * 8000);
    };
    gestureLater();
  }
  function stopIdle() {
    blinkTimers.forEach(clearTimeout);
    blinkTimers = [];
    clearTimeout(gestureTimer);
    settleGestures();
  }
  // The system setting may change during a battle; behind a dialog, resuming picks it up.
  systemCalm.addEventListener('change', () => {
    if (saved.motion === null && ['question', 'hit', 'feedback'].includes(phase) && !dialogOpen()) startIdle();
  });
  function blink(figure) {
    for (const eye of figure.querySelectorAll('.eye')) {
      eye.animate(['none', 'scaleY(.08)', 'scaleY(.08)', 'none'].map((transform) => ({ transform })), 200);
    }
  }

  const standing = () => battle.players.flatMap((player, i) => (player.hp > 0 ? [hero(i)] : []));
  function randomGesture() {
    const figures = [$('monster'), ...standing()];
    const figure = figures[Math.floor(Math.random() * figures.length)];
    gesture(figure, figure === $('monster') ? Art.monsters[battle.monster].gesture : Art.flourish);
  }
  function gesture(figure, parts) {
    for (const [name, frames] of Object.entries(parts)) {
      animateAt(figure.querySelector(`.${name}`), frames.map(([time, transform]) => [time, { transform, easing: 'ease-in-out' }])).id = 'gesture';
    }
  }
  // Parts caught in the middle of a gesture return quickly to their places.
  function settleGestures() {
    for (const animation of $('battle').getAnimations({ subtree: true })) {
      if (animation.id !== 'gesture') continue;
      const part = animation.effect.target;
      const { transform } = getComputedStyle(part);
      animation.cancel();
      if (!isCalm()) part.animate([{ transform }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
    }
  }

  // ---------- Animation ----------
  function showDamage(target) {
    const label = document.createElement('span');
    label.className = 'damage';
    label.textContent = `−${battle.damage}`;
    target.append(label);
    if (isCalm()) { setTimeout(() => label.remove(), HIT_TIME - 100); return; }
    label.animate([{ transform: 'translate(-50%, 30%)', opacity: 1 }, { transform: 'translate(-50%, -60%)', opacity: 0 }], { duration: 750, easing: 'ease-out', fill: 'forwards' })
      .finished.then(() => label.remove(), () => label.remove());
  }

  function flyStar(from, to, { duration, color, size = 7, fade = false }) {
    const star = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    star.setAttribute('viewBox', '0 0 24 24');
    star.setAttribute('class', 'star');
    star.style.width = star.style.height = `${size}vmin`;
    star.innerHTML = `<path d="M12 1l3 8 8 .5-6.500 5 2.500 8-7-4.500-7 4.500 2.500-8L1 9.500 9 9z" fill="${color}" stroke="#1f2a44"/>`;
    document.body.append(star);
    const at = ([x, y]) => `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    return star.animate(
      [{ transform: `${at(from)} rotate(0)`, opacity: 1 }, { transform: `${at(to)} rotate(360deg)`, opacity: fade ? 0 : 1 }],
      { duration, easing: fade ? 'ease-out' : 'ease-in', fill: 'forwards' },
    ).finished.then(() => star.remove(), () => star.remove());
  }

  // Position of a figure's drawing on screen; `unit` is one viewBox unit in pixels.
  function drawing(figure) {
    const r = figure.getBoundingClientRect();
    const unit = Math.min(r.width, r.height) / 200;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top + r.height / 2 - 100 * unit, unit };
  }

  // Keyframes given as [time in ms, style] pairs.
  function animateAt(element, frames) {
    const duration = frames[frames.length - 1][0];
    return element.animate(frames.map(([time, style]) => ({ ...style, offset: time / duration })), duration);
  }

  // The knight leaps at the monster and hits its head, once per point of damage.
  // Returns the length of the whole attack.
  function swordAttack(player, blows, onImpact) {
    const attacker = hero(player);
    const size = Art.knightSize(profileOf(player).knight);
    const target = $('monster');
    if (isCalm()) {
      onImpact();
      showDamage(target);
      return HIT_TIME;
    }
    const FIRST_BLOW = 520;
    const BETWEEN = 340;
    const lastBlow = FIRST_BLOW + BETWEEN * (blows - 1);
    const knight = drawing(attacker);
    const monster = drawing(target);
    const headY = monster.top + Art.monsters[battle.monster].head * monster.unit;
    // The knight shrinks a little around the shoulder to stay on screen while in the air. In the final pose
    // the middle of the blade is then 63 units right of the shoulder and 14 below; it sinks slightly into the head.
    const shoulder = { x: 100 + 26 * size, y: 186 - 72 * size };
    const blade = { x: shoulder.x + 63 * size, y: shoulder.y + 14 * size };
    const dx = monster.x - knight.x - (blade.x - 100) * knight.unit;
    const dy = headY + 12 * monster.unit - (knight.top + blade.y * knight.unit);
    attacker.style.transformOrigin = `calc(50% + ${(shoulder.x - 100) * knight.unit}px) calc(50% + ${(shoulder.y - 100) * knight.unit}px)`;
    const spot = (x, y) => ({ transform: `translate(${dx * x}px, ${dy * y}px) scale(${x ? 0.88 : 1})` });
    const turn = (degrees, easing = 'ease-out') => ({ transform: `rotate(${degrees}deg)`, easing });

    const body = [[0, spot(0, 0)], [340, spot(0.95, 1.1)]];
    const arm = [[0, turn(0)], [340, turn(-75, 'ease-in')]];
    for (let blow = 0; blow < blows; blow++) {
      const at = FIRST_BLOW + blow * BETWEEN;
      body.push([at, spot(1, 1)]);
      arm.push([at, turn(66)], [at + 90, turn(60)]);
      if (blow < blows - 1) {
        body.push([at + 190, spot(0.97, 1.1)]);
        arm.push([at + 190, turn(-75, 'ease-in')]);
      }
      setTimeout(() => bonk(target, monster.x, headY, blow === blows - 1, onImpact), at);
    }
    body.push([lastBlow + 130, spot(1, 1)], [lastBlow + 480, spot(0, 0)]);
    arm.push([lastBlow + 480, turn(0)]);
    animateAt(attacker, body);
    animateAt(attacker.querySelector('.sword-arm'), arm);
    animateAt(attacker.querySelector('.shadow'), [
      [0, { opacity: 0.16 }], [120, { opacity: 0 }], [lastBlow + 380, { opacity: 0 }], [lastBlow + 480, { opacity: 0.16 }],
    ]);
    return lastBlow + 830;
  }

  function bonk(target, x, y, last, onImpact) {
    const reach = innerHeight * 0.14;
    for (const [sx, sy] of [[-1, -0.5], [-0.4, -1], [0.4, -1], [1, -0.5]]) {
      flyStar([x, y], [x + sx * reach, y + sy * reach], { duration: 450, color: '#f5c242', size: 4, fade: true });
    }
    const figure = target.querySelector('svg');
    if (!last) audio.blow(Art.monsters[battle.monster].voice, false);
    else {
      onImpact();
      showDamage(target);
      if (battle.monsterHp === 0) {
        figure.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.3, .25)', opacity: 1, offset: 0.35 }, { transform: 'scale(1.3, .1)', opacity: 0 }], { duration: 700, easing: 'ease-out', fill: 'forwards' });
        return;
      }
    }
    figure.animate(['none', 'scale(1.18, .68)', 'scale(.94, 1.08)', 'none'].map((transform) => ({ transform })), { duration: 320, easing: 'ease-out' });
  }

  function monsterAttack(hero, onImpact) {
    const hit = () => { onImpact(); showDamage(hero); };
    if (isCalm()) { hit(); return; }
    $('monster').animate([{ transform: 'none' }, { transform: 'translateX(-14%)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    const from = drawing($('monster'));
    const to = drawing(hero);
    flyStar([from.x, from.y], [to.x, to.y], { duration: 330, color: '#c93a3a' }).then(() => {
      hit();
      hero.animate([0, -5, 5, -3, 0].map((x) => ({ transform: `translateX(${x}%)` })), 320);
    });
  }

  // ---------- Dialog ----------
  function openDialog({ art = '', title, text = '', html = '', buttons }) {
    stopIdle();
    $('dialog-art').innerHTML = art;
    $('dialog-title').textContent = title;
    $('dialog-text').textContent = text;
    if (html) $('dialog-text').innerHTML = html;
    $('dialog-buttons').replaceChildren(...buttons.map(([label, run], i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      if (i === 0) button.className = 'primary';
      button.addEventListener('click', () => { if (ready()) run(button); });
      return button;
    }));
    for (const id of ['battle', 'treasure', 'parent']) $(id).inert = true;
    $('dialog').hidden = false;
    focus($('dialog-buttons').firstElementChild);
    guard(SCREEN_GUARD);
  }
  function closeDialog() {
    paused = false;
    $('dialog').hidden = true;
    for (const id of ['battle', 'treasure', 'parent']) $(id).inert = false;
  }

  let paused = false;
  function pauseText() {
    if (missing !== null) return `Odłączony pad, gracz: ${nameOf(missing)}. Podłącz go i naciśnij na nim dowolny przycisk.`;
    return padConnected ? 'Potwór grzecznie czeka.' : 'Potwór grzecznie czeka. Kontroler nie jest podłączony.';
  }
  function pause() {
    pauseWhenReady = false;
    if (dialogOpen()) {
      if (paused) $('dialog-text').textContent = pauseText();
      return;
    }
    quiet();
    openDialog({
      title: 'Pauza',
      text: pauseText(),
      buttons: [
        ['Wracam do walki', resume],
        [soundLabel(), (button) => { toggleSound(); button.textContent = soundLabel(); }],
        ['Wróć do menu', showMenu],
      ],
    });
    paused = true;
    guard(QUESTION_GUARD);
  }
  function resume() {
    closeDialog();
    startIdle();
    missing = null;
    if (phase === 'feedback') focus($('continue'));
    sayQuestion();
    guard(QUESTION_GUARD);
  }

  function showCredits() {
    openDialog({
      title: 'Autorzy nagrań',
      html: '<p>Litery: <a href="https://commons.wikimedia.org/wiki/File:Polish_Alphabet.oga">Polish Alphabet</a>, Wyksztalcioch, domena publiczna.</p><p>Liczby (nagrania przycięte i wyrównane, Wikimedia Commons):</p><ul><li><a href="https://commons.wikimedia.org/wiki/File:Pl-zero.ogg">0</a>: Halibutt (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>)</li><li><a href="https://commons.wikimedia.org/wiki/File:Pl-jeden.ogg">1</a>, <a href="https://commons.wikimedia.org/wiki/File:Pl-dwa.ogg">2</a>, <a href="https://commons.wikimedia.org/wiki/File:Pl-cztery.ogg">4</a>, <a href="https://commons.wikimedia.org/wiki/File:Pl-sze%C5%9B%C4%87.ogg">6</a>: Derbeth (<a href="https://creativecommons.org/licenses/by/2.5/">CC BY 2.5</a>)</li><li><a href="https://commons.wikimedia.org/wiki/File:Pl-trzy.ogg">3</a>: Marcowy zając (<a href="https://creativecommons.org/licenses/by/2.5/">CC BY 2.5</a>)</li><li><a href="https://commons.wikimedia.org/wiki/File:Pl-pi%C4%99%C4%87.ogg">5</a>, <a href="https://commons.wikimedia.org/wiki/File:Pl-siedem.ogg">7</a>, <a href="https://commons.wikimedia.org/wiki/File:Pl-osiem.ogg">8</a>, <a href="https://commons.wikimedia.org/wiki/File:Pl-dziewi%C4%99%C4%87.ogg">9</a>, <a href="https://commons.wikimedia.org/wiki/File:Pl-dziesi%C4%99%C4%87.ogg">10</a>: Equadus (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>)</li></ul><p>Odgłosy walki: OpenGameArt, CC0.</p>',
      buttons: [['Wróć', () => { closeDialog(); focus($('credits')); }]],
    });
  }

  // ---------- Input ----------
  const activeLayer = () =>
    $(dialogOpen() ? 'dialog' : phase === 'question' || phase === 'hit' ? 'answers' : phase);

  function moveFocus(direction) {
    const layer = activeLayer();
    const buttons = [...layer.querySelectorAll('button')].filter((b) => b.offsetParent);
    const current = document.activeElement;
    if (!buttons.includes(current)) { if (buttons[0]) focus(buttons[0]); return; }
    const centre = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const [cx, cy] = centre(current);
    let best = null;
    let bestScore = Infinity;
    for (const button of buttons) {
      const [x, y] = centre(button);
      const [ahead, aside] = {
        left: [cx - x, y - cy], right: [x - cx, y - cy], up: [cy - y, x - cx], down: [y - cy, x - cx],
      }[direction];
      // Sideways moves stay in the same row.
      if (ahead < 5 || ((direction === 'left' || direction === 'right') && Math.abs(aside) > 20)) continue;
      const score = ahead * 3 + Math.abs(aside);
      if (score < bestScore) { best = button; bestScore = score; }
    }
    if (best) { focus(best); best.scrollIntoView({ block: 'nearest' }); }
  }

  // With two gamepads only the active knight's one may answer. If a gamepad is missing,
  // the players pass the remaining one between them.
  const mayAct = (source, padIndex) =>
    source !== 'pad' || team === 1 || pads.includes(null) || pads[battle.turn] === padIndex;

  const KEY_SLOTS = { up: 'y', left: 'x', right: 'b', down: 'a' };
  function onAction(action, source, padIndex) {
    audio.wake();
    if (source === 'pad' && missing !== null && !pads.includes(padIndex)) { reassign(padIndex); return; }

    if (!dialogOpen() && phase === 'join' && source === 'pad' && action === 'a' && !pads.includes(padIndex)) {
      if (ready()) join(padIndex);
      return;
    }
    if (action === 'start') {
      if (dialogOpen()) { if (paused && ready()) resume(); }
      else if (phase === 'question' || phase === 'feedback') pause();
      return;
    }
    if (!dialogOpen()) {
      if (phase === 'hit') return;
      if ((phase === 'question' || phase === 'feedback') && !mayAct(source, padIndex)) return;
      if (phase === 'question') {
        // Arrow keys mirror the on-screen layout; the D-pad does not answer, to avoid accidents.
        const slot = SLOTS.includes(action) ? action : source === 'key' && KEY_SLOTS[action];
        if (slot) answer(slot);
        else sayQuestion();
        return;
      }
      if (action === 'b' && ready()) {
        if (phase === 'who' || phase === 'path') leaveChoice();
        else if (['join', 'gate', 'parent'].includes(phase)) showMenu();
        return;
      }
    }
    if (action in KEY_SLOTS) moveFocus(action);
    else if (action === 'a' && ready()) {
      const current = document.activeElement;
      if (current && current.matches('button')) current.click();
      else if (phase !== 'join') moveFocus('down');
    }
  }

  function reassign(padIndex) {
    pads[missing] = padIndex;
    missing = null;
    if (paused) $('dialog-text').textContent = 'Pad działa. Można wracać do walki!';
    guard(QUESTION_GUARD);
  }

  const input = startInput({
    onAction,
    onConnect(pad) {
      audio.wake();
      padConnected = true;
      pauseWhenReady = false;
      if (missing !== null) reassign(pad.index);
      else if (phase === 'join' && !dialogOpen() && pads.includes(null)) join(pad.index);
      else if (phase === 'menu') $('menu-status').textContent = defaultStatus();
    },
    onDisconnect(index, remaining) {
      padConnected = remaining > 0;
      const player = team === 2 ? pads.indexOf(index) : -1;
      if (player >= 0) pads[player] = null;
      if (phase === 'menu') {
        if (!padConnected) $('menu-status').textContent = 'Kontroler został odłączony.';
      } else if (phase === 'join') {
        renderJoin();
      } else if (phase === 'treasure') {
        if (player >= 0) missing = player; // nothing to pause; the gamepad can come back at any time
      } else if (['question', 'hit', 'feedback'].includes(phase) && (player >= 0 || !padConnected)) {
        if (player >= 0) missing = player;
        if (phase === 'hit' && !dialogOpen()) pauseWhenReady = true;
        else pause();
      }
    },
  });

  // ---------- Parent panel ----------
  const parent = createParentPanel({
    profiles: () => saved.profiles,
    update,
    replaceProfiles(profiles) { update(() => { saved.profiles = profiles; }); },
    portrait, openDialog, closeDialog, showMenu,
    show(name) { phase = name; showScreen(name); scrollTo(0, 0); },
  });
  $('parent-open').addEventListener('click', parent.open);

  // ---------- Setup of the page ----------
  for (const type of ['pointerdown', 'pointerup', 'keydown']) document.addEventListener(type, audio.wake, true);
  $('menu-monsters').innerHTML = Art.monsters.map((m) => m.art).join('');
  $('one-player').addEventListener('click', () => choosePlayers(1));
  $('two-players').addEventListener('click', () => choosePlayers(2));
  $('join-shared').addEventListener('click', () => showWho(0));
  $('join-back').addEventListener('click', showMenu);
  $('who-back').addEventListener('click', leaveChoice);
  $('path-back').addEventListener('click', leaveChoice);
  for (const slot of SLOTS) answerButton(slot).addEventListener('click', () => answer(slot));
  $('listen').addEventListener('click', sayQuestion);
  $('continue').addEventListener('click', () => { if (phase === 'feedback' && ready()) continueAfterFeedback(); });
  $('menu-sound').textContent = soundLabel();
  $('menu-sound').addEventListener('click', toggleSound);
  $('menu-motion').textContent = motionLabel();
  $('menu-motion').addEventListener('click', toggleMotion);
  // Settings changed in another tab.
  addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    load();
    $('menu-sound').textContent = soundLabel();
    $('menu-motion').textContent = motionLabel();
    if (phase === 'who') showWho(choosing);
    else if (phase === 'path') showPath(choosing);
    else if (phase === 'parent' && !dialogOpen()) parent.render();
  });
  $('credits').addEventListener('click', showCredits);
  $('fullscreen').hidden = !document.fullscreenEnabled;
  $('fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    // Browsers may refuse full screen when the click came from a gamepad.
    else document.documentElement.requestFullscreen().catch(() => {
      $('menu-status').textContent = 'Kliknij ten przycisk myszą albo naciśnij F11.';
    });
  });
  showMenu();
})();
