// Collecte les sorties récentes et à venir (dark romance, romantasy, fantasy) en français, anglais, espagnol.
// Source : Open Library (gratuite, sans clé). Google Books en plus si GOOGLE_BOOKS_KEY est défini.
// Usage : node scripts/fetch.mjs   → met à jour data/books.json
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const OUT = new URL('../data/books.json', import.meta.url);
const UA = 'MarquePage/1.0 (liste de lecture personnelle)';
const LANGS = { fr: 'fre', en: 'eng', es: 'spa' };
const PAST_DAYS = 200;     // on garde les sorties des ~6 derniers mois
const FUTURE_DAYS = 500;   // et celles annoncées jusqu'à ~16 mois
const QUERIES = {
  dark: ['subject:"dark romance"', '"dark romance"', 'subject:"mafia romance"', 'subject:"bully romance"'],
  romantasy: ['subject:romantasy', 'subject:"fantasy romance"', 'subject:"romance fantasy"', 'romantasy', 'subject:"paranormal romance"'],
  fantasy: ['subject:fantasy', 'subject:"epic fantasy"', 'subject:"dark fantasy"', 'subject:fantasía', 'subject:"high fantasy"'],
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = new Date();
const dayMs = 86400000;

// ---------- Dates : Open Library mélange tous les formats ----------
const MONTHS = {
  jan: 1, janv: 1, janvier: 1, enero: 1, january: 1, feb: 2, fév: 2, fev: 2, février: 2, fevrier: 2, febrero: 2, february: 2,
  mar: 3, mars: 3, marzo: 3, march: 3, apr: 4, avr: 4, avril: 4, abril: 4, april: 4, may: 5, mai: 5, mayo: 5,
  jun: 6, juin: 6, junio: 6, june: 6, jul: 7, juil: 7, juillet: 7, julio: 7, july: 7, aug: 8, août: 8, aout: 8, agosto: 8, august: 8,
  sep: 9, sept: 9, septembre: 9, septiembre: 9, september: 9, oct: 10, octobre: 10, octubre: 10, october: 10,
  nov: 11, novembre: 11, noviembre: 11, november: 11, dec: 12, déc: 12, décembre: 12, decembre: 12, diciembre: 12, december: 12,
};
export function parseDate(s) {
  if (!s) return null;
  s = String(s).trim().toLowerCase();
  let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return { y: +m[1], m: +m[2], d: +m[3] };
  if ((m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/))) return { y: +m[3], m: +m[2], d: +m[1] };
  if ((m = s.match(/^(\d{1,2})-(\d{4})$/))) return { y: +m[2], m: +m[1] };
  if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) return { y: +m[1], m: +m[2] };
  const year = s.match(/\b(1\d{3}|20\d{2})\b/);
  if (!year) return null;
  const words = s.replace(/[.,]/g, ' ').split(/\s+/);
  const mon = words.map(w => MONTHS[w]).find(Boolean);
  const day = words.map(w => /^\d{1,2}$/.test(w) ? +w : 0).find(n => n >= 1 && n <= 31);
  return { y: +year[1], m: mon, d: mon ? day : undefined };
}
const toIso = p => `${p.y}-${String(p.m || 1).padStart(2, '0')}-${String(p.d || 1).padStart(2, '0')}`;
const precision = p => (p.d ? 'day' : p.m ? 'month' : 'year');

// ---------- Genre : priorité dark romance > romantasy > fantasy ----------
const has = (subjects, words) => subjects.some(s => words.some(w => s.includes(w)));
function classify(subjects, hint) {
  const s = subjects.map(x => x.toLowerCase());
  if (has(s, ['juvenile', "children's", 'enfants', 'jeunesse', 'infantil', 'picture book', 'comic', 'graphic novel', 'manga', 'bandes dessinées'])) return null;
  if (has(s, ['dark romance', 'mafia romance', 'bully romance', 'romance sombre', 'why choose'])) return 'dark';
  const romance = has(s, ['romance', 'love stories', 'romans d\'amour', 'novela romántica', 'romántica']);
  const fantasy = has(s, ['fantasy', 'fantasía', 'fantastique', 'fae', 'faerie', 'dragons', 'magic', 'witches', 'vampires', 'werewolves', 'paranormal']);
  if (has(s, ['romantasy', 'fantasy romance', 'romance fantasy', 'paranormal romance']) || (romance && fantasy)) return 'romantasy';
  if (hint === 'dark' && romance) return 'dark';
  if (fantasy) return 'fantasy';
  return hint === 'fantasy' ? null : hint;
}

async function getJson(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (r.status === 429 || r.status >= 500) { await sleep(4000 * (i + 1)); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch { await sleep(3000); }
  }
  return null;
}

// ---------- Open Library ----------
const FIELDS = 'key,title,author_name,cover_i,first_publish_year,subject,editions,editions.key,editions.title,editions.language,editions.publish_date,editions.cover_i,editions.publisher,editions.isbn';
async function openLibrary() {
  const found = [];
  for (const [genre, queries] of Object.entries(QUERIES)) {
    for (const [lang, code] of Object.entries(LANGS)) {
      for (const q of queries) {
        const url = 'https://openlibrary.org/search.json?' + new URLSearchParams({ q: `${q} language:${code}`, sort: 'new', limit: '100', fields: FIELDS });
        const j = await getJson(url);
        await sleep(1100);
        if (!j) continue;
        for (const d of j.docs || []) {
          const ed = (d.editions?.docs || []).find(e => (e.language || []).includes(code)) || null;
          if (!ed && !(lang === 'en' && !d.editions)) continue;
          found.push({ d, ed, lang, hint: genre });
        }
      }
    }
  }
  return found;
}

async function description(workKey) {
  const w = await getJson(`https://openlibrary.org${workKey}.json`);
  await sleep(700);
  let desc = w?.description;
  if (desc && typeof desc === 'object') desc = desc.value;
  if (!desc) return '';
  return String(desc).replace(/\r/g, '').replace(/\(\[source\][^)]*\)/g, '').replace(/-{3,}[\s\S]*$/, '').trim().slice(0, 1400);
}

// ---------- Google Books (optionnel, meilleur pour le français) ----------
async function googleBooks(key) {
  const found = [];
  const terms = { dark: ['"dark romance"'], romantasy: ['romantasy', '"romance fantasy"', '"fantasy romance"'], fantasy: ['subject:fantasy'] };
  for (const [genre, list] of Object.entries(terms)) {
    for (const lang of Object.keys(LANGS)) {
      for (const t of list) {
        const url = 'https://www.googleapis.com/books/v1/volumes?' + new URLSearchParams({ q: t, orderBy: 'newest', langRestrict: lang, maxResults: '40', printType: 'books', key });
        const j = await getJson(url);
        await sleep(400);
        for (const it of j?.items || []) found.push({ it, lang, hint: genre });
      }
    }
  }
  return found;
}

// ---------- Assemblage ----------
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function main() {
  let previous = { books: [] };
  try { previous = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
  const prevById = new Map(previous.books.map(b => [b.id, b]));
  const now = today.toISOString();
  const minT = today.getTime() - PAST_DAYS * dayMs, maxT = today.getTime() + FUTURE_DAYS * dayMs;
  const books = new Map();

  const add = b => {
    if (!b.cover && !b.followed) return;   // une appli de couvertures : pas de couverture, pas de livre (sauf séries suivies)
    if (/\b(volume|vol\.|omnibus|box set|coffret|graphic novel|comics?)\b/i.test(b.title)) return;
    // Pour une date imprécise (« 2026 », « mars 2026 »), on compare avec la fin de la période
    const [y, m] = b.date.split('-').map(Number);
    const start = Date.parse(b.date);
    const end = b.precision === 'year' ? Date.UTC(y, 11, 31) : b.precision === 'month' ? Date.UTC(y, m, 0) : start;
    if (!(end >= minT && start <= maxT)) return;
    const dupKey = `${b.lang}|${norm(b.title)}|${norm(b.authors[0])}`;
    for (const x of books.values()) if (x._dup === dupKey) { if (!x.cover && b.cover) x.cover = b.cover; return; }
    const old = prevById.get(b.id);
    books.set(b.id, { ...b, _dup: dupKey, firstSeen: old?.firstSeen || now, description: b.description || old?.description || '' });
  };

  for (const { d, ed, lang, hint } of await openLibrary()) {
    const genre = classify(d.subject || [], hint);
    if (!genre) continue;
    const p = parseDate(ed?.publish_date?.[0]) || (d.first_publish_year ? { y: d.first_publish_year } : null);
    if (!p) continue;
    const cover = ed?.cover_i || d.cover_i;
    add({
      id: `ol:${d.key}:${lang}`, source: 'openlibrary', workKey: d.key, genre, lang,
      title: ed?.title || d.title, authors: d.author_name || [],
      date: toIso(p), precision: precision(p),
      cover: cover ? `https://covers.openlibrary.org/b/id/${cover}-L.jpg` : '',
      publisher: ed?.publisher?.[0] || '', isbn: ed?.isbn?.[0] || '',
      link: `https://openlibrary.org${ed?.key || d.key}`,
    });
  }

  if (process.env.GOOGLE_BOOKS_KEY) {
    for (const { it, lang, hint } of await googleBooks(process.env.GOOGLE_BOOKS_KEY)) {
      const v = it.volumeInfo || {};
      const genre = classify([...(v.categories || []), it.searchInfo?.textSnippet || '', v.description || ''].filter(Boolean), hint);
      const p = parseDate(v.publishedDate);
      if (!genre || !p) continue;
      add({
        id: `gb:${it.id}`, source: 'googlebooks', genre, lang, title: v.title + (v.subtitle ? ` — ${v.subtitle}` : ''),
        authors: v.authors || [], date: toIso(p), precision: precision(p),
        cover: (v.imageLinks?.thumbnail || '').replace('http://', 'https://').replace('&edge=curl', ''),
        publisher: v.publisher || '', isbn: (v.industryIdentifiers || [])[0]?.identifier || '',
        link: v.infoLink || '', description: (v.description || '').slice(0, 1400),
      });
    }
  }

  // Séries et auteurs suivis : recherche ciblée, genre imposé, couverture facultative
  let suivis = [];
  try { suivis = JSON.parse(await readFile(new URL('../data/suivis.json', import.meta.url), 'utf8')).suivis || []; } catch {}
  for (const s of suivis) {
    const lang = s.langue || 'fr';
    const olQ = s.titre ? `title:"${s.titre}"` : `author:"${s.auteur}"`;
    const j = await getJson('https://openlibrary.org/search.json?' + new URLSearchParams({ q: `${olQ} language:${LANGS[lang]}`, sort: 'new', limit: '20', fields: FIELDS }));
    await sleep(1100);
    for (const d of j?.docs || []) {
      const ed = (d.editions?.docs || []).find(e => (e.language || []).includes(LANGS[lang]));
      const p = parseDate(ed?.publish_date?.[0]) || (d.first_publish_year ? { y: d.first_publish_year } : null);
      if (!p) continue;
      const cover = ed?.cover_i || d.cover_i;
      add({
        id: `ol:${d.key}:${lang}`, source: 'openlibrary', workKey: d.key, genre: s.genre, lang, followed: true,
        title: ed?.title || d.title, authors: d.author_name || [], date: toIso(p), precision: precision(p),
        cover: cover ? `https://covers.openlibrary.org/b/id/${cover}-L.jpg` : '',
        publisher: ed?.publisher?.[0] || '', isbn: ed?.isbn?.[0] || '', link: `https://openlibrary.org${ed?.key || d.key}`,
      });
    }
    if (process.env.GOOGLE_BOOKS_KEY) {
      const gq = s.titre ? `intitle:"${s.titre}"` : `inauthor:"${s.auteur}"`;
      const g = await getJson('https://www.googleapis.com/books/v1/volumes?' + new URLSearchParams({ q: gq, orderBy: 'newest', langRestrict: lang, maxResults: '20', key: process.env.GOOGLE_BOOKS_KEY }));
      await sleep(400);
      for (const it of g?.items || []) {
        const v = it.volumeInfo || {};
        const p = parseDate(v.publishedDate);
        if (!p) continue;
        add({
          id: `gb:${it.id}`, source: 'googlebooks', genre: s.genre, lang, followed: true,
          title: v.title + (v.subtitle ? ` — ${v.subtitle}` : ''), authors: v.authors || [], date: toIso(p), precision: precision(p),
          cover: (v.imageLinks?.thumbnail || '').replace('http://', 'https://').replace('&edge=curl', ''),
          publisher: v.publisher || '', isbn: (v.industryIdentifiers || [])[0]?.identifier || '',
          link: v.infoLink || '', description: (v.description || '').slice(0, 1400),
        });
      }
    }
  }

  // Résumés manquants (on ne les cherche qu'une fois par livre)
  let fetched = 0;
  for (const b of books.values()) {
    if (!b.description && b.workKey && fetched < 250) { b.description = await description(b.workKey); fetched++; }
    delete b._dup;
  }

  const list = [...books.values()].sort((a, b) => a.date.localeCompare(b.date));
  await mkdir(new URL('../data/', import.meta.url), { recursive: true });
  await writeFile(OUT, JSON.stringify({ updated: now, books: list }, null, 1));
  const count = g => list.filter(b => b.genre === g).length;
  console.log(`${list.length} livres (dark ${count('dark')}, romantasy ${count('romantasy')}, fantasy ${count('fantasy')}) — ${fetched} résumés récupérés`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('fetch.mjs')) main();
