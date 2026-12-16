// Inline SVG characters. `head` is the height (in viewBox units) where the sword lands,
// `voice` the group in sounds.js with the monster's cries. `gesture` maps the class of each
// moving part to its [time in ms, transform] keyframes.
(function () {
  'use strict';
  const INK = '#1f2a44';
  // A part of a character that moves on its own around the given point.
  const part = (name, x, y, body) => `<g class="${name}" style="transform-origin: ${x}px ${y}px">${body}</g>`;
  // Characters blink by squashing each `.eye` around its own centre.
  const blinking = (x, y, body) => part('eye', x, y, body);
  const eye = (x, y, r) => blinking(x, y,
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x - r * 0.25}" cy="${y + r * 0.1}" r="${r * 0.5}" fill="${INK}"/><circle cx="${x - r * 0.45}" cy="${y - r * 0.15}" r="${r * 0.16}" fill="#fff"/>`);
  const dotEye = (x, y) => blinking(x, y, `<circle cx="${x}" cy="${y}" r="5" fill="${INK}"/>`);
  // `.breath` and `.body` are layers of their own, so breathing and idle gestures never compete with the attack animations.
  const svg = (body, pose = '') => `<svg viewBox="0 0 200 200" aria-hidden="true">
    <ellipse class="shadow" cx="100" cy="188" rx="66" ry="9" fill="${INK}" opacity=".16"/><g class="${pose}"><g class="breath">${part('body', 100, 186, body)}</g></g></svg>`;

  const stalk = (d) => `<path d="${d}" stroke="#c9631c" stroke-width="7" stroke-linecap="round"/>`;
  const wiggle = (start, degrees) => [
    [0, 'rotate(0deg)'], [start, 'rotate(0deg)'], [start + 180, `rotate(${-degrees}deg)`], [start + 420, `rotate(${degrees}deg)`],
    [start + 660, `rotate(${-degrees * 0.7}deg)`], [start + 880, `rotate(${degrees * 0.4}deg)`], [start + 1080, 'rotate(0deg)'],
  ];

  const monsters = [
    { name: 'Glutek', head: 62, voice: 'glutek', gesture: {
      body: [[0, 'skewX(0deg) scale(1, 1)'], [180, 'skewX(0deg) scale(1.1, .86)'], [400, 'skewX(7deg) scale(.94, 1.08)'], [620, 'skewX(-6deg) scale(1.05, .94)'],
        [840, 'skewX(4deg) scale(.97, 1.04)'], [1060, 'skewX(-2deg) scale(1.02, .98)'], [1280, 'skewX(0deg) scale(1, 1)']],
      face: [[0, 'translate(0, 0)'], [260, 'translate(0, 5px)'], [480, 'translate(-6px, -3px)'], [700, 'translate(5px, 2px)'], [920, 'translate(-3px, 0)'], [1280, 'translate(0, 0)']],
    }, art: svg(`
      <path d="M28 184C20 120 44 62 100 62s82 58 72 122c-14 8-24-10-38-2s-22 8-34 0-22-8-34 0-26 10-38 2z" fill="#4fb477"/>
      <path d="M58 112c4-20 16-32 32-36" stroke="#a5e0b8" stroke-width="8" stroke-linecap="round" fill="none"/>
      ${part('face', 102, 130, `${eye(82, 116, 17)}${eye(124, 116, 17)}
      <path d="M78 148q24 20 48 0" stroke="${INK}" stroke-width="6" stroke-linecap="round" fill="none"/>`)}`) },
    { name: 'Rogaś', head: 52, voice: 'rogas', gesture: {
      trunk: [[0, 'translateY(0) rotate(0deg)'], [260, 'translateY(-5px) rotate(7deg)'], [360, 'translateY(4px) rotate(-2deg)'], [480, 'translateY(0) rotate(0deg)'],
        [740, 'translateY(-5px) rotate(7deg)'], [840, 'translateY(4px) rotate(-2deg)'], [1000, 'translateY(0) rotate(0deg)']],
      foot: [[0, 'translate(0, 0)'], [260, 'translate(-8px, -18px)'], [360, 'translate(0, 0)'], [480, 'translate(0, 0)'],
        [740, 'translate(-8px, -18px)'], [840, 'translate(0, 0)'], [1000, 'translate(0, 0)']],
    }, art: svg(`
      ${part('foot', 75, 186, '<rect x="62" y="158" width="26" height="28" rx="10" fill="#b93f63"/>')}<rect x="112" y="158" width="26" height="28" rx="10" fill="#b93f63"/>
      ${part('trunk', 125, 174, `<path d="M56 76C34 66 26 44 34 22c8 18 22 28 42 32zM144 76c22-10 30-32 22-54-8 18-22 28-42 32z" fill="#fff0cf"/>
      <circle cx="100" cy="112" r="62" fill="#e8668a"/>
      <path d="M70 84l26 10M130 84l-26 10" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
      ${eye(80, 108, 14)}${eye(120, 108, 14)}
      <path d="M72 138h56q-6 22-28 22t-28-22z" fill="${INK}"/><path d="M80 138h12l-6 11zM108 138h12l-6 11z" fill="#fff"/>`)}`) },
    { name: 'Trójoczek', head: 44, voice: 'trojoczek', gesture: {
      'stalk-left': wiggle(0, 13), 'stalk-middle': wiggle(120, 10), 'stalk-right': wiggle(240, 13),
    }, art: svg(`
      ${part('stalk-left', 72, 54, `${stalk('M72 54L60 22')}${eye(60, 22, 13)}`)}
      ${part('stalk-middle', 100, 46, `${stalk('M100 46V12')}${eye(100, 14, 13)}`)}
      ${part('stalk-right', 128, 54, `${stalk('M128 54l12-32')}${eye(140, 22, 13)}`)}
      <path d="M50 108q-30 6-34 36M150 108q30 6 34 36" stroke="#f08a3c" stroke-width="15" stroke-linecap="round" fill="none"/>
      <path d="M48 186V96a52 52 0 0 1 104 0v90l-17-12-17 12-18-12-18 12-17-12z" fill="#f08a3c"/>
      <circle cx="72" cy="120" r="8" fill="#ffb47a"/><circle cx="128" cy="120" r="8" fill="#ffb47a"/>
      <ellipse cx="100" cy="118" rx="14" ry="18" fill="${INK}"/><ellipse cx="100" cy="127" rx="8" ry="7" fill="#e8668a"/>`) },
    { name: 'Kłapacz', head: 58, voice: 'klapacz', gesture: {
      jaws: [[0, 'scaleY(1)'], [220, 'scaleY(1.14)'], [310, 'scaleY(.3)'], [380, 'scaleY(.3)'], [580, 'scaleY(1.14)'], [670, 'scaleY(.3)'], [740, 'scaleY(.3)'], [980, 'scaleY(1)']],
    }, art: svg(`
      <path d="M40 72l10-34 20 24 18-34 18 32 22-30 12 34 24-18-2 36z" fill="#1f6f9c"/>
      <rect x="24" y="62" width="152" height="122" rx="44" fill="#3d9fd1"/>
      ${eye(70, 86, 14)}${eye(130, 86, 14)}
      ${part('jaws', 100, 139, `<rect x="38" y="112" width="124" height="54" rx="22" fill="${INK}"/>
      <path d="M46 113h18l-9 17zM68 113h18l-9 17zM91 113h18l-9 17zM114 113h18l-9 17zM136 113h18l-9 17zM57 165h18l-9-16zM80 165h18l-9-16zM102 165h18l-9-16zM125 165h18l-9-16z" fill="#fff"/>`)}`) },
    { name: 'Król Razy', head: 44, voice: 'krol', gesture: {
      crown: [[0, 'translate(0, 0) rotate(0deg)'], [420, 'translate(5px, 3px) rotate(11deg)'], [700, 'translate(5px, 3px) rotate(11deg)'],
        [900, 'translate(0, -14px) rotate(-5deg)'], [1060, 'translate(0, 2px) rotate(0deg)'], [1200, 'translate(0, 0) rotate(0deg)']],
    }, art: svg(`
      <path d="M30 186q-16-70 24-104l92 0q40 34 24 104z" fill="#b5304b"/>
      <path d="M46 186C38 110 58 62 100 62s62 48 54 124z" fill="#7b5cc4"/>
      ${part('crown', 100, 64, '<path d="M58 64l-8-46 26 20 24-30 24 30 26-20-8 46z" fill="#f5c242"/><circle cx="100" cy="46" r="7" fill="#e8668a"/>')}
      <path d="M68 86l24 10M132 86l-24 10" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
      ${eye(80, 108, 14)}${eye(120, 108, 14)}
      <path d="M72 136q28-12 56 0-4 22-28 22t-28-22z" fill="${INK}"/><path d="M80 134l11-2-4 13zM120 134l-11-2 4 13z" fill="#fff"/>
      <path d="M90 168l20 14M110 168l-20 14" stroke="#f5c242" stroke-width="6" stroke-linecap="round"/>`) },
  ];

  const GLASSES = `
    <circle cx="97" cy="77" r="10" fill="#fff" fill-opacity=".45"/><circle cx="121" cy="77" r="10" fill="#fff" fill-opacity=".45"/>
    <path d="M87 77a10 10 0 1 0 20 0a10 10 0 1 0-20 0M111 77a10 10 0 1 0 20 0a10 10 0 1 0-20 0M107 76q2-3 4 0M87 75l-9-3M131 75l4-2" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/>`;
  // The sword arm is a separate group so game.js can swing it around the shoulder.
  // The sword also turns on its own in the hand, so a flourish never competes with a swing.
  // `size` scales the whole figure around its feet, at (100, 186).
  const knight = ({ tabard, plume, size = 1, glasses = false }) => svg(`<g transform="translate(100 186) scale(${size}) translate(-100 -186)">
    <path d="M66 108q-34 30-32 74h60z" fill="${plume}"/>
    <rect x="70" y="156" width="24" height="31" rx="8" fill="#76839a"/><rect x="104" y="156" width="24" height="31" rx="8" fill="#76839a"/>
    <rect x="62" y="102" width="74" height="66" rx="22" fill="#aab5c6"/>
    <path d="M76 104h46v62l-23 10-23-10z" fill="${tabard}"/>
    <path d="M99 116v36M85 130h28" stroke="#f5c242" stroke-width="8" stroke-linecap="round"/>
    <path d="M96 30Q92 2 58 8q-20 4-28 22 16-6 24 0-8 4-10 14 24-12 52-6z" fill="${plume}"/>
    <path d="M56 106V68a42 42 0 0 1 84 0v38q-42 14-84 0z" fill="#aab5c6"/>
    <path d="M66 46q8-12 22-15" stroke="#e6ebf2" stroke-width="7" stroke-linecap="round" fill="none"/>
    <rect x="76" y="58" width="60" height="42" rx="17" fill="#f2c39b"/>
    <path d="M72 62q32-18 68 0" stroke="#76839a" stroke-width="9" stroke-linecap="round" fill="none"/>
    ${glasses ? GLASSES : ''}${dotEye(97, 77)}${dotEye(121, 77)}
    <path d="M100 ${glasses ? 91.5 : 88}q9 ${glasses ? 5 : 7} 18 0" stroke="${INK}" stroke-width="4" stroke-linecap="round" fill="none"/>
    <path d="M36 118q18 0 26-8 8 8 26 8 0 38-26 50-26-12-26-50z" fill="#f5c242" stroke="${INK}" stroke-width="4"/>
    <path d="M62 120v38M46 132h32" stroke="#d9483b" stroke-width="7"/>
    <g class="sword-arm">
      ${part('sword', 150, 100, `<g transform="rotate(14 150 98)">
        <path d="M143 88V24l7-14 7 14v64z" fill="#e6ebf2" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M150 26v58" stroke="#aab5c6" stroke-width="3"/>
        <path d="M134 89h32" stroke="#f5c242" stroke-width="8" stroke-linecap="round"/>
        <path d="M150 92v18" stroke="#80522c" stroke-width="7" stroke-linecap="round"/>
      </g>`)}
      <path d="M126 114l22-13" stroke="#8d99ae" stroke-width="17" stroke-linecap="round"/>
      <circle cx="150" cy="100" r="10" fill="#76839a"/>
    </g></g>`, 'pose');

  const EDZIO_SIZE = 0.87;
  const knights = {
    solo: knight({ tabard: '#2f6fb5', plume: '#d9483b' }),
    robert: knight({ tabard: '#2767b5', plume: '#3f8fe0' }),
    edzio: knight({ tabard: '#2e8b57', plume: '#4cb87a', size: EDZIO_SIZE, glasses: true }),
  };

  const flourish = {
    sword: [[0, 'rotate(0deg)'], [220, 'rotate(-22deg)'], [820, 'rotate(375deg)'], [1020, 'rotate(360deg)']],
  };
  // Two jumps with the sword raised. Moves the same parts as an attack, so it has to wait until the attack ends.
  const celebration = {
    body: [[0, 'translateY(0) scale(1, 1)'], [120, 'translateY(0) scale(1.05, .92)'], [340, 'translateY(-22px) scale(.98, 1.03)'], [560, 'translateY(0) scale(1.05, .92)'],
      [780, 'translateY(-22px) scale(.98, 1.03)'], [1000, 'translateY(0) scale(1.04, .95)'], [1150, 'translateY(0) scale(1, 1)']],
    'sword-arm': [[0, 'translateY(0) rotate(0deg)'], [340, 'translateY(-10px) rotate(-12deg)'], [560, 'translateY(0) rotate(4deg)'], [780, 'translateY(-10px) rotate(-12deg)'],
      [1000, 'translateY(0) rotate(4deg)'], [1150, 'translateY(0) rotate(0deg)']],
    shadow: [[0, 'scale(1)'], [120, 'scale(1)'], [340, 'scale(.8)'], [560, 'scale(1)'], [780, 'scale(.8)'], [1000, 'scale(1)'], [1150, 'scale(1)']],
  };

  window.Art = { monsters, knights, knightSizes: { solo: 1, robert: 1, edzio: EDZIO_SIZE }, flourish, celebration };
})();
