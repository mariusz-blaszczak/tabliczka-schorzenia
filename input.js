// Turns gamepad and keyboard input into named actions:
// a, b, x, y, lb, rb, start, up, down, left, right.
(function () {
  'use strict';

  const BUTTONS = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'lb', 5: 'rb', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
  const STICK_ON = 0.6;
  const STICK_OFF = 0.4;

  function readPressed(pad, before) {
    const pressed = new Set();
    pad.buttons.forEach((button, i) => {
      if (button.pressed && BUTTONS[i]) pressed.add(BUTTONS[i]);
    });
    const [x = 0, y = 0] = pad.axes;
    // Separate on/off thresholds stop a wobbling stick from firing repeatedly.
    const tilt = (name, value) => {
      if (value > (before && before.has(name) ? STICK_OFF : STICK_ON)) pressed.add(name);
    };
    if (Math.abs(x) >= Math.abs(y)) { tilt('left', -x); tilt('right', x); }
    else { tilt('up', -y); tilt('down', y); }
    return pressed;
  }

  function startInput({ onAction, onConnect, onDisconnect }) {
    const known = new Map(); // gamepad index -> actions held in the previous frame
    let lastPad = null;

    function poll() {
      const pads = [...navigator.getGamepads()].filter((p) => p && p.connected);
      for (const index of [...known.keys()]) {
        if (!pads.some((p) => p.index === index)) {
          known.delete(index);
          if (lastPad === index) lastPad = null;
          onDisconnect(index, known.size);
        }
      }
      for (const pad of pads) {
        const before = known.get(pad.index);
        const pressed = readPressed(pad, before);
        known.set(pad.index, pressed);
        // The press that reveals the gamepad only connects it.
        if (!before) { lastPad = pad.index; onConnect(pad); continue; }
        if (!document.hasFocus()) continue;
        for (const action of pressed) {
          if (!before.has(action)) { lastPad = pad.index; onAction(action, 'pad', pad.index); }
        }
      }
      requestAnimationFrame(poll);
    }
    if (navigator.getGamepads) requestAnimationFrame(poll);

    const KEYS = {
      ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
      Escape: 'start', r: 'lb', a: 'a', b: 'b', x: 'x', y: 'y',
    };
    document.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target.closest('input, select')) return; // typing in the parent panel
      const action = KEYS[event.key] || KEYS[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      if (!event.repeat) onAction(action, 'key', null);
    });

    return {
      // Without an index, shakes the gamepad used most recently.
      rumble(index = null) {
        const target = index === null ? lastPad : index;
        const pad = target !== null && navigator.getGamepads()[target];
        const motor = pad && pad.vibrationActuator;
        if (!motor || !motor.playEffect) return;
        motor.playEffect('dual-rumble', { duration: 200, strongMagnitude: 0.6, weakMagnitude: 0.4 }).catch(() => {});
      },
    };
  }

  window.startInput = startInput;
})();
