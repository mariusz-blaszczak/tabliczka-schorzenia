// The parent panel: profiles, levels, progress, and moving the data to and from a file.
(function () {
  'use strict';

  const PASSWORD = 'tracer'; // visible to anyone who reads this file: it only keeps children out
  const KNIGHT_NAMES = { robert: 'niebieski', edzio: 'zielony, w okularach', solo: 'z czerwonym pióropuszem' };
  const $ = (id) => document.getElementById(id);

  function element(tag, properties = {}, ...children) {
    const el = Object.assign(document.createElement(tag), properties);
    el.append(...children);
    return el;
  }

  function createParentPanel({ profiles, update, replaceProfiles, portrait, openDialog, closeDialog, showMenu, show }) {
    const find = (id) => profiles().find((p) => p.id === id);
    const say = (text) => { $('parent-status').textContent = text; };
    // Changes a profile, unless another tab has deleted it in the meantime.
    function change(id, edit) {
      update(() => { const profile = find(id); if (profile) edit(profile); });
      render();
    }

    function ask(title, text, action, run) {
      const finish = (then) => () => { closeDialog(); then(); };
      openDialog({ title, text, buttons: [['Anuluj', finish(render)], [action, finish(run)]] });
    }

    function open() {
      show('gate');
      $('gate-password').value = '';
      $('gate-status').textContent = '';
      $('gate-password').focus();
    }

    function enter(event) {
      event.preventDefault();
      if ($('gate-password').value.trim().toLowerCase() !== PASSWORD) {
        $('gate-status').textContent = 'To nie jest to hasło.';
        $('gate-password').select();
        return;
      }
      show('parent');
      say('');
      render();
      // Asks the browser not to clear the progress on its own; some browsers show a question.
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    }

    const describe = (path, item) => (path === 'table' ? `${item.a}\u00a0×\u00a0${item.b}` : item.key);

    function pathSection(profile, path) {
      const progress = profile.paths[path];
      const { name, levels } = Progress.PATHS[path];
      const level = element('select', {}, ...levels.map((l, i) => element('option', { value: i + 1, textContent: `Poziom ${i + 1}: ${l.label}` })));
      level.value = progress.level;
      level.addEventListener('change', () => {
        const chosen = Number(level.value);
        const apply = () => change(profile.id, (p) => Progress.setLevel(path, p.paths[path], chosen));
        if (chosen > progress.level) apply();
        else ask('Cofnąć poziom?', `${(find(profile.id) || profile).name} będzie się uczyć od nowa wszystkiego od poziomu ${chosen}.`, 'Cofnij poziom', apply);
      });

      const { learned, learning, difficult } = Progress.report(path, progress);
      const list = (items, text) => items.map(text).join(', ') || '–';
      const plain = (item) => describe(path, item);
      const counted = (item) => `${plain(item)}\u00a0(${progress.streaks[item.key] || 0}/${Progress.STREAK_TO_LEARN})`;
      const treasure = progress.map ? 'Mapa zdobyta, skarb czeka na odnalezienie.'
        : Progress.earnsMap(path, progress) ? 'Poziom opanowany. Mapa wypadnie na końcu wyprawy.'
          : progress.crown ? 'Korona zdobyta!' : '';
      return element('section', { className: 'profile-path' },
        element('h3', { textContent: name }),
        element('label', {}, 'Odblokowane do', level),
        ...(treasure ? [element('p', { textContent: treasure })] : []),
        element('dl', {},
          element('dt', { textContent: 'Opanowane' }), element('dd', { textContent: list(learned, plain) }),
          element('dt', { textContent: 'W trakcie' }), element('dd', { textContent: list(learning, counted) }),
          element('dt', { textContent: 'Sprawia kłopot' }), element('dd', { textContent: list(difficult, plain) })));
    }

    function profileCard(profile) {
      const art = element('div', { innerHTML: portrait(profile) });
      const name = element('input', { value: profile.name, maxLength: Progress.NAME_LENGTH, autocomplete: 'off' });
      // No render here: it would replace the button whose click has just ended the typing.
      name.addEventListener('change', () => {
        update(() => { const p = find(profile.id); if (p) p.name = Progress.cleanName(name.value) || p.name; });
        name.value = (find(profile.id) || profile).name;
      });
      const knight = element('select', {}, ...Progress.KNIGHTS.map((id) => element('option', { value: id, textContent: KNIGHT_NAMES[id] })));
      knight.value = profile.knight;
      knight.addEventListener('change', () => change(profile.id, (p) => { p.knight = knight.value; }));
      const remove = element('button', { type: 'button', textContent: 'Usuń profil', hidden: profiles().length === 1 });
      remove.addEventListener('click', () => ask(`Usunąć profil: ${name.value}?`, 'Wszystkie postępy tego gracza znikną.', 'Usuń profil', () => {
        const rest = profiles().filter((p) => p.id !== profile.id);
        if (rest.length) replaceProfiles(rest);
        render();
      }));
      const card = element('section', { className: 'profile' },
        element('div', { className: 'profile-head' }, art, element('label', {}, 'Imię', name), element('label', {}, 'Rycerz', knight), remove),
        element('div', { className: 'profile-paths' }, ...Progress.PATH_IDS.map((path) => pathSection(profile, path))));
      card.dataset.id = profile.id;
      return card;
    }

    function render() {
      $('parent-profiles').replaceChildren(...profiles().map(profileCard));
    }

    function addProfile() {
      const id = `p${Date.now().toString(36)}`;
      update(() => { profiles().push(Progress.newProfile(id, 'Nowy rycerz', 'solo')); });
      render();
      const name = $('parent-profiles').querySelector(`[data-id="${id}"] input`);
      name.focus();
      name.select();
    }

    function exportProfiles() {
      const now = new Date();
      const url = URL.createObjectURL(new Blob([Progress.exportFile(profiles(), now)], { type: 'application/json' }));
      element('a', { href: url, download: `potworna-tabliczka-${now.toISOString().slice(0, 10)}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      say('Plik z postępami trafił do pobranych.');
    }

    async function importProfiles() {
      const [file] = $('import-file').files;
      $('import-file').value = ''; // so the same file can be chosen again
      if (!file) return;
      const imported = Progress.importFile(await file.text().catch(() => ''));
      if (!imported) { say('To nie jest plik z postępami tej gry.'); return; }
      const names = (list) => list.map((p) => p.name).join(', ');
      ask('Wczytać postępy z pliku?', `W pliku: ${names(imported)}. Zastąpi to obecne profile: ${names(profiles())}.`, 'Wczytaj i zastąp', () => {
        replaceProfiles(imported);
        render();
        say('Postępy wczytane.');
      });
    }

    $('gate-form').addEventListener('submit', enter);
    $('gate-back').addEventListener('click', showMenu);
    $('parent-back').addEventListener('click', showMenu);
    $('profile-add').addEventListener('click', addProfile);
    $('export').addEventListener('click', exportProfiles);
    $('import').addEventListener('click', () => $('import-file').click());
    $('import-file').addEventListener('change', importProfiles);

    return { open, render };
  }

  window.createParentPanel = createParentPanel;
})();
