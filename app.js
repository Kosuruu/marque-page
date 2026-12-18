// Marque-page : sorties dark romance, romantasy et fantasy.
const $ = s => document.querySelector(s);
const LANG_NAMES = { fr: 'Français', en: 'Anglais', es: 'Espagnol' };
const THEME = { dark: '#2A0F17', romantasy: '#1E1A33', fantasy: '#0F2421' };
const fmtMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const fmtDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const fmtLong = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('mp:' + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('mp:' + k, JSON.stringify(v)); },
};

const state = {
  genre: store.get('genre', 'dark'),
  lang: store.get('lang', 'all'),
  when: store.get('when', 'soon'),
  pileView: false,
  pile: new Map(store.get('pile', []).map(b => [b.id, b])),   // on garde le livre entier : il reste même s'il sort de la liste
  books: [],
  custom: store.get('custom', []),   // sorties ajoutées à la main sur ce téléphone
  lastVisit: store.get('lastVisit', null),
};

const todayIso = new Date().toISOString().slice(0, 10);
// Un livre daté seulement « 2026 » ou « mars 2026 » est « à paraître » tant que la période n'est pas finie
function periodEnd(b) {
  const [y, m] = b.date.split('-').map(Number);
  if (b.precision === 'year') return `${y}-12-31`;
  if (b.precision === 'month') return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return b.date;
}
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Les ajouts perso disparaissent d'eux-mêmes quand le robot trouve le même livre
function allBooks() {
  const known = new Set(state.books.map(b => norm(b.title)));
  return [...state.books, ...state.custom.filter(b => !known.has(norm(b.title)))];
}
const isSoon = b => periodEnd(b) >= todayIso;
const isNew = b => state.lastVisit && b.firstSeen > state.lastVisit;

function dateLabel(b, long = false) {
  const d = new Date(b.date + 'T12:00:00');
  if (b.precision === 'year') return `Courant ${d.getFullYear()}`;
  if (b.precision === 'month') return fmtMonth.format(d);
  return (long ? fmtLong : fmtDay).format(d);
}
function groupLabel(b) {
  const d = new Date(b.date + 'T12:00:00');
  return b.precision === 'year' ? `${d.getFullYear()}` : fmtMonth.format(d);
}

// ---------- Affichage ----------
function visibleBooks() {
  if (state.pileView) {
    return [...state.pile.values()].filter(b => state.lang === 'all' || b.lang === state.lang)
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  const list = allBooks().filter(b => b.genre === state.genre && (state.lang === 'all' || b.lang === state.lang)
    && (state.when === 'soon' ? isSoon(b) : !isSoon(b)));
  // Dates précises d'abord ; les « courant 2026 » à la fin de leur année
  const key = b => `${b.date.slice(0, 4)}${b.precision === 'year' ? '-99' : b.date.slice(4)}`;
  list.sort((a, b) => key(a).localeCompare(key(b)));
  if (state.when === 'out') list.reverse();
  return list;
}

function bookCard(b) {
  const el = document.createElement('button');
  el.className = 'book';
  el.dataset.id = b.id;
  const who = (b.authors || []).slice(0, 2).join(', ') || 'Auteur inconnu';
  const lang = state.lang === 'all' ? ` en ${LANG_NAMES[b.lang].toLowerCase()}` : '';
  el.innerHTML = `
    <span class="cover">
      ${b.cover ? '<img loading="lazy" decoding="async" alt="">' : '<span class="blank"></span>'}
      ${isNew(b) ? '<span class="new">Nouveau</span>' : ''}
      ${state.pile.has(b.id) ? '<span class="saved" aria-label="Dans ma pile"></span>' : ''}
    </span>
    <span class="title"></span>
    <span class="meta"></span>`;
  if (b.cover) {
    el.querySelector('img').src = b.cover;
    el.querySelector('img').addEventListener('error', e => { e.target.remove(); }, { once: true });
  } else {
    el.querySelector('.blank').textContent = b.title;
  }
  el.querySelector('.title').textContent = b.title;
  el.querySelector('.meta').textContent = who;
  el.querySelector('.meta').append(document.createElement('br'), `${dateLabel(b)}${lang}`);
  el.setAttribute('aria-label', `${b.title}, ${who}, ${dateLabel(b, true)}`);
  el.addEventListener('click', () => openSheet(b));
  return el;
}

function render() {
  document.documentElement.dataset.genre = state.genre;
  document.querySelector('meta[name="theme-color"]').content = THEME[state.genre];
  document.body.classList.toggle('pile', state.pileView);
  for (const b of document.querySelectorAll('.genres button')) b.setAttribute('aria-pressed', String(!state.pileView && b.dataset.genre === state.genre));
  for (const b of document.querySelectorAll('#langs button')) b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang));
  for (const b of document.querySelectorAll('#when button')) b.setAttribute('aria-pressed', String(b.dataset.when === state.when));
  $('#pileBtn').setAttribute('aria-pressed', String(state.pileView));
  $('#pileCount').textContent = state.pile.size;

  const list = visibleBooks();
  const main = $('#list');
  main.replaceChildren();
  if (!list.length) {
    main.innerHTML = state.pileView
      ? `<div class="empty"><strong>Ta pile est vide</strong>Ouvre un livre et touche « Ajouter à ma pile » pour le retrouver ici.</div>`
      : `<div class="empty"><strong>Rien ici pour l'instant</strong>Essaie une autre langue ou l'autre période. La liste se met à jour chaque nuit.</div>`;
    return;
  }
  let group = null, grid = null;
  for (const b of list) {
    const g = groupLabel(b);
    if (g !== group) {
      group = g;
      const sec = document.createElement('section');
      sec.className = 'month';
      const h = document.createElement('h2');
      h.textContent = g.charAt(0).toUpperCase() + g.slice(1);
      if (b.precision === 'year') h.insertAdjacentHTML('beforeend', '<small>date à préciser</small>');
      grid = document.createElement('div');
      grid.className = 'grid';
      sec.append(h, grid);
      main.append(sec);
    }
    grid.append(bookCard(b));
  }
}

// ---------- Fiche ----------
let current = null;
function openSheet(b) {
  current = b;
  $('#sheetCover').hidden = !b.cover;
  if (b.cover) $('#sheetCover').src = b.cover;
  $('#sheetRemove').hidden = b.source !== 'perso';
  $('#sheetTitle').textContent = b.title;
  $('#sheetAuthor').textContent = (b.authors || []).join(', ');
  const facts = [['Ajouté par', b.source === 'perso' ? 'toi' : ''], ['Sortie', dateLabel(b, true)], ['Langue', LANG_NAMES[b.lang]], ['Éditeur', b.publisher], ['ISBN', b.isbn]];
  $('#sheetFacts').replaceChildren(...facts.filter(f => f[1]).flatMap(([k, v]) => {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    return [dt, dd];
  }));
  $('#sheetDesc').textContent = b.description || "Pas encore de résumé pour ce livre.";
  const q = `${b.title} ${(b.authors || [])[0] || ''}`.trim();
  $('#sheetBooknode').href = `https://www.google.com/search?q=${encodeURIComponent('site:booknode.com ' + q)}`;
  $('#sheetLink').hidden = !b.link;
  if (b.link) $('#sheetLink').href = b.link;
  updatePileButton();
  $('#sheet').showModal();
}
function updatePileButton() {
  $('#sheetPile').textContent = state.pile.has(current.id) ? 'Retirer de ma pile' : 'Ajouter à ma pile';
}
$('#sheetPile').addEventListener('click', () => {
  if (state.pile.has(current.id)) state.pile.delete(current.id); else state.pile.set(current.id, current);
  store.set('pile', [...state.pile.values()]);
  updatePileButton();
  render();
});
$('#closeSheet').addEventListener('click', () => $('#sheet').close());
$('#sheet').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });

$('#sheetRemove').addEventListener('click', () => {
  state.custom = state.custom.filter(b => b.id !== current.id);
  state.pile.delete(current.id);
  store.set('custom', state.custom);
  store.set('pile', [...state.pile.values()]);
  $('#sheet').close();
  render();
});

// ---------- Ajouter une sortie à la main ----------
$('#addBtn').addEventListener('click', () => {
  const f = $('#addForm');
  f.reset();
  f.genre.value = state.genre;
  $('#addSheet').showModal();
});
$('#addCancel').addEventListener('click', () => $('#addSheet').close());
$('#addForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  const b = {
    id: 'perso:' + Date.now(), source: 'perso',
    title: f.booktitle.value.trim(), authors: f.author.value.trim() ? [f.author.value.trim()] : [],
    date: f.date.value, precision: 'day', genre: f.genre.value, lang: f.lang.value,
    cover: '', publisher: '', isbn: '', link: '', description: f.note.value.trim(), firstSeen: new Date().toISOString(),
  };
  state.custom.push(b);
  store.set('custom', state.custom);
  $('#addSheet').close();
  state.genre = b.genre; state.pileView = false; state.lang = 'all';
  state.when = isSoon(b) ? 'soon' : 'out';
  render();
  document.querySelector(`.book[data-id="${b.id}"]`)?.scrollIntoView({ block: 'center' });
});

// ---------- Commandes ----------
for (const b of document.querySelectorAll('.genres button')) b.addEventListener('click', () => {
  state.genre = b.dataset.genre; state.pileView = false; store.set('genre', state.genre); render(); scrollTo({ top: 0 });
});
for (const b of document.querySelectorAll('#langs button')) b.addEventListener('click', () => { state.lang = b.dataset.lang; store.set('lang', state.lang); render(); });
for (const b of document.querySelectorAll('#when button')) b.addEventListener('click', () => { state.when = b.dataset.when; store.set('when', state.when); render(); });
$('#pileBtn').addEventListener('click', () => { state.pileView = !state.pileView; render(); scrollTo({ top: 0 }); });

// ---------- Chargement ----------
let lastLoad = 0;
async function load() {
  lastLoad = Date.now();
  try {
    const r = await fetch('data/books.json', { cache: 'no-cache' });
    const data = await r.json();
    state.books = data.books;
    $('#updated').textContent = `Liste mise à jour le ${fmtLong.format(new Date(data.updated))}.`;
  } catch {
    $('#updated').textContent = 'Impossible de charger la liste. Vérifie ta connexion, puis rouvre l\'appli.';
  }
  render();
  // La prochaine visite comparera avec maintenant (les badges « Nouveau » restent visibles pendant cette visite)
  store.set('lastVisit', new Date().toISOString());
}
load();
// Quand elle revient sur l'appli restée ouverte en arrière-plan, on recharge la liste
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - lastLoad > 10 * 60 * 1000) load();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
