(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SLOTS = ['y', 'x', 'b', 'a'];
  const ALL_TABLES = [2, 3, 4, 5, 6, 7, 8, 9, 10];
  const STORAGE_KEY = 'potworna-tabliczka';
  const HIT_TIME = 1100;
  const QUESTION_GUARD = 250; // ignores a press left over from the previous answer
  const SCREEN_GUARD = 600; // gives time to notice a new panel before it can be dismissed
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- Saved progress ----------
  const saved = { tables: [2, 3, 4, 5], weights: {}, sound: true };
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    if (Array.isArray(data.tables)) saved.tables = ALL_TABLES.filter((n) => data.tables.includes(n));
    if (typeof data.sound === 'boolean') saved.sound = data.sound;
    for (const [key, value] of Object.entries(data.weights || {})) {
      if (value >= 1 && value <= 10) saved.weights[key] = value;
    }
  } catch { /* storage unavailable or damaged: play with defaults */ }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* play without saving */ }
  }

  // ---------- Sound ----------
  let audio = null;
  function play(notes, type = 'triangle') {
    if (!saved.sound || !window.AudioContext) return;
    audio = audio || new AudioContext();
    if (audio.state !== 'running') audio.resume().catch(() => {});
    notes.forEach(([frequency, at, length]) => {
      const t = audio.currentTime + at;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type;
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + length);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + length);
    });
  }
  const sounds = {
    hit: () => play([[523, 0, 0.12], [784, 0.09, 0.2]]),
    double: () => play([[523, 0, 0.1], [659, 0.08, 0.1], [1047, 0.16, 0.3]]),
    hurt: () => play([[220, 0, 0.18], [165, 0.13, 0.28]]),
    win: () => play([[523, 0, 0.16], [659, 0.14, 0.16], [784, 0.28, 0.16], [1047, 0.42, 0.45]]),
    lose: () => play([[392, 0, 0.22], [330, 0.2, 0.22], [262, 0.4, 0.45]]),
  };
  const soundLabel = () => (saved.sound ? 'Dźwięk: włączony' : 'Dźwięk: wyłączony');
  function toggleSound() {
    saved.sound = !saved.sound;
    save();
    $('menu-sound').textContent = soundLabel();
    if (saved.sound) sounds.hit();
  }

  // ---------- State ----------
  // phase: menu | question | hit | feedback
  let phase = 'menu';
  let battle = null;
  let picker = null;
  let question = null;
  let acceptAt = 0;
  let pauseWhenReady = false;
  let padConnected = false;

  const guard = (ms) => { acceptAt = performance.now() + ms; };
  const ready = () => performance.now() >= acceptAt;
  const dialogOpen = () => !$('dialog').hidden;
  const focus = (el) => el.focus({ preventScroll: true });

  // ---------- Menu ----------
  const defaultStatus = () =>
    padConnected ? 'Kontroler gotowy. Wybieraj krzyżakiem, zatwierdzaj A.' : 'Masz kontroler? Naciśnij na nim dowolny przycisk.';

  function showMenu() {
    phase = 'menu';
    pauseWhenReady = false;
    closeDialog();
    $('battle').hidden = true;
    $('menu').hidden = false;
    $('menu-status').textContent = defaultStatus();
    focus($('start'));
  }

  function toggleTable(button, n) {
    const on = !saved.tables.includes(n);
    saved.tables = ALL_TABLES.filter((t) => (t === n ? on : saved.tables.includes(t)));
    button.setAttribute('aria-pressed', on);
    save();
  }

  function startGame() {
    if (!saved.tables.length) {
      $('menu-status').textContent = 'Wybierz przynajmniej jedną liczbę.';
      focus($('tables').firstElementChild);
      return;
    }
    picker = Logic.createPicker(saved.tables, saved.weights);
    $('menu').hidden = true;
    $('battle').hidden = false;
    enterBattle(Logic.startBattle());
  }

  // ---------- Battle ----------
  function enterBattle(next) {
    battle = next;
    closeDialog();
    const monster = Art.monsters[battle.monster];
    $('monster').innerHTML = monster.art;
    $('monster-name').textContent = monster.name;
    renderHealth();
    askQuestion();
  }

  const HEART = '<svg viewBox="0 0 24 24" class="CLASS"><path d="M12 21C5 15 2 12 2 8a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 4-3 7-10 13z"/></svg>';
  function renderHealth() {
    const maxMonster = Logic.MONSTER_HP[battle.monster];
    const repeat = (max, hp, html) =>
      Array.from({ length: max }, (_, i) => html.replace('CLASS', i < hp ? '' : 'lost')).join('');
    $('player-hp').innerHTML = repeat(Logic.PLAYER_HP, battle.playerHp, HEART);
    $('player-hp').setAttribute('aria-label', `Twoje HP: ${battle.playerHp} z ${Logic.PLAYER_HP}`);
    $('monster-hp').innerHTML = repeat(maxMonster, battle.monsterHp, '<i class="CLASS"></i>');
    $('monster-hp').setAttribute('aria-label', `HP potwora: ${battle.monsterHp} z ${maxMonster}`);
    $('streak').textContent = battle.streak % 3 === 2 ? 'Następny cios podwójny!' : '';
  }

  const answerButton = (slot) => document.querySelector(`[data-slot="${slot}"]`);

  function askQuestion() {
    question = picker.next();
    phase = 'question';
    $('feedback').hidden = true;
    $('answers').hidden = false;
    $('question').textContent = `${question.x} × ${question.y}`;
    SLOTS.forEach((slot, i) => {
      const button = answerButton(slot);
      button.classList.remove('good', 'bad');
      button.querySelector('span').textContent = question.answers[i];
    });
    if (document.activeElement) document.activeElement.blur();
    guard(QUESTION_GUARD);
    if (pauseWhenReady) pause();
  }

  function answer(slot) {
    if (phase !== 'question' || dialogOpen() || !ready()) return;
    phase = 'hit';
    const value = question.answers[SLOTS.indexOf(slot)];
    const correct = value === question.product;
    picker.record(question.key, correct);
    save();
    battle = Logic.applyAnswer(battle, correct);
    answerButton(slot).classList.add(correct ? 'good' : 'bad');

    if (correct) {
      (battle.damage > 1 ? sounds.double : sounds.hit)();
      attack($('hero'), $('monster'), 1);
      setTimeout(battle.monsterHp === 0 ? monsterDefeated : askQuestion, HIT_TIME);
    } else {
      sounds.hurt();
      input.rumble();
      attack($('monster'), $('hero'), -1);
      setTimeout(showFeedback, HIT_TIME);
    }
    renderHealth();
  }

  function showFeedback() {
    phase = 'feedback';
    $('feedback-title').textContent = `${question.x} × ${question.y} to ${question.product}`;
    $('hint').textContent = question.hint;
    // Facts with 1 or 10 have no easier steps to show.
    const trivial = question.hint.split('=').length === 2;
    $('hint').hidden = trivial;
    document.querySelector('.feedback-label').hidden = trivial;
    $('answers').hidden = true;
    $('feedback').hidden = false;
    focus($('continue'));
    guard(SCREEN_GUARD);
    if (pauseWhenReady) pause();
  }

  function continueAfterFeedback() {
    if (battle.playerHp > 0) return askQuestion();
    sounds.lose();
    openDialog({
      art: Art.monsters[battle.monster].art,
      title: 'Tym razem wygrał potwór',
      text: 'Odzyskujesz wszystkie serca i możesz spróbować jeszcze raz.',
      buttons: [['Jeszcze raz!', () => enterBattle(Logic.startBattle(battle.monster))], ['Wróć do menu', showMenu]],
    });
  }

  function monsterDefeated() {
    sounds.win();
    const name = Art.monsters[battle.monster].name;
    if (battle.monster === Logic.MONSTER_HP.length - 1) {
      openDialog({
        art: Art.hero,
        title: 'Wszystkie potwory pokonane!',
        text: `${name} oddaje koronę. Brawo!`,
        buttons: [['Zagraj od nowa', () => enterBattle(Logic.startBattle())], ['Wróć do menu', showMenu]],
      });
      return;
    }
    const next = Logic.nextBattle(battle);
    openDialog({
      art: Art.monsters[next.monster].art,
      title: `${name} pokonany!`,
      text: `Teraz czeka na ciebie ${Art.monsters[next.monster].name}.`,
      buttons: [['Walcz dalej', () => enterBattle(next)], ['Wróć do menu', showMenu]],
    });
  }

  // ---------- Animation ----------
  function attack(from, to, direction) {
    const label = document.createElement('span');
    label.className = 'damage';
    label.textContent = `−${battle.damage}`;
    if (calm.matches) {
      to.append(label);
      setTimeout(() => label.remove(), HIT_TIME - 100);
      return;
    }
    from.animate([{ transform: 'none' }, { transform: `translateX(${direction * 14}%)` }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });

    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const star = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    star.setAttribute('viewBox', '0 0 24 24');
    star.setAttribute('class', 'star');
    star.innerHTML = `<path d="M12 1l3 8 8 .5-6.500 5 2.500 8-7-4.500-7 4.500 2.500-8L1 9.500 9 9z" fill="${direction > 0 ? '#f5c242' : '#c93a3a'}" stroke="#1f2a44"/>`;
    document.body.append(star);
    const centre = (r) => `translate(${r.left + r.width / 2}px, ${r.top + r.height / 2}px) translate(-50%, -50%)`;
    star.style.left = star.style.top = 0;
    star.animate([{ transform: `${centre(a)} rotate(0)` }, { transform: `${centre(b)} rotate(${direction * 360}deg)` }], { duration: 330, easing: 'ease-in' })
      .finished.then(() => {
        star.remove();
        to.append(label);
        label.animate([{ transform: 'translate(-50%, 30%)', opacity: 1 }, { transform: 'translate(-50%, -60%)', opacity: 0 }], { duration: 750, easing: 'ease-out' })
          .finished.then(() => label.remove(), () => label.remove());
        const gone = battle.monsterHp === 0 && direction > 0;
        to.animate(gone
          ? [{ transform: 'none', opacity: 1 }, { transform: 'translateY(30%) scale(1.1, .3)', opacity: 0 }]
          : [0, 5, -5, 3, 0].map((x) => ({ transform: `translateX(${x}%)` })),
        { duration: gone ? 600 : 320, fill: gone ? 'forwards' : 'none' })
          .finished.then((animation) => { if (gone) { to.innerHTML = ''; animation.cancel(); } }, () => {});
      }, () => star.remove());
  }

  // ---------- Dialog ----------
  function openDialog({ art = '', title, text, buttons }) {
    $('dialog-art').innerHTML = art;
    $('dialog-title').textContent = title;
    $('dialog-text').textContent = text;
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
    $('dialog').hidden = true;
    $('battle').inert = false;
  }

  let paused = false;
  function pause() {
    pauseWhenReady = false;
    if (dialogOpen()) return;
    paused = true;
    openDialog({
      title: 'Pauza',
      text: padConnected ? 'Potwór grzecznie czeka.' : 'Potwór grzecznie czeka. Kontroler nie jest podłączony.',
      buttons: [
        ['Wracam do walki', resume],
        [soundLabel(), (button) => { toggleSound(); button.textContent = soundLabel(); }],
        ['Wróć do menu', () => { paused = false; showMenu(); }],
      ],
    });
    guard(QUESTION_GUARD);
  }
  function resume() {
    paused = false;
    closeDialog();
    if (phase === 'feedback') focus($('continue'));
    guard(QUESTION_GUARD);
  }

  // ---------- Input ----------
  function moveFocus(direction) {
    const layer = dialogOpen() ? $('dialog') : phase === 'menu' ? $('menu') : $('feedback');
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

  const KEY_SLOTS = { up: 'y', left: 'x', right: 'b', down: 'a' };
  function onAction(action, source) {
    if (action === 'start') {
      if (dialogOpen()) { if (paused && ready()) resume(); }
      else if (phase === 'question' || phase === 'feedback') pause();
      return;
    }
    if (!dialogOpen() && phase === 'hit') return;
    if (!dialogOpen() && phase === 'question') {
      // Arrow keys mirror the on-screen layout; the D-pad does not answer, to avoid accidents.
      const slot = SLOTS.includes(action) ? action : source === 'key' && KEY_SLOTS[action];
      if (slot) answer(slot);
      return;
    }
    if (action in KEY_SLOTS) moveFocus(action);
    else if (action === 'a' && ready()) {
      const current = document.activeElement;
      if (current && current.matches('button')) current.click();
      else moveFocus('down');
    }
  }

  const input = startInput({
    onAction,
    onConnect() {
      padConnected = true;
      pauseWhenReady = false;
      if (phase === 'menu') $('menu-status').textContent = defaultStatus();
    },
    onDisconnect(remaining) {
      padConnected = remaining > 0;
      if (padConnected) return;
      if (phase === 'menu') $('menu-status').textContent = 'Kontroler został odłączony.';
      else if (phase === 'hit') pauseWhenReady = true;
      else pause();
    },
  });

  // ---------- Setup ----------
  $('hero').innerHTML = Art.hero;
  $('menu-monsters').innerHTML = Art.monsters.map((m) => m.art).join('');
  for (const n of ALL_TABLES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = n;
    button.setAttribute('aria-pressed', saved.tables.includes(n));
    button.addEventListener('click', () => toggleTable(button, n));
    $('tables').append(button);
  }
  for (const slot of SLOTS) answerButton(slot).addEventListener('click', () => answer(slot));
  $('start').addEventListener('click', startGame);
  $('continue').addEventListener('click', () => { if (phase === 'feedback' && ready()) continueAfterFeedback(); });
  $('menu-sound').textContent = soundLabel();
  $('menu-sound').addEventListener('click', toggleSound);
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
