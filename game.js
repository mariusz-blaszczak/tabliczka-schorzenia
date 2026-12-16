(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SLOTS = ['y', 'x', 'b', 'a'];
  const ALL_TABLES = [2, 3, 4, 5, 6, 7, 8, 9, 10];
  const ALL_SYMBOLS = Object.values(Logic.SYMBOL_GROUPS).flat();
  const STORAGE_KEY = 'potworna-tabliczka';
  const HIT_TIME = 1100;
  const QUESTION_GUARD = 250; // ignores a press left over from the previous answer
  const SCREEN_GUARD = 600; // gives time to notice a new panel before it can be dismissed
  const REPEAT_SPEECH = 6000;
  const CELEBRATION_TIME = 1400;
  const systemCalm = matchMedia('(prefers-reduced-motion: reduce)');

  const TEAM = [
    { id: 'robert', name: 'Robert', of: 'Roberta' },
    { id: 'edzio', name: 'Edzio', of: 'Edzia' },
  ];

  // ---------- Saved settings and progress ----------
  const saved = {
    sound: true,
    motion: null, // null: follow the system setting
    players: [
      { mode: 'table', tables: [2, 3, 4, 5], symbols: [...'AEIOUY'], weights: {} },
      { mode: 'symbols', tables: [2, 3, 4, 5], symbols: [...'AEIOUY'], weights: {} },
    ],
  };
  let canSave = true;
  // Updates `saved` in place: a running battle holds on to the weights objects.
  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
      if (typeof data.sound === 'boolean') saved.sound = data.sound;
      if (typeof data.motion === 'boolean') saved.motion = data.motion;
      // Before two-player mode the tables and weights were stored at the top level.
      const stored = Array.isArray(data.players) ? data.players : [data];
      saved.players.forEach((player, i) => {
        const from = stored[i] || {};
        if (from.mode === 'table' || from.mode === 'symbols') player.mode = from.mode;
        if (Array.isArray(from.tables)) player.tables = ALL_TABLES.filter((n) => from.tables.includes(n));
        if (Array.isArray(from.symbols)) player.symbols = ALL_SYMBOLS.filter((s) => from.symbols.includes(s));
        for (const [key, value] of Object.entries(from.weights || {})) {
          if (value >= 1 && value <= 10) player.weights[key] = value;
        }
      });
    } catch { /* storage unavailable or damaged: keep the current values */ }
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { canSave = false; }
    $('menu-storage').hidden = canSave;
  }
  // Another tab may have saved something since the last read, so every change starts from the stored values.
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
  // phase: menu | join | setup | question | hit | feedback
  let phase = 'menu';
  let team = 1; // number of players
  let pads = [null, null]; // gamepad index of each player in a two-player game
  let missing = null; // player whose gamepad was disconnected
  let setupPlayer = 0;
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
  const knightId = (i) => (team === 1 ? 'solo' : TEAM[i].id);
  const knightArt = (i) => Art.knights[knightId(i)];
  const hero = (i) => $(`hero-${i}`);
  const modeOf = (i) => saved.players[i].mode;

  function showScreen(name) {
    for (const id of ['menu', 'join', 'setup', 'battle']) $(id).hidden = id !== name;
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
    team = count;
    pads = [null, null];
    if (count === 2) showJoin();
    else showSetup(0);
  }

  // ---------- Joining: each player presses A on their own gamepad ----------
  function showJoin() {
    phase = 'join';
    showScreen('join');
    TEAM.forEach((_, i) => { $(`join-art-${i}`).innerHTML = knightArt(i); });
    renderJoin();
    unfocus();
    guard(QUESTION_GUARD);
  }

  function renderJoin() {
    const next = pads.indexOf(null);
    TEAM.forEach((_, i) => {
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
    setTimeout(() => { if (phase === 'join') showSetup(0); }, 700);
  }

  // ---------- Setup: what each player practises ----------
  function showSetup(player) {
    phase = 'setup';
    setupPlayer = player;
    showScreen('setup');
    $('setup').dataset.team = team === 2 ? TEAM[player].id : '';
    $('setup-art').innerHTML = knightArt(player);
    $('setup-title').textContent = team === 2 ? TEAM[player].name : 'Co ćwiczymy?';
    $('setup-next').textContent = team === 2 && player === 0 ? 'Dalej' : 'Do walki!';
    renderSetup();
    focus($('setup-next'));
    guard(QUESTION_GUARD);
  }

  function tile(label, pressed, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-pressed', pressed);
    button.addEventListener('click', () => onClick(button));
    return button;
  }

  // Keeps the list in its original order when an item is switched on or off.
  const toggled = (all, chosen, items, on) =>
    all.filter((x) => (items.includes(x) ? on : chosen.includes(x)));

  function renderSetup() {
    const player = saved.players[setupPlayer];
    $('setup-status').textContent = '';
    for (const mode of ['table', 'symbols']) {
      $(`mode-${mode}`).setAttribute('aria-pressed', player.mode === mode);
      $(`range-${mode}`).hidden = player.mode !== mode;
    }
    $('tables').replaceChildren(...ALL_TABLES.map((n) => tile(n, player.tables.includes(n), (button) => {
      update(() => { player.tables = toggled(ALL_TABLES, player.tables, [n], !player.tables.includes(n)); });
      button.setAttribute('aria-pressed', player.tables.includes(n));
    })));

    const labels = { letters: 'Litery', polish: 'Polskie litery', numbers: 'Liczby' };
    $('range-symbols').replaceChildren(...Object.entries(Logic.SYMBOL_GROUPS).map(([group, symbols]) => {
      const row = document.createElement('div');
      row.className = 'symbol-group';
      const tiles = document.createElement('div');
      tiles.className = 'tiles';
      const allOn = () => symbols.every((s) => player.symbols.includes(s));
      const toggle = (items) => {
        update(() => {
          const on = !items.every((s) => player.symbols.includes(s));
          player.symbols = toggled(ALL_SYMBOLS, player.symbols, items, on);
        });
        symbols.forEach((s, i) => tiles.children[i].setAttribute('aria-pressed', player.symbols.includes(s)));
        whole.setAttribute('aria-pressed', allOn());
      };
      const whole = tile(labels[group], allOn(), () => toggle(symbols));
      whole.className = 'whole';
      tiles.append(...symbols.map((s) => tile(s, player.symbols.includes(s), () => {
        toggle([s]);
        if (player.symbols.includes(s)) audio.speak(s);
      })));
      row.append(whole, tiles);
      return row;
    }));
  }

  function setMode(mode) {
    update(() => { saved.players[setupPlayer].mode = mode; });
    renderSetup();
  }

  function finishSetup() {
    const player = saved.players[setupPlayer];
    if (player.mode === 'table' && !player.tables.length) {
      $('setup-status').textContent = 'Wybierz przynajmniej jedną liczbę.';
      return;
    }
    if (player.mode === 'symbols' && !Logic.canPlaySymbols(player.symbols)) {
      $('setup-status').textContent = player.symbols.length < Logic.MIN_SYMBOLS
        ? `Wybierz przynajmniej ${Logic.MIN_SYMBOLS} znaki.`
        : 'Dodaj jeszcze jeden znak: Ó i U brzmią tak samo.';
      return;
    }
    if (team === 2 && setupPlayer === 0) showSetup(1);
    else startGame();
  }

  function leaveSetup() {
    if (setupPlayer === 1) showSetup(0);
    else showMenu();
  }

  // ---------- Battle ----------
  function startGame() {
    pickers = saved.players.slice(0, team).map((player) => (player.mode === 'table'
      ? Logic.createTablePicker(player.tables, player.weights)
      : Logic.createSymbolPicker(player.symbols, player.weights)));
    $('battle').classList.toggle('duo', team === 2);
    $('fighter-1').hidden = team === 1;
    for (let i = 0; i < team; i++) {
      hero(i).innerHTML = knightArt(i);
      $(`name-${i}`).textContent = team === 1 ? 'Ty' : TEAM[i].name;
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
    $('battle').dataset.team = team === 2 ? TEAM[battle.turn].id : '';
    for (let i = 0; i < team; i++) $(`fighter-${i}`).classList.toggle('waiting', i !== battle.turn);
    const double = battle.players[battle.turn].streak % 3 === 2;
    $('turn').textContent = team === 2 ? `Teraz ${TEAM[battle.turn].name}!` : '';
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
    update(() => pickers[active].record(question.key, correct));
    battle = Logic.applyAnswer(battle, correct);
    answerButton(slot).classList.add(correct ? 'good' : 'bad');

    if (correct) {
      const length = swordAttack(active, battle.damage, () => {
        audio.blow(Art.monsters[battle.monster].voice, battle.monsterHp === 0);
        if (battle.revived !== null) audio.chime();
        renderHealth();
      });
      setTimeout(battle.monsterHp === 0 ? celebrate : nextTurn, length);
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
    if (battle.monster === Logic.MONSTER_HP.length - 1) {
      openDialog({
        art: battle.players.map((_, i) => knightArt(i)).join(''),
        title: 'Wszystkie potwory pokonane!',
        text: `${name} oddaje koronę. Brawo!`,
        buttons: [['Zagraj od nowa', startGame], ['Wróć do menu', showMenu]],
      });
      return;
    }
    const next = Logic.nextBattle(battle);
    openDialog({
      art: Art.monsters[next.monster].art,
      title: `${name} pokonany!`,
      text: `Teraz czeka na ${team === 2 ? 'was' : 'ciebie'} ${Art.monsters[next.monster].name}.`,
      buttons: [['Walcz dalej', () => enterBattle(next)], ['Wróć do menu', showMenu]],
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
    const size = Art.knightSizes[knightId(player)];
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
    $('battle').inert = true;
    $('dialog').hidden = false;
    focus($('dialog-buttons').firstElementChild);
    guard(SCREEN_GUARD);
  }
  function closeDialog() {
    paused = false;
    $('dialog').hidden = true;
    $('battle').inert = false;
  }

  let paused = false;
  function pauseText() {
    if (missing !== null) return `Pad ${TEAM[missing].of} jest odłączony. Podłącz go i naciśnij na nim dowolny przycisk.`;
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
        if (phase === 'setup') leaveSetup();
        else if (phase === 'join') showMenu();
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
      } else if (phase !== 'setup' && (player >= 0 || !padConnected)) {
        if (player >= 0) missing = player;
        if (phase === 'hit' && !dialogOpen()) pauseWhenReady = true;
        else pause();
      }
    },
  });

  // ---------- Setup of the page ----------
  for (const type of ['pointerdown', 'pointerup', 'keydown']) document.addEventListener(type, audio.wake, true);
  $('menu-monsters').innerHTML = Art.monsters.map((m) => m.art).join('');
  $('one-player').addEventListener('click', () => choosePlayers(1));
  $('two-players').addEventListener('click', () => choosePlayers(2));
  $('join-shared').addEventListener('click', () => showSetup(0));
  $('join-back').addEventListener('click', showMenu);
  $('mode-table').addEventListener('click', () => setMode('table'));
  $('mode-symbols').addEventListener('click', () => setMode('symbols'));
  $('setup-next').addEventListener('click', () => { if (ready()) finishSetup(); });
  $('setup-back').addEventListener('click', leaveSetup);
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
    if (phase === 'setup') renderSetup();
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
