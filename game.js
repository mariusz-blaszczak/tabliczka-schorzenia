(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SLOTS = ['y', 'x', 'b', 'a'];
  const ALL_TABLES = [2, 3, 4, 5, 6, 7, 8, 9, 10];
  const STORAGE_KEY = 'potworna-tabliczka';
  const HIT_TIME = 1100;
  const QUESTION_GUARD = 250; // ignores a press left over from the previous answer
  const SCREEN_GUARD = 600; // gives time to notice a new panel before it can be dismissed
  const systemCalm = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- Saved progress ----------
  const saved = { tables: [2, 3, 4, 5], weights: {}, sound: true, motion: null }; // motion null: follow the system setting
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    if (Array.isArray(data.tables)) saved.tables = ALL_TABLES.filter((n) => data.tables.includes(n));
    if (typeof data.sound === 'boolean') saved.sound = data.sound;
    if (typeof data.motion === 'boolean') saved.motion = data.motion;
    for (const [key, value] of Object.entries(data.weights || {})) {
      if (value >= 1 && value <= 10) saved.weights[key] = value;
    }
  } catch { /* storage unavailable or damaged: play with defaults */ }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* play without saving */ }
  }

  // ---------- Sound ----------
  let audio = null;
  // Called on every input, so audio is already running when the first blow lands.
  function wakeAudio() {
    if (!saved.sound || !window.AudioContext) return;
    if (!audio) {
      audio = new AudioContext({ latencyHint: 'balanced' }); // larger buffer, fewer Bluetooth dropouts
      // A hum too low to hear keeps Bluetooth speakers from sleeping and swallowing short sounds.
      // It must be strong enough to survive Bluetooth compression and the speaker's silence detection.
      const hum = audio.createOscillator();
      const level = audio.createGain();
      hum.frequency.value = 30;
      level.gain.value = 0.01;
      hum.connect(level).connect(audio.destination);
      hum.start();
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  }
  function withAudio(makeSound) {
    if (!saved.sound || !window.AudioContext) return;
    wakeAudio();
    if (audio.state === 'running') { makeSound(); return; }
    // Still starting: play once ready, unless the moment has passed.
    const asked = performance.now();
    audio.resume().then(() => { if (performance.now() - asked < 400) makeSound(); }, () => {});
  }
  const play = (notes, type) => withAudio(() => playNotes(notes, type));
  const cry = (voice) => withAudio(() => playCry(voice));

  function playNotes(notes, type = 'triangle') {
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
  // A cartoon voice: a buzzing tone shaped by two filters that glide like a mouth closing ("aaa-uuu").
  function playCry({ pitch, rise = 1.35, fall = 0.6, length, wobble = 0, volume = 0.5 }) {
    const t = audio.currentTime;
    const end = t + length;
    const voice = audio.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(pitch, t);
    voice.frequency.exponentialRampToValueAtTime(pitch * rise, t + length * 0.2);
    voice.frequency.exponentialRampToValueAtTime(pitch * fall, end);
    if (wobble) {
      const lfo = audio.createOscillator();
      const depth = audio.createGain();
      lfo.frequency.value = 11;
      depth.gain.value = pitch * wobble;
      lfo.connect(depth).connect(voice.frequency);
      lfo.start(t);
      lfo.stop(end);
    }
    const out = audio.createGain();
    out.gain.setValueAtTime(0.001, t);
    out.gain.exponentialRampToValueAtTime(volume, t + 0.03);
    out.gain.setValueAtTime(volume, t + length * 0.5);
    out.gain.exponentialRampToValueAtTime(0.001, end);
    for (const [open, closed] of [[850, 350], [1300, 750]]) {
      const mouth = audio.createBiquadFilter();
      mouth.type = 'bandpass';
      mouth.Q.value = 4;
      mouth.frequency.setValueAtTime(open, t);
      mouth.frequency.exponentialRampToValueAtTime(closed, end);
      voice.connect(mouth).connect(out);
    }
    out.connect(audio.destination);
    voice.start(t);
    voice.stop(end);
  }
  const monsterVoice = () => Art.monsters[battle.monster].voice;
  const cries = {
    monsterHurt: () => cry({ pitch: monsterVoice(), length: 0.45, wobble: 0.06 }),
    monsterBeaten: () => cry({ pitch: monsterVoice() * 1.2, fall: 0.35, length: 1, wobble: 0.14 }),
    playerHurt: () => cry({ pitch: 390, rise: 1.25, fall: 0.75, length: 0.32 }),
    playerBeaten: () => cry({ pitch: 400, fall: 0.45, length: 0.9, wobble: 0.05 }),
  };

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
    else if (audio) audio.suspend().catch(() => {});
  }

  // ---------- Motion ----------
  const isCalm = () => (saved.motion === null ? systemCalm.matches : !saved.motion);
  const motionLabel = () => (isCalm() ? 'Animacje: wyłączone' : 'Animacje: włączone');
  function toggleMotion() {
    saved.motion = isCalm();
    save();
    $('menu-motion').textContent = motionLabel();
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
      const length = swordAttack(battle.damage, () => {
        (battle.damage > 1 ? sounds.double : sounds.hit)();
        (battle.monsterHp === 0 ? cries.monsterBeaten : cries.monsterHurt)();
        renderHealth();
      });
      setTimeout(battle.monsterHp === 0 ? monsterDefeated : askQuestion, length);
    } else {
      monsterAttack(() => {
        sounds.hurt();
        (battle.playerHp === 0 ? cries.playerBeaten : cries.playerHurt)();
        input.rumble();
        renderHealth();
      });
      setTimeout(showFeedback, HIT_TIME);
    }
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
  function swordAttack(blows, onImpact) {
    const target = $('monster');
    if (isCalm()) {
      onImpact();
      showDamage(target);
      return HIT_TIME;
    }
    const FIRST_BLOW = 520;
    const BETWEEN = 340;
    const lastBlow = FIRST_BLOW + BETWEEN * (blows - 1);
    const knight = drawing($('hero'));
    const monster = drawing(target);
    const headY = monster.top + Art.monsters[battle.monster].head * monster.unit;
    // The knight shrinks a little around the shoulder (126, 114) to stay on screen while in the air.
    // In the final pose the middle of the blade is then at about (189, 128), and it sinks slightly into the head.
    const dx = monster.x - knight.x - 89 * knight.unit;
    const dy = headY + 12 * monster.unit - (knight.top + 128 * knight.unit);
    $('hero').style.transformOrigin = `calc(50% + ${26 * knight.unit}px) calc(50% + ${14 * knight.unit}px)`;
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
    animateAt($('hero'), body);
    animateAt($('hero').querySelector('.sword-arm'), arm);
    animateAt($('hero').querySelector('.shadow'), [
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
    if (!last) { sounds.hit(); cries.monsterHurt(); }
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

  function monsterAttack(onImpact) {
    const hero = $('hero');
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
    wakeAudio();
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
      wakeAudio();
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
  for (const type of ['pointerdown', 'pointerup', 'keydown']) document.addEventListener(type, wakeAudio, true);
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
  $('menu-motion').textContent = motionLabel();
  $('menu-motion').addEventListener('click', toggleMotion);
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
