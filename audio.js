// Sound effects (sounds.js) and spoken symbols (speech.js).
(function () {
  'use strict';

  const BREATH = 0.15; // pause between battle sounds and speech, in seconds

  function createAudio({ effectsOn }) {
    let context = null;
    const effects = {}; // group name -> list of decoded recordings
    const speech = {}; // symbol -> decoded recording
    const lastPlayed = {};
    let busyUntil = 0; // when the last battle sound ends
    let speaking = null;

    const decode = (base64) =>
      context.decodeAudioData(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer);

    function load() {
      for (const [group, clips] of Object.entries(Samples)) {
        effects[group] = [];
        for (const clip of clips) decode(clip).then((buffer) => effects[group].push(buffer), () => {});
      }
      for (const [symbol, clip] of Object.entries(Speech)) {
        speech[symbol] = decode(clip);
        speech[symbol].catch(() => {});
      }
    }

    // Called on every input, so audio is already running when the first sound is needed.
    function wake() {
      if (!window.AudioContext) return;
      if (!context) {
        context = new AudioContext({ latencyHint: 'balanced' }); // larger buffer, fewer Bluetooth dropouts
        // A hum too low to hear keeps Bluetooth speakers from sleeping and swallowing short sounds.
        // It must be strong enough to survive Bluetooth compression and the speaker's silence detection.
        const hum = context.createOscillator();
        const level = context.createGain();
        hum.frequency.value = 30;
        level.gain.value = 0.01;
        hum.connect(level).connect(context.destination);
        hum.start();
        load();
      }
      if (context.state !== 'running') context.resume().catch(() => {});
    }

    function whenRunning(makeSound) {
      if (!window.AudioContext) return;
      wake();
      if (context.state === 'running') { makeSound(); return; }
      // Still starting: play once ready, unless the moment has passed.
      const asked = performance.now();
      context.resume().then(() => { if (performance.now() - asked < 400) makeSound(); }, () => {});
    }
    const effect = (makeSound) => { if (effectsOn()) whenRunning(makeSound); };

    function start(buffer, volume, at) {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = volume;
      source.connect(gain).connect(context.destination);
      source.start(at);
      return source;
    }

    // Plays a random recording from the group, avoiding the same one twice in a row.
    const sample = (group, volume, delay = 0) => effect(() => {
      const all = effects[group];
      const choices = all.length > 1 ? all.filter((b) => b !== lastPlayed[group]) : all;
      if (!choices.length) return;
      const buffer = choices[Math.floor(Math.random() * choices.length)];
      lastPlayed[group] = buffer;
      const at = context.currentTime + delay;
      busyUntil = Math.max(busyUntil, at + buffer.duration);
      start(buffer, volume, at);
    });

    const play = (notes) => effect(() => {
      for (const [frequency, at, length] of notes) {
        const t = context.currentTime + at;
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = 'triangle';
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + length);
        osc.connect(gain).connect(context.destination);
        osc.start(t);
        osc.stop(t + length);
        busyUntil = Math.max(busyUntil, t + length);
      }
    });

    let request = 0;
    function hush() {
      request++;
      if (speaking) speaking.stop();
      speaking = null;
    }
    // Reads a symbol aloud once battle sounds have finished. Works even with effects turned off,
    // because the letter game cannot be played without it.
    function speak(symbol) {
      hush();
      const mine = request;
      whenRunning(async () => {
        const buffer = await speech[symbol];
        if (mine !== request) return;
        speaking = start(buffer, 0.95, Math.max(context.currentTime, busyUntil + BREATH));
      });
    }

    return {
      wake, speak, hush,
      // The cry starts just after the blow, so both can be heard.
      blow(voice, beaten) {
        sample('sword', 0.35);
        sample(beaten ? 'monsterBeaten' : voice, 0.55, 0.08);
      },
      knightHurt: (beaten) => sample(beaten ? 'knightBeaten' : 'knightHurt', 0.7),
      chime: () => play([[523, 0, 0.12], [784, 0.09, 0.2]]),
      win: () => play([[523, 0, 0.16], [659, 0.14, 0.16], [784, 0.28, 0.16], [1047, 0.42, 0.45]]),
      lose: () => play([[392, 0, 0.22], [330, 0.2, 0.22], [262, 0.4, 0.45]]),
    };
  }

  window.createAudio = createAudio;
})();
