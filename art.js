// Inline SVG characters.
(function () {
  'use strict';
  const INK = '#1f2a44';
  const eye = (x, y, r) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x - r * 0.25}" cy="${y + r * 0.1}" r="${r * 0.5}" fill="${INK}"/><circle cx="${x - r * 0.45}" cy="${y - r * 0.15}" r="${r * 0.16}" fill="#fff"/>`;
  const svg = (body) => `<svg viewBox="0 0 200 200" aria-hidden="true">
    <ellipse cx="100" cy="188" rx="66" ry="9" fill="${INK}" opacity=".16"/>${body}</svg>`;

  const monsters = [
    { name: 'Glutek', art: svg(`
      <path d="M28 184C20 120 44 62 100 62s82 58 72 122c-14 8-24-10-38-2s-22 8-34 0-22-8-34 0-26 10-38 2z" fill="#4fb477"/>
      <path d="M58 112c4-20 16-32 32-36" stroke="#a5e0b8" stroke-width="8" stroke-linecap="round" fill="none"/>
      ${eye(82, 116, 17)}${eye(124, 116, 17)}
      <path d="M78 148q24 20 48 0" stroke="${INK}" stroke-width="6" stroke-linecap="round" fill="none"/>`) },
    { name: 'Rogaś', art: svg(`
      <path d="M56 76C34 66 26 44 34 22c8 18 22 28 42 32zM144 76c22-10 30-32 22-54-8 18-22 28-42 32z" fill="#fff0cf"/>
      <rect x="62" y="158" width="26" height="28" rx="10" fill="#b93f63"/><rect x="112" y="158" width="26" height="28" rx="10" fill="#b93f63"/>
      <circle cx="100" cy="112" r="62" fill="#e8668a"/>
      <path d="M70 84l26 10M130 84l-26 10" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
      ${eye(80, 108, 14)}${eye(120, 108, 14)}
      <path d="M72 138h56q-6 22-28 22t-28-22z" fill="${INK}"/><path d="M80 138h12l-6 11zM108 138h12l-6 11z" fill="#fff"/>`) },
    { name: 'Trójoczek', art: svg(`
      <path d="M72 54L60 22M100 46V12M128 54l12-32" stroke="#c9631c" stroke-width="7" stroke-linecap="round"/>
      <path d="M50 108q-30 6-34 36M150 108q30 6 34 36" stroke="#f08a3c" stroke-width="15" stroke-linecap="round" fill="none"/>
      <path d="M48 186V96a52 52 0 0 1 104 0v90l-17-12-17 12-18-12-18 12-17-12z" fill="#f08a3c"/>
      ${eye(60, 22, 13)}${eye(100, 14, 13)}${eye(140, 22, 13)}
      <circle cx="72" cy="120" r="8" fill="#ffb47a"/><circle cx="128" cy="120" r="8" fill="#ffb47a"/>
      <ellipse cx="100" cy="118" rx="14" ry="18" fill="${INK}"/><ellipse cx="100" cy="127" rx="8" ry="7" fill="#e8668a"/>`) },
    { name: 'Kłapacz', art: svg(`
      <path d="M40 72l10-34 20 24 18-34 18 32 22-30 12 34 24-18-2 36z" fill="#1f6f9c"/>
      <rect x="24" y="62" width="152" height="122" rx="44" fill="#3d9fd1"/>
      ${eye(70, 86, 14)}${eye(130, 86, 14)}
      <rect x="38" y="112" width="124" height="54" rx="22" fill="${INK}"/>
      <path d="M46 113h18l-9 17zM68 113h18l-9 17zM91 113h18l-9 17zM114 113h18l-9 17zM136 113h18l-9 17zM57 165h18l-9-16zM80 165h18l-9-16zM102 165h18l-9-16zM125 165h18l-9-16z" fill="#fff"/>`) },
    { name: 'Król Razy', art: svg(`
      <path d="M30 186q-16-70 24-104l92 0q40 34 24 104z" fill="#b5304b"/>
      <path d="M46 186C38 110 58 62 100 62s62 48 54 124z" fill="#7b5cc4"/>
      <path d="M58 64l-8-46 26 20 24-30 24 30 26-20-8 46z" fill="#f5c242"/><circle cx="100" cy="46" r="7" fill="#e8668a"/>
      <path d="M68 86l24 10M132 86l-24 10" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
      ${eye(80, 108, 14)}${eye(120, 108, 14)}
      <path d="M72 136q28-12 56 0-4 22-28 22t-28-22z" fill="${INK}"/><path d="M80 134l11-2-4 13zM120 134l-11-2 4 13z" fill="#fff"/>
      <path d="M90 168l20 14M110 168l-20 14" stroke="#f5c242" stroke-width="6" stroke-linecap="round"/>`) },
  ];

  const hero = svg(`
    <path d="M62 112q-30 30-28 70h56z" fill="#d9483b"/>
    <rect x="72" y="160" width="20" height="27" rx="8" fill="${INK}"/><rect x="104" y="160" width="20" height="27" rx="8" fill="${INK}"/>
    <rect x="62" y="104" width="72" height="66" rx="24" fill="#2f6fb5"/>
    <path d="M126 122l34-20" stroke="#f2c39b" stroke-width="15" stroke-linecap="round"/>
    <path d="M154 120l18-54" stroke="#80522c" stroke-width="7" stroke-linecap="round"/>
    <path d="M174 34l6 14 15 2-11 10 3 15-13-8-13 8 3-15-11-10 15-2z" fill="#f5c242"/>
    <circle cx="98" cy="74" r="38" fill="#f2c39b"/>
    <path d="M58 76c-4-34 16-50 42-50s42 16 38 44c-16-2-24-8-30-16-10 12-28 20-50 22z" fill="#63391f"/>
    <circle cx="96" cy="80" r="5" fill="${INK}"/><circle cx="120" cy="80" r="5" fill="${INK}"/>
    <path d="M98 94q10 9 20 0" stroke="${INK}" stroke-width="4" stroke-linecap="round" fill="none"/>`);

  window.Art = { monsters, hero };
})();
