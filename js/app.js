// Gezinsplanner: schermen en navigatie.
import * as api from './api.js';
import { leesAfspraak } from './lezen.js';
import { leesDictaat } from './dictaat.js';
import { verklein, kanDicteren, dicteer, stopDicteren, esc, meld, lees, bewaar, vandaag, isDatum, plus, weekdag, maandagVan, WEEKDAGEN, dagNaam, kortNaam, maandKort, weeknr, tijd, groot } from './hulp.js';

const scherm = document.getElementById('scherm');
const tabs = document.getElementById('tabs');
const naarInstellingen = document.getElementById('naarInstellingen');
const naarZoeken = document.getElementById('naarZoeken');
const vel = document.getElementById('vel');

let personen = lees('personen', []);
let installeer = null;
let schermNr = 0;
// Vanaf deze breedte geldt de laptopindeling; dezelfde grens staat in styles.css.
const breedScherm = matchMedia('(min-width: 1240px)');
const breed = () => breedScherm.matches;
const apparaat = () => (breed() ? 'apparaat' : 'telefoon');

const TAKEN = {
  oppas: { naam: 'Oppas', vraag: 'Wie past er op?', niemand: 'Geen oppas' },
  brengen: { naam: 'Brengen school', vraag: 'Wie brengt de kinderen naar school?', niemand: 'Niemand nodig', tijd: true },
  overblijf: { naam: 'Overblijf', vraag: 'Wie doet de overblijf?', niemand: 'Geen overblijf' },
  halen: { naam: 'Halen school', vraag: 'Wie haalt de kinderen uit school?', niemand: 'Niemand nodig', tijd: true },
  eten: { naam: 'Eten', vraag: 'Wat eten we?' }
};
const VOLGORDE = ['oppas', 'brengen', 'overblijf', 'halen', 'eten'];
const VAST = ['brengen', 'overblijf', 'halen', 'eten'];
const SCHOOL = ['brengen', 'overblijf', 'halen'];
const DAGDEEL = { hele: 'Hele dag', ochtend: 'Ochtend', middag: 'Middag' };
const SOORTEN = { ouder: 'Ouder', kind: 'Kind', oppas: 'Oppas', anders: 'Iemand anders' };
const KLEUREN = ['#1d6b57', '#8a3f6b', '#8a5a00', '#2f5d9e', '#6b4fa0', '#a0432a', '#2e7d7a', '#5b6870'];

const ICOON = {
  dag: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/><circle cx="12" cy="15" r="1.6"/>',
  week: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4M8 14h2M14 14h2M8 17h2M14 17h2"/>',
  vast: '<path d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4"/>',
  todo: '<path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6h9M11 12h9M11 18h9"/>',
  lijst: '<path d="M3 4h2l2.4 11h11l2-8H6.3"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>'
};
const svg = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICOON[n]}</svg>`;

const PAGINAS = {
  '': { naam: 'Dag', icoon: 'dag', maak: dagScherm },
  dag: { naam: 'Dag', icoon: 'dag', maak: dagScherm },
  week: { naam: 'Week', icoon: 'week', maak: weekScherm },
  vast: { naam: 'Vast', icoon: 'vast', maak: vastScherm },
  todo: { naam: 'To-do', icoon: 'todo', maak: todoScherm },
  keuken: { maak: keukenScherm },
  instellingen: { maak: instellingenScherm },
  google: { maak: googleScherm },
  oppas: { maak: oppasScherm },
  zoek: { maak: zoekScherm }
};

/* ---------- Personen ---------- */
const pers = (id) => personen.find((p) => p.id === id);
const naam = (id) => (pers(id) ? pers(id).naam : 'Nog niemand');
const afk = (p) => p.afkorting || p.naam.slice(0, 1);
function rondje(id, extra = '') {
  const p = pers(id);
  if (!p) return `<span class="p leeg ${extra}" aria-hidden="true">?</span>`;
  return `<span class="p ${extra}" style="--k:${achtergrond(p)}" aria-hidden="true">${esc(afk(p))}</span>`;
}
// 'Samen' (beide ouders) krijgt de twee kleuren half om half.
const samen = (id) => (pers(id) || {}).soort === 'samen';
function achtergrond(p) {
  if (p.soort !== 'samen') return p.kleur;
  const o = personen.filter((x) => x.soort === 'ouder' && x.actief).slice(0, 2).map((x) => x.kleur);
  return o.length === 2 ? `linear-gradient(135deg, ${o[0]} 50%, ${o[1]} 50%)` : p.kleur;
}
// 'X brengt' maar 'X en Y brengen', ook bij één naam voor twee mensen ('Opa en oma').
const MEERVOUD = { brengt: 'brengen', haalt: 'halen', doet: 'doen', werkt: 'werken', past: 'passen' };
const meervoud = (id) => samen(id) || / en /.test(naam(id));
const vervoeg = (id, zin) => (meervoud(id) ? zin.replace(/\S+/g, (w) => MEERVOUD[w] || w) : zin);
const kiesbaar = (zonderSamen = false) => personen.filter((p) => p.actief && p.soort !== 'kind' && !(zonderSamen && p.soort === 'samen'));

async function laadPersonen() {
  personen = await api.haal('gp_personen', 'select=*&order=volgorde.asc,naam.asc');
  bewaar('personen', personen);
}

/* ---------- Gegevens: overzicht met reservekopie voor zonder internet ---------- */
const overzicht = (van, tot) => metKopie('gp_overzicht', van, tot);
const agenda = (van, tot) => metKopie('gp_agenda', van, tot);
async function metKopie(functie, van, tot) {
  const sleutel = functie + '/' + van + '/' + tot;
  const kopie = lees('kopie', {});
  try {
    const rijen = await api.rpc(functie, { van, tot });
    kopie[sleutel] = { rijen, op: Date.now() };
    const oud = Object.keys(kopie).sort((a, b) => kopie[b].op - kopie[a].op).slice(12);
    oud.forEach((k) => delete kopie[k]);
    bewaar('kopie', kopie);
    return { rijen };
  } catch (e) {
    if (e.offline && kopie[sleutel]) return { rijen: kopie[sleutel].rijen, oud: kopie[sleutel].op };
    throw e;
  }
}
const standRegel = (oud) => (oud
  ? `<p class="stand">Geen verbinding. Dit is de stand van ${new Date(oud).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.</p>`
  : `<p class="stand">Bijgewerkt om ${new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}</p>`);

/* ---------- Nieuw: wat de ander heeft toegevoegd of gewijzigd ---------- */
async function haalNieuws() {
  const [gezien] = await api.haal('gp_gezien', 'select=tot');
  const tot = gezien ? gezien.tot : new Date(Date.now() - 7 * 864e5).toISOString();
  return api.haal('gp_nieuws', `select=*&door=neq.${api.mijnId()}&wanneer=gt.${encodeURIComponent(tot)}&order=wanneer.desc&limit=40`);
}
// Stand van het nieuws; het dagscherm haalt hem mee op, andere schermen hooguit één keer per minuut.
let nieuws = { items: [], op: 0 };
function toonTeller() {
  const n = nieuws.items.length;
  const el = document.getElementById('teller');
  if (el) { el.textContent = n > 9 ? '9+' : String(n); el.hidden = !n; el.setAttribute('aria-label', n + ' nieuw'); }
}
async function telNieuws() {
  if (Date.now() - nieuws.op > 60000) {
    try { nieuws = { items: await haalNieuws(), op: Date.now() }; } catch (e) { /* geen verbinding: oude teller */ }
  }
  toonTeller();
}
const doorNaam = (uid) => { const p = personen.find((x) => x.user_id === uid); return p ? p.naam : 'De ander'; };
function nieuwsVel() {
  const items = nieuws.items;
  if (!items.length) return;
  const regels = items.slice(0, 12).map((n) => `<a class="nieuwregel" href="#/dag/${n.datum || vandaag()}"><span>${esc(n.tekst)}</span><small>${esc(doorNaam(n.door))}, ${new Date(n.wanneer).toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></a>`).join('');
  openVel(`<h2 id="velKop">Nieuw sinds je laatste keer</h2>${regels}${items.length > 12 ? `<p class="klein">En nog ${items.length - 12} meer.</p>` : ''}
    <div class="knoppen"><button type="button" class="knop" data-doe="gezien" data-tot="${esc(items[0].wanneer)}">Gezien</button><button type="button" class="knop licht" data-doe="sluit">Sluiten</button></div>`);
}

/* ---------- To-do ---------- */
const todoRegel = (t) => `<div class="todo${t.klaar ? ' klaar' : ''}">
    <button class="vinkje" data-vink="${t.id}" aria-pressed="${t.klaar}" aria-label="${t.klaar ? 'Weer openzetten' : 'Afvinken'}: ${esc(t.tekst)}">✓</button>
    <button class="todotekst" data-todo="${t.id}"><b>${esc(t.tekst)}</b><small>${[t.datum ? (t.datum < vandaag() && !t.klaar ? '<span class="let let-fout">' + esc(kortNaam(t.datum)) + '</span>' : esc(kortNaam(t.datum))) : '', t.wie_id ? esc(naam(t.wie_id)) : '', t.notitie ? esc(t.notitie.slice(0, 60)) + (t.notitie.length > 60 ? '…' : '') : ''].filter(Boolean).join(' · ')}</small></button>
  </div>`;

async function todoScherm() {
  const nr = schermNr;
  const v = vandaag();
  scherm.innerHTML = '<h1 style="margin-bottom:1rem">To-do</h1><p class="leegte">Even laden…</p>';
  const lijst = await api.haal('gp_todo', `select=*&or=(klaar.is.false,klaar_op.gte.${encodeURIComponent(new Date(Date.now() - 14 * 864e5).toISOString())})&order=datum.asc.nullslast,gemaakt_op.asc`);
  if (nr !== schermNr) return;
  const open = lijst.filter((t) => !t.klaar);
  const groep = (titel, items) => (items.length ? `<section><h2 class="sec">${titel}</h2><div class="kaart">${items.map(todoRegel).join('')}</div></section>` : '');
  scherm.innerHTML = `<h1 style="margin-bottom:1rem">To-do</h1>
    <form class="snel" data-form="todo-snel"><label class="verborgen" for="snelTodo">Nieuwe to-do</label>
      <input id="snelTodo" name="tekst" required maxlength="200" placeholder="Wat moet er gebeuren?" autocomplete="off">
      <button class="knop" aria-label="Toevoegen">+</button></form>
    <div class="todoraam">${groep('Te laat of vandaag', open.filter((t) => t.datum && t.datum <= v))}
    ${groep('Binnenkort', open.filter((t) => t.datum && t.datum > v))}
    ${groep('Zonder datum', open.filter((t) => !t.datum))}</div>
    ${open.length ? '' : '<p class="leegte">Niets te doen. Mooi zo.</p>'}
    ${lijst.some((t) => t.klaar) ? `<details class="kaart vol"><summary>Klaar, afgelopen twee weken</summary>${lijst.filter((t) => t.klaar).map(todoRegel).join('')}</details>` : ''}`;
  scherm.dataset.todo = JSON.stringify(lijst);
}

function todoVel(t) {
  const nieuw = !t;
  t = t || { tekst: '', notitie: '', wie_id: null, datum: '' };
  const wie = kiesbaar().filter((p) => p.soort === 'ouder');
  openVel(`<form data-form="todo" data-id="${nieuw ? '' : t.id}">
      <h2 id="velKop">${nieuw ? 'Nieuwe to-do' : 'To-do'}</h2>
      <label class="veld">Wat?<input name="tekst" required maxlength="200" value="${esc(t.tekst)}" autocomplete="off"></label>
      ${notitieVeld('todoNotitie', t.notitie, 2000, 'Eventueel meer uitleg.')}
      <fieldset><legend>Voor wie?</legend><div class="keuzes">${radio('wie', '', !t.wie_id, 'Samen')}${wie.map((p) => radio('wie', p.id, t.wie_id === p.id, rondje(p.id, 'klein') + esc(p.naam))).join('')}</div></fieldset>
      <label class="veld">Wanneer klaar?<input name="datum" type="date" value="${t.datum || ''}"><small>Leeg laten mag.</small></label>
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Opslaan</button><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
      ${nieuw ? '' : '<div class="knoppen"><button type="button" class="knop gevaar" data-doe="todoweg">Verwijderen</button></div>'}
    </form>`);
}

async function bewaarTodo(f) {
  const fd = new FormData(f);
  const velden = { tekst: String(fd.get('tekst') || '').trim(), notitie: String(fd.get('notitie') || '').trim() || null, wie_id: fd.get('wie') || null, datum: fd.get('datum') || null };
  if (!velden.tekst) throw new Error('Vul in wat er moet gebeuren.');
  if (f.dataset.id) await api.wijzig('gp_todo', 'id=eq.' + f.dataset.id, velden);
  else await api.voegToe('gp_todo', velden);
}

// Notitieveld met microfoon om in te spreken.
function notitieVeld(id, waarde, max, uitleg) {
  return `<div class="veld"><label for="${id}">Notities</label>
      <div class="metmic"><textarea id="${id}" name="notitie" rows="4" maxlength="${max}">${esc(waarde || '')}</textarea>
      ${kanDicteren ? `<button type="button" class="mic" data-dicteer="${id}" aria-pressed="false" aria-label="Inspreken"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>` : ''}</div>
      <small>${uitleg}${kanDicteren ? ' Tik op de microfoon om in te spreken.' : ''}</small></div>`;
}

/* ---------- Foto's en screenshots bij een afspraak ---------- */
async function toonBijlagen(afspraakId, magWissen) {
  const vak = vel.querySelector('[data-fotos]');
  if (!vak) return;
  try {
    const lijst = await api.haal('gp_bijlagen', `select=id,pad&afspraak_id=eq.${afspraakId}&order=gemaakt_op.asc`);
    if (!lijst.length) { vak.innerHTML = ''; return; }
    const uit = vak.closest('details');
    if (uit) uit.open = true;
    const adressen = Object.fromEntries((await api.bijlageAdressen(lijst.map((b) => b.pad))).map((x) => [x.pad, x.adres]));
    vak.innerHTML = lijst.map((b) => `<div class="foto"><a href="${esc(adressen[b.pad] || '#')}" target="_blank" rel="noopener"><img src="${esc(adressen[b.pad] || '')}" alt="Bijlage" loading="lazy"></a>${magWissen ? `<button type="button" class="fotoweg" data-doe="bijlageweg" data-bid="${b.id}" data-pad="${esc(b.pad)}" aria-label="Foto verwijderen">×</button>` : ''}</div>`).join('');
  } catch (e) {
    vak.innerHTML = `<p class="klein">Foto's laden lukte niet: ${esc(e.message)}</p>`;
  }
}
const CATEGORIE = { gewoon: 'Afspraak', spelen: 'Spelen', medisch: 'Medisch', visite: 'Visite', belangrijk: 'Belangrijke datum' };
const SOORTTEKEN = { gewoon: '📅', spelen: '🧸', medisch: '✚', visite: '☕', belangrijk: '★' };
const catTeken = (c) => (c === 'medisch' ? '<span class="cat med" aria-label="Medisch">✚</span>' : c === 'belangrijk' ? '<span class="cat bel" aria-label="Belangrijk">★</span>' : '');
const soortenVoor = (wie) => {
  if (wie === 'gezin') return ['gewoon', 'visite', 'belangrijk', 'medisch'];
  if (wie === 'kinderen') return ['spelen', 'gewoon', 'medisch', 'belangrijk'];
  const p = pers(wie);
  return p && p.soort === 'kind' ? ['spelen', 'gewoon', 'medisch', 'belangrijk'] : ['gewoon', 'medisch', 'visite', 'belangrijk'];
};
const gezinsleden = () => personen.filter((p) => p.actief && (p.soort === 'ouder' || p.soort === 'kind'));
const kinderen = () => personen.filter((p) => p.actief && p.soort === 'kind');
const metEn = (namen) => (namen.length > 1 ? namen.slice(0, -1).join(', ') + ' en ' + namen[namen.length - 1] : namen[0] || '');

// Stap 1 van een nieuwe afspraak: voor wie? Of een voorstel uit geplakte tekst.
function nieuwVel(d) {
  openVel(`<div class="stappen">
      <h2 id="velKop">Nieuwe afspraak</h2>
      <button type="button" class="knop breed" data-doe="inspreken" data-datum="${d}">🎤 Afspraak inspreken</button>
      <p class="stapvraag">Of kies: voor wie is het?</p>
      <div class="kiesgrid">${gezinsleden().map((p) => `<button type="button" class="kiesgroot" data-stapwie="${p.id}" data-datum="${d}">${rondje(p.id)}<span>${esc(p.naam)}</span></button>`).join('')}
        ${kinderen().length > 1 ? `<button type="button" class="kiesgroot" data-stapwie="kinderen" data-datum="${d}"><span class="duo" aria-hidden="true">${kinderen().map((p) => rondje(p.id)).join('')}</span><span>${esc(metEn(kinderen().map((p) => p.naam)))}</span></button>` : ''}
        <button type="button" class="kiesgroot" data-stapwie="gezin" data-datum="${d}"><span class="p eten" aria-hidden="true">👪</span><span>Hele gezin</span></button></div>
      <details class="uitklap"><summary>Voorstel uit een mail of bericht</summary>
        <div class="veld"><label for="plakTekst">Plak hier de tekst</label>
          <textarea id="plakTekst" rows="6" maxlength="4000" placeholder="Bijvoorbeeld de mail van de tandarts"></textarea>
          <small>Datum, tijd, plek en soort worden eruit gehaald. Je kunt alles daarna nakijken. Tip: kies in een mail of bericht 'Delen' en dan Gezinsplanner.</small></div>
        <button type="button" class="knop breed" data-doe="plakvoorstel" data-datum="${d}">Voorstel maken</button></details>
      ${ietsAnders(d)}
      <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </div>`);
}
// Vanaf het dagscherm, en op de laptop overal: ook een werkdag, een idee of een schooltaak die op deze dag nog niet is ingevuld.
function ietsAnders(d) {
  if (scherm.dataset.datum !== d && !breed()) return '';
  const dag = dagen[d] && dagDelen(d);
  const taken = dag ? ['oppas', ...SCHOOL].filter((t) => !dag.per[t] && !(dag.vrij && SCHOOL.includes(t))) : [];
  return `<p class="stapvraag">Of iets anders</p><div class="toevoegen"><button type="button" data-werk="" data-datum="${d}">Werkdag</button><button type="button" data-doe="ideenieuw" data-datum="${d}">Idee</button>${taken.map((t) => `<button type="button" data-doe="taaknieuw" data-soort="${t}" data-datum="${d}">${TAKEN[t].naam}</button>`).join('')}</div>`;
}

// Stap 2: wat voor afspraak? Bij een kind staat spelen bovenaan.
function soortVel(d, wie) {
  const wieNaam = wie === 'gezin' ? 'Hele gezin' : wie === 'kinderen' ? metEn(kinderen().map((p) => p.naam)) : naam(wie);
  openVel(`<div class="stappen">
      <h2 id="velKop">Nieuwe afspraak</h2>
      <p class="stapvraag">${wie === 'gezin' || wie === 'kinderen' ? '' : rondje(wie, 'klein')}${esc(wieNaam)}: wat voor afspraak?</p>
      <div class="kiesgrid">${soortenVoor(wie).map((k) => `<button type="button" class="kiesgroot soort-${k}" data-stapsoort="${k}" data-wie="${wie}" data-datum="${d}"><span class="p eten" aria-hidden="true">${SOORTTEKEN[k]}</span><span>${CATEGORIE[k]}</span></button>`).join('')}</div>
      <div class="knoppen"><button type="button" class="knop licht" data-nieuw="" data-datum="${d}">Terug</button><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </div>`);
}

// Wie haalt die dag uit school? Die brengt meestal ook naar het spelen.
async function haaltUitSchool(d) {
  try { const { rijen } = await overzicht(d, d); const h = rijen.find((r) => r.taak === 'halen' && !r.vervalt); return h ? h.wie_id : null; } catch (e) { return null; }
}
function details(a) {
  const delen = [];
  if (a.notitie) delen.push(`<p class="notitieblok">${esc(a.notitie)}</p>`);
  if (a.link) delen.push(`<p><a class="knop licht" href="${esc(a.link)}" target="_blank" rel="noopener">Mail of bericht openen</a></p>`);
  if (a.bijlagen) delen.push('<div class="fotos" data-fotos>Foto\'s laden…</div>');
  return delen.length ? `<div class="details">${delen.join('')}</div>` : '';
}

/* ---------- Dag ---------- */
// Eén verzoek levert twee weken. Zo staat een andere dag meteen in beeld en werkt het ook zonder internet.
let dagen = lees('dagen', {});
let ander = null; // waar de ander is: alleen in het geheugen, niet bewaren op de telefoon
let voorstellen = 0;
let dagHtml = '';
async function haalDagen(d, marge = 7) {
  const van = plus(d, -marge);
  const tot = plus(d, marge);
  const r = await api.rpc('gp_dagen', { van, tot });
  const op = Date.now();
  const open = r.todo;
  for (let x = van; x <= tot; x = plus(x, 1)) {
    const van1 = (lijst) => lijst.filter((y) => y.datum === x);
    dagen[x] = { op, rijen: van1(r.overzicht), afs: van1(r.agenda), ideeen: van1(r.ideeen), oppasOk: van1(r.oppas_ok), todos: open.filter((t) => t.datum === x || (x === vandaag() && t.datum < x)) };
  }
  Object.keys(dagen).sort((a, b) => dagen[b].op - dagen[a].op || a.localeCompare(b)).slice(45).forEach((k) => delete dagen[k]);
  bewaar('dagen', dagen);
  ander = r.ander ? { ...r.ander, op } : null;
  voorstellen = r.voorstellen;
  nieuws = { items: r.nieuws, op };
}
const klokMetDag = (moment) => { const t = new Date(moment); return (t.toDateString() === new Date().toDateString() ? '' : t.toLocaleDateString('nl-NL', { weekday: 'short' }) + ' ') + t.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); };

async function dagScherm([d]) {
  if (!isDatum(d)) d = vandaag();
  await toonBewaard([d], dagKop(d), () => tekenDag(d), () => haalDagen(d));
}
// Eerst wat er al bewaard is, daarna de verse stand. Voor een dag en voor de week op de laptop.
async function toonBewaard(nodig, kop, teken, haal) {
  const nr = schermNr;
  const eerst = nodig.every((x) => dagen[x]);
  const stand = eerst ? Math.min(...nodig.map((x) => dagen[x].op)) : 0;
  if (eerst) teken();
  else scherm.innerHTML = kop + '<p class="leegte">Even laden…</p>';
  zetStand(eerst ? 'bijwerken…' : '');
  try {
    await haal();
  } catch (e) {
    if (e.uitgelogd || !eerst) throw e;
    if (nr !== schermNr) return;
    if (!nieuws.op) { nieuws.op = 1; teken(); }
    zetStand(`${e.offline ? 'geen verbinding' : 'bijwerken lukte niet'}, stand van ${klokMetDag(stand)}`);
    return;
  }
  toonTeller();
  if (nr !== schermNr) return;
  teken();
  zetStand('');
}
function zetStand(tekst) {
  const el = document.getElementById('dagstand');
  if (el) el.textContent = tekst;
}
function dagKop(d) {
  const v = vandaag();
  const sub = d === v ? 'Vandaag' : d === plus(v, 1) ? 'Morgen' : d === plus(v, -1) ? 'Gisteren' : '';
  const strook = [-3, -2, -1, 0, 1, 2, 3].map((i) => {
    const x = plus(d, i);
    const dt = new Date(x + 'T12:00');
    return `<a class="dagje${i === 0 ? ' gekozen' : ''}${x === v ? ' vandaag' : ''}" href="#/dag/${x}" ${i === 0 ? 'aria-current="date"' : ''} aria-label="${esc(dagNaam(x))}">${dt.toLocaleDateString('nl-NL', { weekday: 'short' }).replace('.', '')}<b>${dt.getDate()}</b></a>`;
  }).join('');
  return `<div class="dagkop" data-dag="${d}">
      <div class="dagtitel"><small>${sub}<span id="dagstand" role="status"></span>&nbsp;</small><h1>${esc(groot(dagNaam(d)))}</h1></div>
      ${d === v ? '' : '<a class="naarvandaag" href="#/dag"><span aria-hidden="true">↩</span>Vandaag</a>'}
    </div>
    <nav class="strook" aria-label="Andere dag"><a class="blader" href="#/dag/${plus(d, -7)}" aria-label="Week terug">‹</a>${strook}<a class="blader" href="#/dag/${plus(d, 7)}" aria-label="Week verder">›</a></nav>`;
}
// Alleen bij vandaag: waar de ander is, wat er nieuw is en wat er uit Google Agenda klaarstaat.
function meldRij() {
  // Net geopend en nog geen antwoord: houd de plek vrij, zodat de dag straks niet verspringt onder je vinger.
  if (!nieuws.op) return '<div class="meldrij"></div>';
  const p = personen.find((x) => x.soort === 'ouder' && x.user_id && x.user_id !== api.mijnId());
  const delen = [
    ander && p && Date.now() - ander.op < 15 * 60000 ? `<span class="waar">${rondje(p.id, 'klein')}<span><b>${esc(p.naam)}:</b> ${esc(ander.plek === 'Thuis' ? 'thuis' : ander.plek)} sinds ${klokMetDag(ander.sinds)}</span></span>` : '',
    nieuws.items.length ? `<button type="button" data-doe="nieuws">${nieuws.items.length} nieuw</button>` : '',
    voorstellen ? `<a href="#/google" aria-label="${voorstellen} voorstel${voorstellen === 1 ? '' : 'len'} uit Google Agenda">${voorstellen} uit Google</a>` : ''
  ].filter(Boolean);
  return delen.length ? `<div class="meldrij">${delen.join('')}</div>` : '';
}
// Wat er op een dag staat, uit de bewaarde gegevens.
function dagDelen(d) {
  const { rijen, afs, ideeen, oppasOk, todos } = dagen[d];
  const per = Object.fromEntries(rijen.filter((r) => r.taak !== 'werk' && r.taak !== 'vrij').map((r) => [r.taak, r]));
  const letop = botsingen(afs);
  return { per, werk: rijen.filter((r) => r.taak === 'werk'), vrij: rijen.find((r) => r.taak === 'vrij'), afs: afs.map((a) => ({ ...a, letop: letop.get(a.afspraak_id) })), ideeen, oppasOk, todos };
}
// Bij welke dag een knop hoort: een kolom in de week op de laptop, een venster, of de dag die in beeld is.
const dagBij = (el) => el.closest('[data-kolom]')?.dataset.kolom || el.dataset.datum || scherm.dataset.datum;
const afspraakOp = (d, id) => dagDelen(d).afs.find((a) => a.afspraak_id === id);

// Niets veranderd: laat het scherm met rust. Een andere dag of week begint bovenaan.
function zetBeeld(sleutel, html) {
  const stond = scherm.querySelector('.dagkop[data-dag]')?.dataset.dag;
  if (stond !== sleutel || html !== dagHtml) scherm.innerHTML = html;
  dagHtml = html;
  if (stond !== sleutel) window.scrollTo(0, 0);
}
const vrijBand = (x, stijl = '') => `<div class="band vrij"${stijl}><span aria-hidden="true">☀</span><span><b>${esc(x.tekst)}</b> · geen school</span></div>`;
const werkBand = (w) => `<button class="band" data-werk="${w.wie_id}" style="--k:${kleurVan(w.wie_id)}"><span class="stip" aria-hidden="true"></span><span><b>${esc(naam(w.wie_id))} ${vervoeg(w.wie_id, 'werkt')}</b> · ${(DAGDEEL[w.tekst] || '').toLowerCase()}</span></button>`;
function oppasBand(op, oppasOk) {
  if (!op || op.vervalt) return '';
  const label = taakLabel(op);
  return `<button class="band" data-taak="oppas" style="--k:${kleurVan(op.wie_id)}"><span class="stip" aria-hidden="true"></span><span><b>${esc(naam(op.wie_id))} ${pastOp(op.wie_id)}</b>${label ? ' ' + label : ''}${isOppas(op.wie_id) ? (oppasOk.some((x) => x.wie_id === op.wie_id) ? ' <span class="ok">✓ bevestigd</span>' : ' <span class="let">nog niet bevestigd</span>') : ''}</span></button>`;
}
function tekenDag(d) {
  const { per, werk, vrij, afs, ideeen, oppasOk, todos } = dagDelen(d);
  zetBeeld(d, dagKop(d)
    + (d === vandaag() ? meldRij() : '')
    + '<div class="dagraam"><div>'
    + (vrij ? vrijBand(vrij) : '')
    + werk.map(werkBand).join('')
    + oppasBand(per.oppas, oppasOk)
    + tijdlijn(per, afs)
    + '</div><div class="dagzij">'
    + etenRegel(per.eten)
    + (todos.length ? `<h2 class="sec">To-do</h2><div class="kaart">${todos.map(todoRegel).join('')}</div>` : '')
    + ideeenBlok(ideeen)
    + '</div></div>');
  scherm.dataset.datum = d;
  scherm.dataset.todo = JSON.stringify(todos);
}

// Meerdaags: 'dag 2 van 3'. Leeg bij een gewone afspraak.
const dagVan = (a) => (a.dagen > 1 ? ` (dag ${a.dag_nr}/${a.dagen})` : '');
const meerdaagsRegel = (a) => (a.dagen > 1 ? `Dag ${a.dag_nr} van ${a.dagen} · t/m ${esc(kortNaam(a.laatste_dag))}` : '');
const kleurVan = (id, mengen = false) => (pers(id) ? (mengen ? achtergrond(pers(id)) : pers(id).kleur) : '#8a7f74');

function taakLabel(r) {
  if (r.waarschuwing) return `<span class="let let-fout">${r.taak === 'oppas' ? esc(naam(r.wie_id)) + ' is niet ingesteld' : samen(r.wie_id) ? 'een van beiden werkt dan' : esc(naam(r.wie_id)) + ' werkt dan'}</span>`;
  if (r.bron === 'uitzondering') return `<span class="let">${r.vervalt ? 'vervalt deze keer' : 'anders dan normaal'}</span>`;
  return '';
}

const SCHOOLZIN = { brengen: ['brengt naar school', 'Brengen school'], overblijf: ['doet de overblijf', 'Overblijf'], halen: ['haalt uit school', 'Halen school'] };
const STANDAARDTIJD = { brengen: '08:00', overblijf: '12:00', halen: '15:00' };

// Eén punt op de tijdlijn: tijd links, gekleurde stip, kaartje.
function punt({ tijd: t = '', weg = false, kleur = '#c9bfb3', klasse = '', inhoud }) {
  return `<li class="tl${klasse ? ' ' + klasse : ''}"><span class="tl-t">${weg ? '<small>weg</small>' : ''}${t}</span><span class="tl-stip" style="--k:${kleur}" aria-hidden="true"></span>${inhoud}</li>`;
}

// Wat er wanneer gebeurt, op volgorde. Het dagscherm en de week op de laptop tekenen het elk op hun eigen manier.
function punten(per, afs) {
  const uit = [];
  for (const t of SCHOOL) {
    const r = per[t];
    if (r) uit.push({ sort: tijd(r.tijd) || STANDAARDTIJD[t], tijd: tijd(r.tijd), kleur: r.vervalt ? '' : kleurVan(r.wie_id, true), klasse: r.vervalt ? 'uit' : '', taak: t, r });
  }
  for (const a of afs) {
    const laatsteDag = a.dagen > 1 && a.dag_nr === a.dagen && a.eind_tijd;
    const hele = !a.begin_tijd && !a.vertrek && !laatsteDag;
    uit.push({
      sort: laatsteDag ? tijd(a.eind_tijd) : hele ? '00:00' : tijd(a.vertrek || a.begin_tijd),
      tijd: laatsteDag ? '<small>tot</small>' + tijd(a.eind_tijd) : hele ? (a.categorie === 'belangrijk' ? '★' : '<small>hele dag</small>') : tijd(a.vertrek || a.begin_tijd),
      weg: !!a.vertrek, kleur: kleurVan(a.brengt_id || a.haalt_id || a.personen[0]),
      klasse: [a.categorie !== 'gewoon' ? a.categorie : '', a.gaat_niet_door ? 'uit' : ''].filter(Boolean).join(' '), a
    });
  }
  return uit.sort((x, y) => x.sort.localeCompare(y.sort));
}
function schoolKaart({ taak, r }) {
  const label = taakLabel(r);
  const kop = r.vervalt ? `${SCHOOLZIN[taak][1]}: niemand` : `${esc(naam(r.wie_id))} ${vervoeg(r.wie_id, SCHOOLZIN[taak][0])}`;
  return `<button class="tl-kaart" data-taak="${taak}"><b>${kop}</b>${label ? `<small>${label}</small>` : ''}</button>`;
}
function tijdlijn(per, afs) {
  const lijst = punten(per, afs);
  if (!lijst.length) return '<p class="leegte">Geen school en geen afspraken.</p>';
  return `<ol class="tijdlijn">${lijst.map((x) => punt({ ...x, inhoud: x.a ? afspraakKaart(x.a) : schoolKaart(x) })).join('')}</ol>`;
}

function etenRegel(r) {
  const leeg = !r || r.vervalt || !r.tekst;
  const anders = r && r.bron === 'uitzondering' && !leeg ? ' <span class="let">anders dan normaal</span>' : '';
  return `<button class="etenvak${leeg ? ' leeg' : ''}" data-taak="eten"><span aria-hidden="true">🍲</span><span>${leeg ? 'Eten: nog niet ingevuld' : 'Vanavond: <b>' + esc(r.tekst) + '</b>'}${anders}</span></button>`;
}

const HERHALING = { geen: 'Eén keer', week: 'Elke week', '2weken': 'Om de week', maand: 'Elke maand', jaar: 'Elk jaar' };
const heleGezin = (ids) => {
  const gezin = personen.filter((p) => p.actief && (p.soort === 'ouder' || p.soort === 'kind')).map((p) => p.id);
  return gezin.length > 1 && gezin.every((id) => ids.includes(id));
};
const wieGaan = (ids) => (heleGezin(ids) ? 'Hele gezin' : ids.map((id) => esc(naam(id))).join(', '));
const tijdvak = (a) => (a.begin_tijd ? tijd(a.begin_tijd) + (a.eind_tijd ? '–' + tijd(a.eind_tijd) : '') : '');

function vervoer(wie, anders, waarschuwing, woord) {
  if (!wie && !anders) return '';
  const rond = wie ? rondje(wie, 'klein') : '<span class="p klein niets" aria-hidden="true">–</span>';
  return `<span class="vv">${rond}${wie ? esc(naam(wie)) : 'Niemand'} ${vervoeg(wie, woord)}${anders ? ' <span class="let">deze keer</span>' : ''}${waarschuwing ? ` <span class="let let-fout">${samen(wie) ? 'een van beiden werkt' : 'werkt'} dan</span>` : ''}</span>`;
}

function vervoerRegel(a) {
  const zelfde = a.brengt_id && a.brengt_id === a.haalt_id && !!a.brengt_anders === !!a.haalt_anders && !!a.waarschuwing_brengen === !!a.waarschuwing_halen;
  const delen = zelfde ? [vervoer(a.brengt_id, a.brengt_anders, a.waarschuwing_brengen, 'brengt en haalt')]
    : [vervoer(a.brengt_id, a.brengt_anders, a.waarschuwing_brengen, 'brengt'), vervoer(a.haalt_id, a.haalt_anders, a.waarschuwing_halen, 'haalt')].filter(Boolean);
  return delen.length ? `<span class="vervoer">${delen.join('')}</span>` : '';
}

// Keuzevak: elke keer kies je één van de opties; niets gekozen = het gaat niet door.
function keuzeRegel(a) {
  const knoppen = [...a.keuzes, ''].map((k) => `<button type="button" class="kies" data-kies="${esc(k)}" data-id="${a.afspraak_id}" aria-pressed="${(a.keuze || '') === k}">${k ? esc(k) : 'Niet'}</button>`).join('');
  const gekozen = !!a.keuze;
  return `<div class="tl-kaart keuzevak${gekozen ? '' : ' stil'}">
      <span><b>${esc(a.titel)}${gekozen ? ': ' + esc(a.keuze) : ''}</b><small>${gekozen ? [tijdvak(a), a.meenemen ? '🎒 ' + esc(a.meenemen) : '', a.notitie ? esc(a.notitie) : ''].filter(Boolean).join(' · ') : 'Niets gekozen, dus niet'}</small>
        ${gekozen && (a.brengt_id || a.haalt_id) ? `<small>${vervoerRegel(a)}</small>` : ''}
        <span class="kiesrij" role="group" aria-label="${esc(a.titel)}">${knoppen}</span></span>
      <button type="button" class="meer" data-keer="${a.afspraak_id}" aria-label="Meer aanpassen">⋯</button>
    </div>`;
}

// Wat er mis kan gaan op één dag: niemand brengt of haalt, of iemand zit op twee plekken tegelijk.
function botsingen(afs) {
  const uit = new Map();
  const voeg = (id, t) => { if (!uit.has(id)) uit.set(id, []); if (!uit.get(id).includes(t)) uit.get(id).push(t); };
  const doen = afs.filter((a) => !a.gaat_niet_door && (!a.keuzes || !a.keuzes.length || a.keuze));
  for (const a of doen) {
    if (a.categorie === 'spelen' && a.plek !== 'Thuis') {
      if (a.dag_nr === 1 && !a.brengt_id) voeg(a.afspraak_id, 'niemand brengt');
      if (a.dag_nr === a.dagen && !a.haalt_id) voeg(a.afspraak_id, 'niemand haalt');
    }
  }
  const ouders = personen.filter((p) => p.soort === 'ouder').map((p) => p.id);
  const wie = (a) => new Set([...a.personen, a.brengt_id, a.haalt_id].filter(Boolean).flatMap((id) => (samen(id) ? ouders : [id])));
  const vak = (a) => {
    if (a.dagen > 1) return null;
    const b = a.vertrek || a.begin_tijd;
    if (!b) return null;
    const s = tijdNaarMin(tijd(b));
    return [s, a.eind_tijd ? tijdNaarMin(tijd(a.eind_tijd)) : s + 60];
  };
  for (let i = 0; i < doen.length; i++) {
    for (let j = i + 1; j < doen.length; j++) {
      const [a, b] = [doen[i], doen[j]];
      const va = vak(a), vb = vak(b);
      if (a.datum !== b.datum || !va || !vb || va[0] >= vb[1] || vb[0] >= va[1]) continue;
      const wa = wie(a);
      const samenIn = [...wie(b)].filter((id) => wa.has(id));
      if (!samenIn.length) continue;
      const namen = samenIn.map(naam).join(' en ');
      voeg(a.afspraak_id, `${namen}: tegelijk met ${b.titel}`);
      voeg(b.afspraak_id, `${namen}: tegelijk met ${a.titel}`);
    }
  }
  return uit;
}

// Een vaste afspraak opent eerst voor alleen deze keer.
const doelVan = (a) => (a.herhaling === 'geen' ? `data-afspraak="${a.afspraak_id}"` : `data-keer="${a.afspraak_id}"`);
const plekVan = (a) => (a.plek ? esc(a.plek) + (a.plek_anders ? ' <span class="let">deze keer</span>' : '') : (a.plek_wisselt ? '<span class="let">plek nog invullen</span>' : ''));
function afspraakKaart(a) {
  if (a.keuzes && a.keuzes.length) return keuzeRegel(a);
  const plek = plekVan(a);
  const regels = [
    (a.letop || []).map((t) => `<span class="let">${esc(t)}</span>`).join(' '),
    meerdaagsRegel(a),
    [a.vertrek && a.begin_tijd ? 'begint ' + tijd(a.begin_tijd) + (a.eind_tijd && !(a.dagen > 1) ? ', tot ' + tijd(a.eind_tijd) : '') : a.eind_tijd && !(a.dagen > 1) ? 'tot ' + tijd(a.eind_tijd) : '', plek].filter(Boolean).join(' · '),
    a.personen.length ? wieGaan(a.personen) : '',
    vervoerRegel(a),
    a.meenemen ? '🎒 ' + esc(a.meenemen) : '',
    [a.notitie ? esc(a.notitie.length > 90 ? a.notitie.slice(0, 90) + '…' : a.notitie) : '', a.bijlagen ? `📎 ${a.bijlagen}` : '', a.link ? '🔗 bericht' : ''].filter(Boolean).join(' · ')
  ].filter(Boolean);
  return `<button class="tl-kaart" ${doelVan(a)}>
      <b>${catTeken(a.categorie)}${esc(a.titel)}</b>${a.gaat_niet_door ? '<small><span class="let">gaat deze keer niet door</span></small>' : ''}${regels.map((r) => `<small>${r}</small>`).join('')}
    </button>`;
}

/* ---------- Keukenscherm ---------- */
let keukenKlok = null;
let wekker = null;
async function laatWakker(aan) {
  try {
    if (aan && 'wakeLock' in navigator) { wekker = await navigator.wakeLock.request('screen'); wekker.addEventListener('release', () => { wekker = null; }); }
    else if (!aan && wekker) { await wekker.release(); wekker = null; }
  } catch (e) { /* niet toegestaan of niet ondersteund */ }
}
const klokTekst = () => new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });

function keukenDag(d, titel, rijen, afs, todos) {
  const r = rijen.filter((x) => x.datum === d);
  const vind = (t) => r.find((x) => x.taak === t);
  const delen = [];
  const vrij = vind('vrij');
  if (vrij) delen.push(`<div class="kk-balk">☀ ${esc(vrij.tekst)}, geen school</div>`);
  r.filter((x) => x.taak === 'werk').forEach((w) => delen.push(`<div class="kk-balk">${rondje(w.wie_id)} ${esc(naam(w.wie_id))} werkt (${(DAGDEEL[w.tekst] || '').toLowerCase()})</div>`));
  const regels = ['oppas', 'brengen', 'overblijf', 'halen'].map((t) => {
    const x = vind(t);
    if (!x || x.vervalt) return '';
    return `<div class="kk-rij">${rondje(x.wie_id)}<span>${TAKEN[t].naam}${x.waarschuwing ? ' <span class="let">let op</span>' : ''}</span><span class="t">${tijd(x.tijd)}</span></div>`;
  });
  const eten = vind('eten');
  if (eten && !eten.vervalt && eten.tekst) regels.push(`<div class="kk-rij"><span class="p eten" aria-hidden="true">🍲</span><span>${esc(eten.tekst)}</span></div>`);
  afs.filter((a) => a.datum === d && !a.gaat_niet_door && (!a.keuzes || a.keuze)).forEach((a) => {
    const vv = [a.brengt_id ? `${rondje(a.brengt_id, 'klein')} brengt` : '', a.haalt_id ? `${rondje(a.haalt_id, 'klein')} haalt` : ''].filter(Boolean).join(' ');
    const sub = [a.plek ? esc(a.plek) : (a.plek_wisselt ? 'plek nog invullen' : ''), vv, a.meenemen ? '🎒 ' + esc(a.meenemen) : ''].filter(Boolean).join(' · ');
    regels.push(`<div class="kk-rij kk-afs${a.categorie !== 'gewoon' ? ' ' + a.categorie : ''}"><span class="kk-tijd">${a.vertrek ? `<small>weg</small>${tijd(a.vertrek)}` : (tijd(a.begin_tijd) || (a.categorie === 'belangrijk' ? '★' : '<small>hele dag</small>'))}</span><span>${catTeken(a.categorie)}${esc(a.titel)}${a.keuze ? ': ' + esc(a.keuze) : ''}${dagVan(a)}${sub ? `<small>${sub}</small>` : ''}</span></div>`);
  });
  todos.filter((t) => t.datum === d || (titel === 'Vandaag' && t.datum < d)).forEach((t) => regels.push(`<div class="kk-rij"><span class="kk-vak" aria-hidden="true"></span><span>${esc(t.tekst)}${t.wie_id ? `<small>${esc(naam(t.wie_id))}</small>` : ''}</span></div>`));
  const inhoud = regels.filter(Boolean).join('') || '<p class="kk-leeg">Niets bijzonders</p>';
  return `<a class="kk-dag" href="#/dag/${d}"><h2>${titel} <small>${esc(dagNaam(d))}</small></h2>${delen.join('')}${inhoud}</a>`;
}

function keukenMini(d, rijen, afs) {
  const r = rijen.filter((x) => x.datum === d);
  const vind = (t) => r.find((x) => x.taak === t);
  const regels = [];
  const vrij = vind('vrij');
  if (vrij) regels.push(`☀ ${esc(vrij.tekst)}`);
  r.filter((x) => x.taak === 'werk').forEach((w) => regels.push(`${esc(naam(w.wie_id))} werkt`));
  afs.filter((a) => a.datum === d && !a.gaat_niet_door && (!a.keuzes || a.keuze)).forEach((a) => regels.push(`${a.categorie === 'medisch' ? '✚ ' : a.categorie === 'belangrijk' ? '★ ' : ''}${tijd(a.vertrek || a.begin_tijd)} ${esc(a.titel)}${dagVan(a)}`));
  const eten = vind('eten');
  if (eten && !eten.vervalt && eten.tekst) regels.push(`🍲 ${esc(eten.tekst)}`);
  return `<a class="kk-mini" href="#/dag/${d}"><b>${esc(kortNaam(d))}</b>${regels.map((x) => `<span>${x}</span>`).join('') || '<span class="kk-leeg">Rustig</span>'}</a>`;
}

async function keukenScherm() {
  const nr = schermNr;
  const v = vandaag();
  const eind = plus(v, 6);
  const [{ rijen, oud }, { rijen: afs }, todos] = await Promise.all([
    overzicht(v, eind), agenda(v, eind),
    api.haal('gp_todo', `select=*&klaar=is.false&datum=lte.${plus(v, 1)}&order=datum.asc`).catch(() => [])
  ]);
  if (nr !== schermNr) return;
  const wakker = lees('keuken-wakker', true);
  scherm.innerHTML = `<div class="keuken">
      <div class="kk-kop"><div class="kk-klok" id="kkKlok">${klokTekst()}</div>
        <div class="kk-datum">${esc(groot(dagNaam(v)))}<small>Week ${weeknr(v)}</small></div>
        <div class="kk-knoppen">${'wakeLock' in navigator ? `<button class="knop licht" data-doe="wakker" aria-pressed="${wakker}">${wakker ? 'Scherm blijft aan' : 'Scherm mag uit'}</button>` : ''}<a class="knop licht" href="#/dag">Sluiten</a></div></div>
      <div class="kk-twee">${keukenDag(v, 'Vandaag', rijen, afs, todos)}${keukenDag(plus(v, 1), 'Morgen', rijen, afs, todos)}</div>
      <div class="kk-week">${[2, 3, 4, 5, 6].map((i) => keukenMini(plus(v, i), rijen, afs)).join('')}</div>
      ${standRegel(oud)}
    </div>`;
  if (wakker) laatWakker(true);
  // Klok elke 15 seconden; gegevens elke 5 minuten en na middernacht opnieuw.
  let tik = 0;
  keukenKlok = setInterval(() => {
    const el = document.getElementById('kkKlok');
    if (el) el.textContent = klokTekst();
    if (++tik >= 20 || vandaag() !== v) route();
  }, 15000);
}

/* ---------- Week ---------- */
// Kleine gekleurde stipjes voor de personen bij een regel in het weekoverzicht.
const stipjes = (ids = []) => `<span class="stipjes" aria-hidden="true">${ids.filter(pers).slice(0, 4).map((id) => `<i style="--k:${kleurVan(id, true)}"></i>`).join('')}</span>`;

const weekKnoppen = () => `<div class="toevoegen"><button data-doe="etenweek">🍲 Eten voor deze week</button>${etenWeek.some((e) => e.tekst && e.dag >= vandaag()) ? '<button data-doe="etenlijst">🛒 Eten op boodschappenlijst</button>' : ''}<a class="knoplink" href="#/oppas">👵 Oppasdagen</a></div>`;

async function weekScherm([d]) {
  const ma = maandagVan(isDatum(d) ? d : vandaag());
  // Drie weken tegelijk: zo staat de vorige of volgende week bij het bladeren meteen in beeld.
  if (breed()) return toonBewaard(weekVan(ma), weekKop(ma), () => tekenWeek(ma), () => haalDagen(plus(ma, 3), 10));
  const zo = plus(ma, 6);
  const nr = schermNr;
  const v = vandaag();
  const kop = `<div class="dagkop">
      <a class="blader" href="#/week/${plus(ma, -7)}" aria-label="Vorige week">‹</a>
      <h1>Week ${weeknr(ma)}<small>${maandKort(ma)} t/m ${maandKort(zo)}</small></h1>
      ${ma === maandagVan(v) ? '' : '<a class="naarvandaag" href="#/week"><span aria-hidden="true">↩</span>Deze week</a>'}
      <a class="blader" href="#/week/${plus(ma, 7)}" aria-label="Volgende week">›</a>
    </div>`;
  scherm.innerHTML = kop + '<p class="leegte">Even laden…</p>';
  const [{ rijen, oud }, { rijen: afs }, ideeen, oppasOk] = await Promise.all([overzicht(ma, zo), agenda(ma, zo), haalIdeeen(ma, zo), api.haal('gp_oppas_ok', `select=datum,wie_id&datum=gte.${ma}&datum=lte.${zo}`).catch(() => [])]);
  if (nr !== schermNr) return;

  const dagen = [];
  for (let i = 0; i < 7; i++) {
    const dag = plus(ma, i);
    const r = rijen.filter((x) => x.datum === dag);
    const vind = (t) => r.find((x) => x.taak === t);
    const wie = ['brengen', 'overblijf', 'halen'].map((t) => {
      const x = vind(t);
      if (!x) return '';
      if (x.vervalt) return `<span class="p klein niets" title="${TAKEN[t].naam}: niemand">–</span>`;
      return `<span title="${TAKEN[t].naam}: ${esc(naam(x.wie_id))}">${rondje(x.wie_id, 'klein')}</span>`;
    }).join('');
    const notities = [];
    const vrij = vind('vrij');
    if (vrij) notities.push(esc(vrij.tekst));
    r.filter((x) => x.taak === 'werk').forEach((x) => notities.push(`${stipjes([x.wie_id])}${esc(naam(x.wie_id))} werkt (${(DAGDEEL[x.tekst] || '').toLowerCase()})`));
    const op = vind('oppas');
    if (op && !op.vervalt) notities.push(`${stipjes([op.wie_id])}${esc(naam(op.wie_id))} ${pastOp(op.wie_id)}${oppasOk.some((x) => x.datum === dag && x.wie_id === op.wie_id) ? ' ✓' : ''}`);
    const eten = vind('eten');
    if (eten && !eten.vervalt && eten.tekst) notities.push(esc(eten.tekst));
    afs.filter((a) => a.datum === dag && !a.gaat_niet_door && (!a.keuzes || a.keuze)).forEach((a) => notities.push(`${stipjes(a.personen)}${a.categorie === 'medisch' ? '✚ ' : a.categorie === 'belangrijk' ? '★ ' : ''}${tijd(a.vertrek || a.begin_tijd)} ${esc(a.titel)}${a.keuze ? ' ' + esc(a.keuze) : ''}${dagVan(a)}${a.plek_wisselt && !a.plek ? ' (plek?)' : ''}`));
    ideeen.filter((x) => x.datum === dag).forEach((x) => notities.push(`<span class="ideetje">💡 ${esc(x.titel)}</span>`));
    if (r.some((x) => x.waarschuwing) || afs.some((a) => a.datum === dag && (a.waarschuwing_brengen || a.waarschuwing_halen)) || botsingen(afs.filter((a) => a.datum === dag)).size) notities.push('<span class="let">let op</span>');
    dagen.push(`<a class="wd${dag === v ? ' nu' : ''}" href="#/dag/${dag}"><b>${esc(kortNaam(dag))}</b><span class="wie">${wie || `<small>${vrij ? 'Geen school' : 'Geen vaste taken'}</small>`}</span>${notities.length ? `<small>${notities.join(' · ')}</small>` : ''}</a>`);
  }
  etenWeek = [...Array(7)].map((_, i) => { const dag = plus(ma, i); const e = rijen.find((x) => x.datum === dag && x.taak === 'eten'); return { dag, tekst: e && !e.vervalt ? e.tekst || '' : '' }; });
  scherm.innerHTML = kop
    + '<p class="legenda">Rondjes: brengen, overblijf, halen. Tik op een dag om iets te wijzigen.</p>'
    + `<div class="kaart">${dagen.join('')}</div>`
    + weekKnoppen() + standRegel(oud);
}

/* ---------- Week op de laptop: zeven kolommen, alles meteen aan te klikken ---------- */
const weekVan = (ma) => [0, 1, 2, 3, 4, 5, 6].map((i) => plus(ma, i));
function weekKop(ma, knoppen = '') {
  const nu = maandagVan(vandaag());
  return `<div class="dagkop weekkop" data-dag="week ${ma}">
      <a class="blader" href="#/week/${plus(ma, -7)}" aria-label="Vorige week" title="Vorige week (pijltje links)">‹</a>
      <a class="blader" href="#/week/${plus(ma, 7)}" aria-label="Volgende week" title="Volgende week (pijltje rechts)">›</a>
      <h1>${maandKort(ma)} t/m ${maandKort(plus(ma, 6))}<small>Week ${weeknr(ma)}<span id="dagstand" role="status"></span></small></h1>
      ${ma === nu ? '' : '<a class="naarvandaag" href="#/week"><span aria-hidden="true">↩</span>Deze week</a>'}
      ${knoppen}
    </div>${ma === nu ? meldRij() : ''}`;
}
const WEEKZIN = { brengen: 'brengt', overblijf: 'overblijf', halen: 'haalt' };
const weekRegel = (doel, klasse, t, tekst, bij = '') => `<li><button class="wk-regel ${klasse}" ${doel}><span class="wk-t">${t}</span>${tekst}${bij ? `<small>${bij}</small>` : ''}</button></li>`;
function weekPunt({ tijd: t, klasse, taak, r, a }) {
  if (taak) {
    const tekst = r.vervalt ? `<span class="p klein niets" aria-hidden="true">–</span><span>${SCHOOLZIN[taak][1].toLowerCase()}<span class="verborgen">: niemand</span></span>`
      : `${rondje(r.wie_id, 'klein')}<span><span class="verborgen">${esc(naam(r.wie_id))} </span>${vervoeg(r.wie_id, WEEKZIN[taak])}</span>`;
    return weekRegel(`data-taak="${taak}" title="${r.vervalt ? `${SCHOOLZIN[taak][1]}: niemand` : `${esc(naam(r.wie_id))} ${vervoeg(r.wie_id, SCHOOLZIN[taak][0])}`}"`, klasse, t, tekst, taakLabel(r));
  }
  const keuzevak = a.keuzes && a.keuzes.length;
  // Een keuzevak waarvoor niets gekozen is, gaat niet door.
  if (keuzevak && !a.keuze) return weekRegel(`data-keer="${a.afspraak_id}"`, 'uit', t, `<span>${esc(a.titel)}</span>`);
  const bekend = a.personen.length && a.personen.every((id) => a.titel.includes(naam(id)));
  const regels = [
    (a.letop || []).map((x) => `<span class="let">${esc(x)}</span>`).join(' '),
    a.gaat_niet_door ? '<span class="let">gaat deze keer niet door</span>' : '',
    a.dagen > 1 ? '' : a.vertrek ? tijdvak(a) : a.eind_tijd ? 'tot ' + tijd(a.eind_tijd) : '',
    a.dagen > 1 ? `Dag ${a.dag_nr} van ${a.dagen}` : '',
    plekVan(a),
    a.personen.length && !bekend ? wieGaan(a.personen) : '',
    vervoerRegel(a)
  ].filter(Boolean);
  // Zonder tijd is het de hele dag; dan staat het vanzelf bovenaan.
  return `<li><button class="wk-kaart ${klasse}" ${keuzevak ? `data-keer="${a.afspraak_id}"` : doelVan(a)}>
      ${/\d/.test(t) ? `<span class="wk-t">${a.vertrek ? '<small>weg</small>' : ''}${t}</span>` : ''}<b>${catTeken(a.categorie)}${esc(a.titel)}${a.keuze ? ': ' + esc(a.keuze) : ''}</b>${regels.map((x) => `<small>${x}</small>`).join('')}</button></li>`;
}
function weekKolom(d, i, vrij) {
  const { per, werk, afs, ideeen, oppasOk, todos: alle } = dagDelen(d);
  const v = vandaag();
  const nu = d === v;
  // Wat te laat is, staat in deze week al bij vandaag.
  const todos = d < v && maandagVan(d) === maandagVan(v) ? [] : alle;
  const eten = per.eten && !per.eten.vervalt ? per.eten.tekst || '' : '';
  const dt = new Date(d + 'T12:00');
  return `<section class="wk-dag${nu ? ' nu' : ''}" data-kolom="${d}" style="grid-column:${i + 1}" aria-label="${esc(dagNaam(d))}">
      <div class="wk-kop"><a href="#/dag/${d}" title="Dag openen"${nu ? ' aria-current="date"' : ''}>${dt.toLocaleDateString('nl-NL', { weekday: 'short' }).replace('.', '')} <b>${dt.getDate()}</b></a>
        <button type="button" data-nieuw="" data-datum="${d}" aria-label="Afspraak op ${esc(dagNaam(d))}" title="Afspraak op deze dag">+</button></div>
      <div class="wk-dagdeel">${vrij ? vrijBand(vrij) : ''}${werk.map(werkBand).join('')}${oppasBand(per.oppas, oppasOk)}
        <ol>${punten(per, afs).map(weekPunt).join('')}</ol></div>
      <button class="etenvak${eten ? '' : ' leeg'}" data-taak="eten"${eten ? '' : ' aria-label="Eten invullen" title="Eten invullen"'}><span aria-hidden="true">🍲</span><span>${esc(eten)}</span></button>
      <div class="wk-rest">${todos.length ? `<div class="kaart">${todos.map((t) => todoRegel(t.datum === d ? { ...t, datum: null } : t)).join('')}</div>` : ''}${ideeen.length ? `<div class="kaart ideeen">${ideeen.map(ideeRegel).join('')}</div>` : ''}</div>
    </section>`;
}
function tekenWeek(ma) {
  const reeks = weekVan(ma);
  const delen = reeks.map(dagDelen);
  etenWeek = reeks.map((dag, i) => { const e = delen[i].per.eten; return { dag, tekst: e && !e.vervalt ? e.tekst || '' : '' }; });
  // Een vrije periode is één balk over de dagen heen; een losse vrije dag staat in zijn eigen kolom.
  const vrij = [];
  delen.forEach(({ vrij: x }, i) => {
    const vorige = vrij.at(-1);
    if (x && vorige && vorige.tekst === x.tekst && vorige.tot === i - 1) vorige.tot = i;
    else if (x) vrij.push({ tekst: x.tekst, van: i, tot: i });
  });
  zetBeeld('week ' + ma, weekKop(ma, weekKnoppen())
    + `<div class="weekraam">${reeks.map((d, i) => weekKolom(d, i, vrij.find((x) => x.van === i && x.tot === i))).join('')}${vrij.filter((x) => x.tot > x.van).map((x) => vrijBand(x, ` style="grid-column:${x.van + 1} / ${x.tot + 2}"`)).join('')}</div>`);
  scherm.dataset.nieuwop = reeks.includes(vandaag()) ? vandaag() : ma;
  scherm.dataset.todo = JSON.stringify(delen.flatMap((x) => x.todos));
}

let etenWeek = [];
function etenWeekVel() {
  openVel(`<form data-form="etenweek">
      <h2 id="velKop">Eten voor deze week</h2>
      ${etenWeek.map((e, i) => `<label class="veld">${esc(groot(dagNaam(e.dag)))}<input name="eten${i}" maxlength="80" value="${esc(e.tekst)}" placeholder="Nog niet ingevuld" autocomplete="off"></label>`).join('')}
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Opslaan</button><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </form>`);
}

async function bewaarEtenWeek(f) {
  const fd = new FormData(f);
  for (const [i, e] of etenWeek.entries()) {
    const nieuw = String(fd.get('eten' + i) || '').trim();
    if (nieuw === e.tekst) continue;
    await api.bewaarRij('gp_dagtaken', { datum: e.dag, taak: 'eten', afspraak_id: null, wie_id: null, tijd: null, tekst: nieuw || null, plek: null, vervalt: !nieuw }, 'datum,taak,afspraak_id');
  }
}

// Ingrediënten van het eten in deze week op de boodschappenlijst. Per gerecht onthouden we ze.
async function etenLijstVel() {
  const v = vandaag();
  const per = new Map();
  for (const e of etenWeek.filter((x) => x.tekst && x.dag >= v)) {
    const k = platTekst(e.tekst).slice(0, 80);
    if (!per.has(k)) per.set(k, { sleutel: k, naam: e.tekst.slice(0, 80), dagen: [] });
    per.get(k).dagen.push(kortNaam(e.dag));
  }
  if (!per.size) { meld('Vul eerst in wat jullie eten', true); return; }
  const bekend = await api.haal('gp_gerechten', 'select=sleutel,ingredienten');
  const gerechten = [...per.values()].map((g) => ({ ...g, ingredienten: (bekend.find((b) => b.sleutel === g.sleutel) || {}).ingredienten || [] }));
  const veld = (g, i) => `<label class="veld">Wat heb je ervoor nodig?<input name="ingr${i}" maxlength="600" value="${esc(g.ingredienten.join(', '))}" placeholder="Bijvoorbeeld gehakt, ui, tomaten" autocomplete="off"></label>`;
  openVel(`<form data-form="etenlijst">
      <h2 id="velKop">Eten op de boodschappenlijst</h2>
      <p class="klein">Haal het vinkje weg bij wat je al in huis hebt. De planner onthoudt per gerecht wat erin gaat.</p>
      ${gerechten.map((g, i) => `<fieldset class="gerecht"><legend>${esc(g.naam)} <small>${esc(g.dagen.join(', '))}</small></legend>
        ${g.ingredienten.length ? `<div class="keuzes ingr">${g.ingredienten.map((x) => `<label><input type="checkbox" name="kies${i}" value="${esc(x)}" checked><span>${esc(x)}</span></label>`).join('')}</div>
          <details class="uitklap"><summary>Ingrediënten wijzigen</summary>${veld(g, i)}</details>` : veld(g, i)}</fieldset>`).join('')}
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Op de lijst zetten</button><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </form>`);
  vel.dataset.gerechten = JSON.stringify(gerechten);
}
async function bewaarEtenLijst(f) {
  const fd = new FormData(f);
  const nodig = [];
  for (const [i, g] of JSON.parse(vel.dataset.gerechten || '[]').entries()) {
    const nu = [...new Map(splitsBoodschappen(fd.get('ingr' + i)).map((x) => [platTekst(x), x])).values()].slice(0, 40);
    if (nu.join('|') !== g.ingredienten.join('|')) await api.bewaarRij('gp_gerechten', { sleutel: g.sleutel, naam: g.naam, ingredienten: nu, gewijzigd_op: new Date().toISOString() }, 'sleutel');
    const uit = g.ingredienten.filter((x) => !fd.getAll('kies' + i).includes(x)).map(platTekst);
    nodig.push(...nu.filter((x) => !uit.includes(platTekst(x))));
  }
  if (!nodig.length) throw new Error('Vul in wat je nodig hebt, of laat minstens één vinkje staan.');
  return zetOpLijst(nodig);
}

/* ---------- Vaste week ---------- */
async function vastScherm() {
  const nr = schermNr;
  const v = vandaag();
  scherm.innerHTML = '<h1>Vaste week</h1><p class="leegte">Even laden…</p>';
  const [regels, vrije, vaste] = await Promise.all([
    api.haal('gp_ritme', `select=*&or=(tot.is.null,tot.gte.${v})&order=vanaf.asc`),
    api.haal('gp_vrij', `select=*&tot=gte.${v}&order=van.asc`),
    api.haal('gp_afspraken', `select=*,gp_afspraak_personen(persoon_id)&soort=eq.gewoon&herhaling=neq.geen&or=(herhaal_tot.is.null,herhaal_tot.gte.${v})&order=begin_tijd.asc`)
  ]);
  vaste.sort((a, b) => weekdag(a.datum) - weekdag(b.datum) || String(a.begin_tijd).localeCompare(String(b.begin_tijd)));
  if (nr !== schermNr) return;
  const geldig = (wd, t) => {
    const r = regels.filter((x) => x.weekdag === wd && x.taak === t);
    return r.filter((x) => x.vanaf <= v).at(-1) || r[0] || null;
  };
  const rijen = [1, 2, 3, 4, 5, 6, 7].map((wd) => `<tr><td>${WEEKDAGEN[wd].slice(0, 2)}</td>${VAST.map((t) => {
    const r = geldig(wd, t);
    let inhoud = '<span aria-hidden="true">–</span>';
    if (r && t === 'eten') inhoud = esc(r.tekst || '');
    else if (r) inhoud = `${rondje(r.wie_id, 'klein')}<span>${tijd(r.tijd)}</span>`;
    if (r && r.vanaf > v) inhoud += `<span>vanaf ${esc(maandKort(r.vanaf))}</span>`;
    const label = `${TAKEN[t].naam} op ${WEEKDAGEN[wd]}: ${r ? (t === 'eten' ? r.tekst : naam(r.wie_id)) : 'niets'}`;
    return `<td><button class="cel" data-wd="${wd}" data-taak="${t}" aria-label="${esc(label)}">${inhoud}</button></td>`;
  }).join('')}</tr>`).join('');
  scherm.innerHTML = `<h1>Vaste week</h1>
    <p class="klein">Zo gaat het normaal. Tik op een vakje om het voor elke week te veranderen. Werkdagen en uitzonderingen zet je bij Dag.</p>
    <div class="kaart"><table class="vast"><thead><tr><th></th>${VAST.map((t) => `<th>${TAKEN[t].naam.replace(' school', '')}</th>`).join('')}</tr></thead><tbody>${rijen}</tbody></table></div>
    <section class="kaart vol"><h2>Vaste afspraken</h2>
      ${vaste.map((a) => `<button class="persoon" data-afspraak="${a.id}"><span class="tijdvak">${tijd(a.vertrek || a.begin_tijd)}</span><span><b>${esc(a.titel)}</b><small>${esc(herhaalTekst(a))}${a.vakantie_vrij ? ', niet in vakanties' : ''}</small></span></button>`).join('') || '<p class="klein">Nog geen vaste afspraken.</p>'}
      <button class="knop licht breed" data-nieuw="">Afspraak toevoegen</button>
    </section>
    <section class="kaart vol"><h2>Vakanties en vrije dagen</h2>
      <p class="klein">Op deze dagen is er geen brengen, halen of overblijf.</p>
      ${vrije.map((x) => `<button class="persoon" data-vrij="${x.id}"><span class="p eten" aria-hidden="true">☀</span><span><b>${esc(x.naam)}</b><small>${x.van === x.tot ? esc(dagNaam(x.van)) : `${esc(maandKort(x.van))} t/m ${esc(maandKort(x.tot))}`}</small></span></button>`).join('') || '<p class="klein">Geen vakanties gepland.</p>'}
      <button class="knop licht breed" data-vrij="">Vrije dag of vakantie toevoegen</button>
    </section>`;
  scherm.dataset.vrij = JSON.stringify(vrije);
  scherm.dataset.vaste = JSON.stringify(vaste);
  scherm.dataset.regels = JSON.stringify(VAST.flatMap((t) => [1, 2, 3, 4, 5, 6, 7].map((wd) => [wd + t, geldig(wd, t)])));
}

/* ---------- Instellingen ---------- */
async function instellingenScherm() {
  await laadPersonen().catch(() => { /* zonder verbinding: bewaarde lijst */ });
  scherm.innerHTML = `<h1 style="margin-bottom:1rem">Instellingen</h1>
    <section class="kaart vol"><h2>Personen</h2>
      ${personen.map((p) => `<button class="persoon" data-persoon="${p.id}">${rondje(p.id)}<span><b>${esc(p.naam)}</b><small>${SOORTEN[p.soort] || 'Samen brengen of halen'}${p.actief ? '' : ', verborgen'}${p.user_id ? ', heeft een account' : ''}</small></span></button>`).join('')}
      <button class="knop licht breed" data-persoon="">Persoon toevoegen</button>
    </section>
    <section class="kaart vol"><h2>Meldingen op ${breed() ? 'dit' : 'deze'} ${apparaat()}</h2><div id="meldVak"><p class="klein">Even kijken…</p></div></section>
    <section class="kaart vol"><h2>Weergave</h2><p class="klein">Automatisch volgt de instelling van je ${apparaat()}.</p>
      <div class="themakeuze" role="group" aria-label="Weergave">${[['', 'Automatisch'], ['licht', 'Licht'], ['donker', 'Donker']].map(([k, l]) => `<button type="button" data-thema="${k}" aria-pressed="${(lees('thema') || '') === k}">${l}</button>`).join('')}</div></section>
    <section class="kaart vol"><h2>Google Agenda</h2><p class="klein">Afspraken met het vinkje <b>Ook in Google Agenda</b> verschijnen in je eigen Google Agenda, alleen om te lezen. Wijzigen doe je hier.</p>
      <div id="agendaVak"><button type="button" class="knop licht" data-doe="agendalink">Koppeling maken</button></div></section>
    <section class="kaart vol"><h2>Afspraken uit Google Agenda</h2><p class="klein">De planner leest elk uur jullie Google-agenda's en zet de belangrijke afspraken klaar als voorstel: hele dagen (vrij, vakantie, logeren) en alles met <b>werk</b> in de titel. Herhalende afspraken slaat hij over. Jij kiest wat je overneemt.</p>
      <div id="bronVak"><p class="klein">Even laden…</p></div>
      <div class="knoppen"><a class="knop" href="#/google">Voorstellen bekijken</a><button type="button" class="knop licht" data-doe="bronnieuw">Agenda toevoegen</button><button type="button" class="knop licht" data-doe="nulezen">Nu lezen</button></div></section>
    <section class="kaart vol"><h2>Keukenscherm</h2><p class="klein">Groot overzicht van vandaag, morgen en de dagen erna, voor een tablet of scherm in de keuken. Werkt zichzelf bij.</p>
      <a class="knop licht breed" href="#/keuken">Keukenscherm openen</a></section>
    <section class="kaart vol"><h2>Reservekopie</h2><p class="klein">Elke nacht wordt vanzelf een kopie bewaard, 30 dagen lang. Download af en toe zelf een kopie, voor als er iets met de database gebeurt. Foto's en gekoppelde agenda-adressen zitten er niet in.</p>
      <button type="button" class="knop licht" data-doe="reservekopie">Reservekopie downloaden</button></section>
    <section class="kaart vol"><h2>Account</h2><p class="klein">${esc(api.mijnMail())}<br>Je wachtwoord wijzig je in Leeshoek: het is hetzelfde account.</p>
      <button class="knop licht" data-doe="uitloggen">Uitloggen</button></section>
    ${installeer ? '<button class="knop breed" data-doe="installeer">Zet de planner op je ' + apparaat() + '</button>' : ''}`;
  toonMeldingen().catch(() => { const v = document.getElementById('meldVak'); if (v) v.innerHTML = '<p class="klein">Kon de meldingen niet laden.</p>'; });
  toonBronnen().catch(() => { const v = document.getElementById('bronVak'); if (v) v.innerHTML = '<p class="klein">Kon de agenda\'s niet laden.</p>'; });
}

// Alles van de planner als bestand op dit apparaat.
async function downloadKopie() {
  const kopie = await api.rpc('gp_reservekopie', {});
  if (!kopie || !kopie.tabellen || !kopie.tabellen.gp_personen) throw new Error('De reservekopie is niet compleet. Probeer het opnieuw.');
  const adres = URL.createObjectURL(new Blob([JSON.stringify(kopie, null, 1)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: adres, download: `gezinsplanner-${vandaag()}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(adres), 60000);
  meld(`Kopie gemaakt met ${kopie.tabellen.gp_afspraken.length} afspraken. Bewaar hem op een plek die alleen van jullie is.`);
}

/* ---------- Zoeken in alle afspraken ---------- */
let zoekGegevens = null;
let zoekTekst = '';
// Eerstvolgende keer: uit de agenda (houdt rekening met vakanties en 'gaat niet door'), anders uitgerekend.
function volgendeKeer(a, v, keren) {
  const k = keren.get(a.id);
  if (k) return k;
  if (a.herhaling === 'geen') return plus(a.datum, (a.dagen || 1) - 1) >= v ? a.datum : null;
  if (a.datum > v) return a.datum;
  if (a.herhaling !== 'jaar') return null;
  let d = v.slice(0, 4) + a.datum.slice(4);
  if (d < v) d = (Number(v.slice(0, 4)) + 1) + a.datum.slice(4);
  return isDatum(d) && (!a.herhaal_tot || d <= a.herhaal_tot) ? d : null;
}
async function zoekScherm() {
  const nr = schermNr;
  const v = vandaag();
  scherm.innerHTML = `<h1 style="margin-bottom:1rem">Zoeken</h1>
    <div class="snel"><label class="verborgen" for="zoekVeld">Zoek in afspraken</label>
      <input id="zoekVeld" type="search" maxlength="80" value="${esc(zoekTekst)}" placeholder="Bijvoorbeeld tandarts of zwemles" autocomplete="off" enterkeyhint="search">
      ${kanDicteren ? '<button type="button" class="mic" data-dicteer="zoekVeld" aria-pressed="false" aria-label="Inspreken"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>' : ''}</div>
    <div id="zoekUit" aria-live="polite"><p class="leegte">Even laden…</p></div>`;
  document.getElementById('zoekVeld').focus();
  const [afs, komend] = await Promise.all([
    api.haal('gp_afspraken', 'select=id,titel,datum,dagen,begin_tijd,vertrek,plek,notitie,meenemen,categorie,herhaling,herhaal_tot,idee,gp_afspraak_personen(persoon_id)&soort=eq.gewoon&order=datum.desc&limit=1000'),
    api.rpc('gp_agenda', { van: v, tot: plus(v, 62) })
  ]);
  if (nr !== schermNr) return;
  const keren = new Map();
  for (const k of komend) if (!k.gaat_niet_door && !keren.has(k.afspraak_id)) keren.set(k.afspraak_id, k.datum);
  zoekGegevens = afs.map((a) => {
    const ids = a.gp_afspraak_personen.map((x) => x.persoon_id);
    return { ...a, ids, volgende: volgendeKeer(a, v, keren), hooi: platTekst([a.titel, a.plek, a.notitie, a.meenemen, CATEGORIE[a.categorie], ...ids.map(naam)].filter(Boolean).join(' ')) };
  });
  toonZoek();
}
function toonZoek() {
  const uit = document.getElementById('zoekUit');
  if (!uit || !zoekGegevens) return;
  const woorden = platTekst(zoekTekst).split(/\s+/).filter(Boolean);
  if (!woorden.length) { uit.innerHTML = '<p class="klein">Typ een woord uit de titel, plek of notitie, of een naam. Ook <b>medisch</b> of <b>spelen</b> werkt.</p>'; return; }
  const gevonden = zoekGegevens.filter((a) => woorden.every((w) => a.hooi.includes(w)));
  const jaar = vandaag().slice(0, 4);
  const metJaar = (d) => groot(dagNaam(d)) + (d.startsWith(jaar) ? '' : ' ' + d.slice(0, 4));
  const regel = (a, d) => `<a class="zoekregel" href="#/dag/${d}"><b>${a.idee ? '💡 ' : ''}${catTeken(a.categorie)}${esc(a.titel)}</b>
      <small>${esc(metJaar(d))}${a.vertrek || a.begin_tijd ? ', ' + tijd(a.begin_tijd || a.vertrek) : ''}${a.herhaling === 'geen' ? '' : ' · ' + esc(herhaalTekst(a))}</small>
      ${a.ids.length || a.plek ? `<small>${[a.ids.length ? wieGaan(a.ids) : '', a.plek ? esc(a.plek) : ''].filter(Boolean).join(' · ')}</small>` : ''}
      ${a.notitie ? `<small>${esc(a.notitie.length > 90 ? a.notitie.slice(0, 90) + '…' : a.notitie)}</small>` : ''}</a>`;
  const komt = gevonden.filter((a) => a.volgende).sort((x, y) => x.volgende.localeCompare(y.volgende));
  const was = gevonden.filter((a) => !a.volgende);
  const groep = (kop, l, dag) => (l.length ? `<h2>${kop} (${l.length})</h2><div class="kaart">${l.slice(0, 50).map((a) => regel(a, dag(a))).join('')}</div>${l.length > 50 ? '<p class="klein">Alleen de eerste 50. Typ een extra woord om te verfijnen.</p>' : ''}` : '');
  uit.innerHTML = groep('Komt nog', komt, (a) => a.volgende) + groep('Geweest', was, (a) => a.datum) || '<p class="leegte">Niets gevonden.</p>';
}
scherm.addEventListener('input', (e) => { if (e.target.id === 'zoekVeld') { zoekTekst = e.target.value; toonZoek(); } });

/* ---------- Oppasdagen: overzicht sturen en bevestigen ---------- */
const isOppas = (id) => !!pers(id) && !['ouder', 'samen'].includes(pers(id).soort);
const pastOp = (id) => vervoeg(id, 'past op');
async function oppasScherm() {
  const nr = schermNr;
  const v = vandaag();
  const tot = plus(v, 62);
  scherm.innerHTML = '<h1 style="margin-bottom:1rem">Oppasdagen</h1><p class="leegte">Even laden…</p>';
  const [{ rijen }, ok] = await Promise.all([overzicht(v, tot), api.haal('gp_oppas_ok', `select=datum,wie_id&datum=gte.${v}`)]);
  if (nr !== schermNr) return;
  const dagen = rijen.filter((r) => r.taak === 'oppas' && !r.vervalt && isOppas(r.wie_id)).map((r) => ({
    datum: r.datum, wie_id: r.wie_id,
    werkers: rijen.filter((w) => w.taak === 'werk' && w.datum === r.datum).map((w) => w.wie_id),
    ok: ok.some((x) => x.datum === r.datum && x.wie_id === r.wie_id)
  }));
  const open = dagen.filter((x) => !x.ok).length;
  const regel = (x) => `<label class="oppasdag${x.ok ? ' klaar' : ''}"><input type="checkbox" data-oppasok="${x.datum}|${x.wie_id}" ${x.ok ? 'checked' : ''}>
      <span><b>${esc(groot(dagNaam(x.datum)))}</b><small>${esc(naam(x.wie_id))}${x.werkers.length ? ' · ' + x.werkers.map((w) => esc(naam(w))).join(' en ') + ' ' + (x.werkers.length > 1 ? 'werken' : 'werkt') : ''}</small></span>
      <span class="oppasstand">${x.ok ? '✓ bevestigd' : 'nog niet'}</span></label>`;
  scherm.innerHTML = `<h1 style="margin-bottom:.4rem">Oppasdagen</h1>
    <p class="klein" style="margin-bottom:1rem">De komende twee maanden. Vink een dag aan als de oppas heeft gezegd dat het lukt.</p>
    ${dagen.length ? `<div class="kaart">${dagen.map(regel).join('')}</div>
      <label class="veld vink"><input type="checkbox" id="oppasAlles">Ook de dagen die al bevestigd zijn</label>
      <button type="button" class="knop breed" data-doe="oppasstuur">Overzicht versturen${open ? ` (${open} open)` : ''}</button>
      <p class="klein">Je kiest daarna zelf de app, bijvoorbeeld WhatsApp.</p>`
    : '<p class="leegte">Geen oppasdagen in de komende twee maanden.</p>'}`;
  scherm.dataset.oppas = JSON.stringify(dagen);
}
function oppasTekst(alles) {
  const dagen = JSON.parse(scherm.dataset.oppas || '[]').filter((x) => alles || !x.ok);
  if (!dagen.length) return '';
  const wie = [...new Set(dagen.map((x) => naam(x.wie_id)))].join(' en ');
  const werkers = [...new Set(dagen.flatMap((x) => x.werkers).map(naam))];
  const regels = dagen.map((x) => `• ${groot(dagNaam(x.datum))}${x.ok ? ' ✓ (al afgesproken)' : ''}`);
  return `Hoi ${wie}!\n\nOp deze dagen ${werkers.length ? (werkers.length > 1 ? 'werken' : 'werkt') + ' ' + werkers.join(' en ') + ' en ' : ''}zouden we heel graag oppas hebben:\n${regels.join('\n')}\n\nKunnen jullie laten weten of dat lukt? Dank jullie wel!`;
}

/* ---------- Boodschappen: de lijst zelf staat in Koopje (kp_lijst) ---------- */
const KOOPJE = 'https://danielbrandwijk.github.io/koopje/';
const platTekst = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
// 'gehakt, 1,5 dl room en ui' wordt drie boodschappen.
const splitsBoodschappen = (t) => String(t || '').replace(/(\d),(\d)/g, '$1\u0001$2').split(/\s*(?:[,;\n]|\s+en\s+|\s+plus\s+)\s*/i)
  .map((x) => x.replace(/\u0001/g, ',').trim().replace(/[.!?]+$/, '')).filter(Boolean)
  .map((x) => (x.charAt(0).toUpperCase() + x.slice(1)).slice(0, 120));
// Bekend product uit Koopje? Dan met de beste lopende aanbieding, net als in Koopje zelf.
async function koopjeGegevens() {
  const [producten, kandidaten, inst] = await Promise.all([
    api.haal('kp_producten', 'select=id,naam,variant,categorie,normale_prijs,hoeveelheid&actief=is.true'),
    api.rpc('kp_kandidaten', { alleen_goed: true }).catch(() => []),
    api.haal('kp_instellingen', 'select=sleutel,waarde').catch(() => [])
  ]);
  const k = inst.find((r) => r.sleutel === 'kaarten');
  return { producten, kandidaten, kaarten: k && Array.isArray(k.waarde) ? k.waarde : [] };
}
function koopjeRij(tekst, g) {
  const t = platTekst(tekst);
  const p = g.producten.find((x) => platTekst(x.naam + (x.variant ? ' ' + x.variant : '')) === t) || g.producten.find((x) => platTekst(x.naam) === t);
  // Alle rijen dezelfde velden: anders weigert de database een mengsel van bekende en onbekende producten.
  if (!p) return { product_id: null, tekst, categorie: 'overig', winkel: 'albert_heijn', aantal: 1, aanbieding: null, actie_tekst: null, prijs: null, normaal_prijs: null };
  const v = vandaag();
  const kaartOk = (a) => !a.kaart || g.kaarten.some((k) => a.kaart.toLowerCase().includes(String(k).toLowerCase()));
  const a = g.kandidaten
    .filter((x) => x.product_id === p.id && x.keuze === 'goed' && x.status === 'active' && (!x.geldig_van || x.geldig_van <= v) && kaartOk(x))
    .sort((x, y) => (x.per_eenheid ?? 1e9) - (y.per_eenheid ?? 1e9))[0];
  const goed = a && (a.korting_pct === null || a.korting_pct > 0) ? a : null;
  const normaal = goed && goed.vergelijk === 'eenheid' && goed.normaal !== null && goed.hoeveelheid ? Math.round(Number(goed.normaal) * Number(goed.hoeveelheid) * 100) / 100 : p.normale_prijs;
  return {
    product_id: p.id, tekst: (p.naam + (p.variant ? ' ' + p.variant : '')).slice(0, 120), categorie: p.categorie,
    winkel: goed ? goed.winkel : 'albert_heijn', aantal: goed ? Math.max(1, Math.min(99, goed.aantal_nodig || 1)) : 1,
    aanbieding: goed ? goed.aanbieding : null, actie_tekst: goed && goed.actie_tekst ? goed.actie_tekst.slice(0, 100) : null,
    prijs: goed ? Math.round(Number(goed.per_stuk) * 100) / 100 : p.normale_prijs, normaal_prijs: normaal ?? null
  };
}
// Zet teksten op de lijst; wat er al open op staat niet dubbel. Geeft terug hoeveel er bij kwamen.
async function zetOpLijst(teksten) {
  const open = await api.haal('kp_lijst', 'select=tekst,product_id&klaar=eq.false&afgevinkt=eq.false&limit=300');
  const nieuw = [...new Map(teksten.map((t) => [platTekst(t), t])).values()].filter((t) => !open.some((x) => platTekst(x.tekst) === platTekst(t)));
  if (!nieuw.length) return 0;
  const g = await koopjeGegevens().catch(() => ({ producten: [], kandidaten: [], kaarten: [] }));
  const rijen = nieuw.map((t) => koopjeRij(t, g)).filter((r) => !open.some((x) => r.product_id && x.product_id === r.product_id));
  if (rijen.length) await api.voegToe('kp_lijst', rijen);
  return rijen.length;
}

/* ---------- Ideeën: afspraken die nog niet vaststaan ---------- */
const haalIdeeen = (van, tot) => api.haal('gp_afspraken', `select=id,titel,datum,begin_tijd,eind_tijd,plek,notitie,gp_afspraak_personen(persoon_id)&soort=eq.gewoon&idee=is.true&datum=gte.${van}&datum=lte.${tot}&order=datum.asc,begin_tijd.asc.nullsfirst`).catch(() => []);
const ideeRegel = (x) => `<div class="idee">
      <button type="button" class="ideetekst" data-afspraak="${x.id}">${stipjes(x.gp_afspraak_personen.map((p) => p.persoon_id))}<span><b>💡 ${esc(x.titel)}</b>${x.begin_tijd || x.plek ? `<small>${esc([tijdvak(x), x.plek].filter(Boolean).join(' · '))}</small>` : ''}${x.notitie ? `<small>${esc(x.notitie.slice(0, 120))}</small>` : ''}</span></button>
      <span class="ideeknoppen"><button type="button" class="knop" data-doe="ideedoen" data-id="${x.id}">Gaat door</button><button type="button" class="knop licht" data-doe="ideeweg" data-id="${x.id}" aria-label="Idee weghalen">✕</button></span></div>`;
const ideeenBlok = (ideeen) => (ideeen.length ? `<h2 class="sec">Ideeën</h2><div class="kaart ideeen">${ideeen.map(ideeRegel).join('')}</div>` : '');
function ideeVel(d) {
  openVel(`<form data-form="idee" data-datum="${d}">
      <h2 id="velKop">💡 Idee voor ${esc(dagNaam(d))}</h2>
      <p class="klein">Iets wat jullie misschien gaan doen. Het telt nog niet mee in de planning; met <b>Gaat door</b> wordt het een gewone afspraak.</p>
      <label class="veld">Wat?<input name="titel" required maxlength="80" placeholder="Bijvoorbeeld naar het bos" autocomplete="off"></label>
      <label class="veld">Datum<input name="datum" type="date" required value="${d}"></label>
      <div class="naast"><div class="veld"><span class="vlabel">Hoe laat? <small>(mag leeg)</small></span>${tijdKiezer('begin_tijd', '')}</div></div>
      <fieldset><legend>Wie?</legend><div class="keuzes">${gezinsleden().map((p) => `<label><input type="checkbox" name="personen" value="${p.id}"><span>${rondje(p.id, 'klein')}${esc(p.naam)}</span></label>`).join('')}</div></fieldset>
      ${notitieVeld('ideeNotitie', '', 4000, 'Bijvoorbeeld: als het mooi weer is.')}
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Bewaren</button><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </form>`);
}
async function bewaarIdee(f) {
  const fd = new FormData(f);
  const titel = String(fd.get('titel') || '').trim();
  if (!titel) throw new Error('Vul in wat het idee is.');
  if (!isDatum(fd.get('datum'))) throw new Error('Vul een datum in.');
  const r = await api.voegToe('gp_afspraken', { titel: titel.slice(0, 80), datum: fd.get('datum'), begin_tijd: String(fd.get('begin_tijd') || '') || null, notitie: String(fd.get('notitie') || '').trim() || null, soort: 'gewoon', categorie: 'gewoon', herhaling: 'geen', idee: true });
  const wie = fd.getAll('personen').map((persoon_id) => ({ afspraak_id: r.id, persoon_id }));
  if (wie.length) await api.voegToe('gp_afspraak_personen', wie);
}

/* ---------- Google Agenda lezen ---------- */
const isWerkTitel = (t) => /\b(thuis)?werk(en|t|dag)?\b/i.test(t || '');
const klokVan = (iso) => new Date(iso).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/* ---------- Meldingen via de browser (Web Push) ---------- */
const kanMelden = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const MELDSOORTEN = [['avond', 'Elke avond om half acht: wat er morgen is'], ['nieuws', 'Als de ander iets verandert'], ['week', 'Zondagavond om zeven uur: de komende week']];
const sleutelBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
async function mijnAbonnement() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}
async function bewaarAbonnement(sub) {
  const j = sub.toJSON();
  return api.bewaarRij('gp_webpush', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, 'endpoint');
}
async function toonMeldingen() {
  const vak = document.getElementById('meldVak');
  if (!vak) return;
  // Zonder Chrome-meldingen kan de app Planner widget ze nog wel tonen, dus eerst kijken en dan pas zeggen dat het niet kan.
  const kanNiet = !kanMelden ? 'Deze browser kan geen meldingen tonen. Open de planner in Chrome.'
    : Notification.permission === 'denied' ? 'Meldingen zijn geblokkeerd voor de planner. Zet ze aan via het slotje naast het adres in Chrome (of lang drukken op het app-icoon, App-info, Meldingen) en ververs daarna deze pagina.' : '';
  const sub = kanNiet ? null : await mijnAbonnement();
  let rij = null;
  if (sub) {
    rij = (await api.haal('gp_webpush', 'select=id,avond,nieuws,week,vertrek_min&endpoint=eq.' + encodeURIComponent(sub.endpoint)))[0];
    if (!rij) rij = await bewaarAbonnement(sub); // bijvoorbeeld na opnieuw inloggen
  }
  if (!document.getElementById('meldVak')) return;
  // Staan Chrome-meldingen ergens aan (bijvoorbeeld op de laptop), dan stuurt de server ze niet meer naar de widget-app.
  const [chrome, app] = rij ? [[], []] : await Promise.all([
    api.haal('gp_webpush', 'select=id&limit=1').catch(() => []),
    api.haal('gp_apparaten', 'select=id,vertrek_min&order=laatst_gezien.desc&limit=1').catch(() => []),
  ]);
  const viaApp = chrome.length ? null : app[0];
  if (!document.getElementById('meldVak')) return;
  const minuten = (nu) => [['', 'Uit'], ...[10, 15, 20, 30, 45, 60].map((m) => [m, m + ' minuten van tevoren'])].map(([m, l]) => `<option value="${m}" ${String(nu ?? '') === String(m) ? 'selected' : ''}>${l}</option>`).join('');
  const vertrekUitleg = "Bij je eigen afspraken en als jij brengt of haalt. Bij 'Weg om' telt die tijd, anders de begintijd. School alleen als het anders gaat dan normaal.";
  vak.innerHTML = rij
    ? `<p class="klein">Meldingen staan aan op ${breed() ? 'dit' : 'deze'} ${apparaat()}. Kies welke je wilt krijgen:</p>
      ${MELDSOORTEN.map(([k, l]) => `<label class="veld vink"><input type="checkbox" data-webpref="${k}" ${rij[k] ? 'checked' : ''}>${l}</label>`).join('')}
      <label class="veld">Vlak voordat jij weg moet<select data-webpref="vertrek_min">${minuten(rij.vertrek_min)}</select><small>${vertrekUitleg}</small></label>
      <div class="knoppen"><button type="button" class="knop licht" data-doe="meldtest">Testmelding sturen</button><button type="button" class="knop licht" data-doe="melduit">Meldingen uitzetten</button></div>
      <p class="klein">Heb je de app <b>Planner widget</b> nog? Die stuurt je nu geen meldingen meer, dus je kunt hem verwijderen als je de widget op je beginscherm niet gebruikt.</p>`
    : viaApp ? `<p class="klein">Je krijgt meldingen via de app <b>Planner widget</b>. In die app zet je de andere meldingen aan of uit.</p>
      <label class="veld">Vlak voordat jij weg moet<select data-apppref="vertrek_min">${minuten(viaApp.vertrek_min)}</select><small>${vertrekUitleg} Werkt als in de app Planner widget 'Melding als de ander iets toevoegt of verandert' aan staat.</small></label>
      ${kanNiet ? '' : '<button type="button" class="knop licht" data-doe="meldaan">Liever meldingen via Chrome</button>'}`
    : kanNiet ? `<p class="klein">${kanNiet}</p>`
    : `<p class="klein">Krijg een melding vlak voordat je weg moet, als de ander iets verandert, elke avond wat er morgen is en op zondag de komende week. Hiervoor heb je geen aparte app nodig.</p>
      <button type="button" class="knop breed" data-doe="meldaan">Meldingen aanzetten</button>`;
  vak.dataset.endpoint = sub ? sub.endpoint : '';
}
async function meldingenAan() {
  const toestemming = await Notification.requestPermission();
  if (toestemming !== 'granted') { meld('Zonder toestemming kan de planner geen meldingen sturen', true); return toonMeldingen(); }
  const { publiek } = await api.functie('gezin-web', { vraag: 'sleutel' });
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: sleutelBytes(publiek) });
  await bewaarAbonnement(sub);
  await api.functie('gezin-web', { vraag: 'test', endpoint: sub.endpoint });
  meld('Meldingen staan aan');
  return toonMeldingen();
}
async function meldingenUit() {
  const sub = await mijnAbonnement();
  if (sub) {
    await api.verwijderStil('gp_webpush', 'endpoint=eq.' + encodeURIComponent(sub.endpoint));
    await sub.unsubscribe();
  }
  meld('Meldingen staan uit');
  return toonMeldingen();
}
document.addEventListener('change', async (e) => {
  if (e.target.dataset && e.target.dataset.apppref) {
    // Op alle telefoons van jezelf: de database laat alleen je eigen telefoons toe.
    try { await api.wijzig('gp_apparaten', 'user_id=eq.' + api.mijnId(), { vertrek_min: Number(e.target.value) || null }); meld('Opgeslagen'); }
    catch (fout) { toonMeldingen().catch(() => {}); meld('Opslaan lukte niet', true); }
    return;
  }
  const k = e.target.dataset && e.target.dataset.webpref;
  if (!k) return;
  const endpoint = document.getElementById('meldVak')?.dataset.endpoint;
  if (!endpoint) return;
  const lijst = e.target.matches('select');
  try {
    await api.wijzig('gp_webpush', 'endpoint=eq.' + encodeURIComponent(endpoint), { [k]: lijst ? Number(e.target.value) || null : e.target.checked });
    if (lijst) meld('Opgeslagen');
  } catch (fout) {
    if (lijst) toonMeldingen().catch(() => {}); else e.target.checked = !e.target.checked;
    meld('Opslaan lukte niet', true);
  }
});

async function toonBronnen() {
  const [bronnen, negeer] = await Promise.all([
    api.haal('gp_agendabronnen', 'select=id,naam,wie_id,met_tijden,laatst_gelezen,fout,aantal&order=gemaakt_op.asc'),
    api.haal('gp_gnegeren', 'select=id').catch(() => [])
  ]);
  const vak = document.getElementById('bronVak');
  if (!vak) return;
  vak.innerHTML = (bronnen.length ? bronnen.map((b) => `<div class="bronregel"><span><b>${esc(b.naam)}</b>
      <small>${b.wie_id ? 'Voor ' + esc(naam(b.wie_id)) : 'Hele gezin'}${b.met_tijden ? ', ook afspraken met een tijd' : ''}</small>
      <small${b.fout ? ' class="fouttekst"' : ''}>${b.fout ? 'Lezen mislukt: ' + esc(b.fout) : b.laatst_gelezen ? `Gelezen ${esc(klokVan(b.laatst_gelezen))}, ${b.aantal} gevonden` : 'Nog niet gelezen'}</small></span>
      <button type="button" class="knop licht" data-doe="bronweg" data-id="${b.id}">Verwijderen</button></div>`).join('')
    : '<p class="klein">Nog geen agenda gekoppeld.</p>')
    + (negeer.length ? `<p class="klein">${negeer.length} titel${negeer.length === 1 ? '' : 's'} op de lijst 'Nooit meer'. <button type="button" class="linkknop" data-doe="negeerleeg">Lijst leegmaken</button></p>` : '');
}

function bronVel() {
  const ouders = personen.filter((p) => p.actief && p.soort === 'ouder');
  const ik = (personen.find((p) => p.user_id === api.mijnId()) || {}).id;
  openVel(`<form data-form="bron">
      <h2 id="velKop">Google-agenda koppelen</h2>
      <ol class="klein uitleg"><li>Open <b>calendar.google.com</b> op een computer.</li>
        <li>Klik op het tandwiel ⚙ en dan <b>Instellingen</b>.</li>
        <li>Kies links onder <b>Instellingen voor mijn agenda's</b> de agenda.</li>
        <li>Scroll naar <b>Agenda integreren</b> en kopieer het <b>Geheime adres in iCal-indeling</b>.</li>
        <li>Plak het hieronder. Stuur het naar je telefoon via een mail aan jezelf, of doe dit in de planner op de computer.</li></ol>
      <label class="veld">Naam<input name="naam" required maxlength="40" placeholder="Bijvoorbeeld mijn agenda" autocomplete="off"></label>
      <label class="veld">Geheim adres in iCal-indeling<input name="adres" required inputmode="url" autocomplete="off" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"><small>Dit adres is geheim: wie het heeft, kan je agenda lezen. Het wordt alleen op de server bewaard.</small></label>
      <fieldset><legend>Van wie is deze agenda?</legend><div class="keuzes">${ouders.map((p) => radio('wie', p.id, p.id === ik, rondje(p.id, 'klein') + esc(p.naam))).join('')}${radio('wie', '', !ik, 'Hele gezin')}</div></fieldset>
      <label class="veld vink"><input type="checkbox" name="met_tijden">Ook losse afspraken met een tijd voorstellen, zoals de tandarts</label>
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Koppelen</button><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </form>`);
}
async function bewaarBron(f) {
  const fd = new FormData(f);
  await api.rpc('gp_bron_toevoegen', { p_naam: String(fd.get('naam') || '').trim(), p_adres: String(fd.get('adres') || '').trim(), p_wie: fd.get('wie') || null, p_met_tijden: fd.get('met_tijden') === 'on' });
  f.querySelector('button:not([type="button"])').textContent = 'Agenda lezen…';
  await api.functie('gezin-lees').catch(() => null);
}
async function leesNu() {
  meld('Agenda\'s lezen…');
  const r = await api.functie('gezin-lees');
  const fouten = Object.values((r && r.uitslag) || {}).filter((x) => typeof x === 'string');
  meld(fouten.length ? 'Niet elke agenda lukte. Kijk bij Instellingen.' : 'Klaar', !!fouten.length);
  route();
}

async function googleScherm() {
  const nr = schermNr;
  scherm.innerHTML = '<h1 style="margin-bottom:1rem">Uit Google Agenda</h1><p class="leegte">Even laden…</p>';
  const [rijen, bronnen] = await Promise.all([
    api.haal('gp_gvoorstellen', 'select=*&status=in.(nieuw,gewijzigd)&order=datum.asc,begin_tijd.asc.nullsfirst&limit=200'),
    api.haal('gp_agendabronnen', 'select=id,naam')
  ]);
  if (nr !== schermNr) return;
  const bron = Object.fromEntries(bronnen.map((b) => [b.id, b.naam]));
  const kaart = (g) => {
    const werk = g.soort === 'werk';
    const werkWie = !werk && isWerkTitel(g.titel);
    const wanneer = g.begin_tijd ? tijd(g.begin_tijd) + (g.eind_tijd ? '–' + tijd(g.eind_tijd) : '') : g.dagen > 1 ? `${g.dagen} dagen, t/m ${kortNaam(plus(g.datum, g.dagen - 1))}` : 'Hele dag';
    const bij = [bron[g.bron_id], !werk && g.wie_id ? naam(g.wie_id) : '', werk ? g.titel : ''].filter(Boolean).map(esc).join(' · ');
    return `<div class="kaart gv" style="--k:${kleurVan(g.wie_id)}">
      <b>${werk ? `${esc(naam(g.wie_id))} werkt (${(DAGDEEL[g.dagdeel] || 'hele dag').toLowerCase()})` : esc(g.titel)}</b>
      ${werkWie ? '<small>Werkdag? Bij Overnemen kies je wie er werkt.</small>' : ''}
      <small>${esc(groot(dagNaam(g.datum)))} · ${esc(wanneer)}${g.plek ? ' · ' + esc(g.plek) : ''}</small>
      ${bij ? `<small>${bij}</small>` : ''}
      ${g.status === 'gewijzigd' ? '<span class="let">Gewijzigd in Google Agenda</span>' : ''}
      <div class="knoppen">${g.status === 'gewijzigd'
        ? `<button type="button" class="knop" data-doe="gvbijwerken" data-id="${g.id}">Bijwerken</button><button type="button" class="knop licht" data-doe="gvlaten" data-id="${g.id}">Laten zo</button>`
        : `<button type="button" class="knop" data-doe="gvover" data-id="${g.id}">Overnemen</button><button type="button" class="knop licht" data-doe="gvslaover" data-id="${g.id}">Overslaan</button><button type="button" class="knop licht" data-doe="gvnooit" data-id="${g.id}" title="Deze titel voortaan altijd overslaan">Nooit meer</button>`}</div></div>`;
  };
  scherm.innerHTML = `<h1 style="margin-bottom:.4rem">Uit Google Agenda</h1>
    <p class="klein" style="margin-bottom:1rem">Belangrijke afspraken uit jullie Google-agenda's. <b>Nooit meer</b> slaat afspraken met dezelfde titel voortaan over.</p>`
    + (rijen.length ? rijen.map(kaart).join('') + (rijen.length > 1 ? '<button type="button" class="knop licht breed" data-doe="gvalles">Alles overslaan</button>' : '')
      : `<p class="leegte">${bronnen.length ? 'Geen nieuwe voorstellen.' : 'Nog geen agenda gekoppeld.'}</p>`)
    + `<div class="knoppen"><button type="button" class="knop licht" data-doe="nulezen">Nu opnieuw lezen</button><a class="knop licht" href="#/instellingen">Agenda's beheren</a></div>`;
  scherm.dataset.gv = JSON.stringify(rijen);
}

async function gvActie(doe, id) {
  const rijen = JSON.parse(scherm.dataset.gv || '[]');
  const g = rijen.find((x) => x.id === id);
  const zet = (ids, status) => (ids.length ? api.wijzig('gp_gvoorstellen', `id=in.(${ids.join(',')})`, { status }) : null);
  if (doe === 'gvalles') {
    if (!confirm('Alle voorstellen overslaan?')) return;
    await zet(rijen.filter((x) => x.status === 'nieuw').map((x) => x.id), 'overgeslagen');
    await zet(rijen.filter((x) => x.status === 'gewijzigd').map((x) => x.id), 'overgenomen');
    return route();
  }
  if (!g) return;
  if (doe === 'gvslaover') { await zet([g.id], 'overgeslagen'); return route(); }
  if (doe === 'gvlaten') { await zet([g.id], 'overgenomen'); return route(); }
  if (doe === 'gvnooit') {
    await api.voegToe('gp_gnegeren', { titel: g.titel }).catch(() => null);
    const t = g.titel.toLowerCase();
    await zet(rijen.filter((x) => x.status === 'nieuw' && x.titel.toLowerCase() === t).map((x) => x.id), 'overgeslagen');
    meld(`'${g.titel}' wordt voortaan overgeslagen`);
    return route();
  }
  if (doe === 'gvbijwerken' && g.afspraak_id) {
    const velden = g.soort === 'werk' ? { datum: g.datum, dagdeel: g.dagdeel || 'hele' } : { datum: g.datum, dagen: g.dagen, begin_tijd: g.begin_tijd, eind_tijd: g.eind_tijd };
    const ok = await api.wijzig('gp_afspraken', 'id=eq.' + g.afspraak_id, velden).catch(() => null);
    if (ok) { await zet([g.id], 'overgenomen'); meld('Bijgewerkt'); return route(); }
  }
  // Overnemen (of bijwerken van een afspraak die er niet meer is): eerst nakijken in het gewone venster.
  if (g.soort === 'werk' || isWerkTitel(g.titel)) {
    const ouder = (pers(g.wie_id) || {}).soort === 'ouder' ? g.wie_id : '';
    return werkVel(g.datum, ouder, { dagdeel: g.dagdeel || 'hele', gv: g.id });
  }
  return afspraakVel(null, g.datum, { titel: g.titel, datum: g.datum, dagen: g.dagen, begin_tijd: g.begin_tijd ? tijd(g.begin_tijd) : '', eind_tijd: g.eind_tijd ? tijd(g.eind_tijd) : '', plek: g.plek || '', personen: g.wie_id ? [g.wie_id] : [], gv: g.id });
}

/* ---------- Onderblad ---------- */
const radio = (naamVeld, waarde, aan, inhoud) => `<label><input type="radio" name="${naamVeld}" value="${esc(waarde)}" ${aan ? 'checked' : ''}><span>${inhoud}</span></label>`;
function openVel(html) {
  vel.innerHTML = html;
  // Een ingesproken of geplakt voorstel is ook werk dat je kwijt kunt raken. Een voorstel uit Google Agenda blijft bewaard in de lijst.
  velGewijzigd = !!vel.querySelector('.voorstel') && !vel.querySelector('form[data-gv]:not([data-gv=""])');
  vel.showModal();
}
let velGewijzigd = false;
const magVelDicht = () => !velGewijzigd || confirm('Je hebt dit nog niet opgeslagen. Toch sluiten?');

// modus 'dag': één datum, met keuze alleen deze dag of elke week. modus 'vast': elke week vanaf datum d.
function taakVel(d, t, r, modus = 'dag') {
  const T = TAKEN[t];
  let velden;
  if (t === 'eten') {
    velden = `<label class="veld">${T.vraag}<input name="tekst" maxlength="80" value="${esc(r && !r.vervalt ? r.tekst || '' : '')}" placeholder="Bijvoorbeeld soep" autocomplete="off"><small>Leeg laten mag.</small></label>`;
  } else {
    const huidig = r ? (r.vervalt ? 'niemand' : r.wie_id) : '';
    velden = `<fieldset><legend>${T.vraag}</legend><div class="keuzes">
        ${kiesbaar(t === 'oppas').map((p) => radio('wie', p.id, huidig === p.id, rondje(p.id, 'klein') + esc(p.naam))).join('')}
        ${radio('wie', 'niemand', huidig === 'niemand', T.niemand)}
      </div></fieldset>`
      + (T.tijd ? `<div class="veld"><span class="vlabel">Hoe laat?</span>${tijdKiezer('tijd', tijd(r && r.tijd))}</div>` : '');
  }
  const kop = modus === 'vast' ? `${T.naam}, elke ${WEEKDAGEN[weekdag(d)]}` : `${T.naam}, ${dagNaam(d)}`;
  const scope = modus === 'vast' || t === 'oppas' ? `<input type="hidden" name="scope" value="${modus}">`
    : `<fieldset><legend>Voor wanneer?</legend><div class="keuzes twee">${radio('scope', 'dag', true, 'Alleen deze dag')}${radio('scope', 'vast', false, 'Elke ' + WEEKDAGEN[weekdag(d)])}</div></fieldset>`;
  const terug = modus === 'dag' && r && r.bron === 'uitzondering' ? '<button type="button" class="knop licht" data-doe="normaal">Terug naar normaal</button>' : '';
  const uitleg = modus === 'vast' ? `<p class="klein">Geldt vanaf ${esc(dagNaam(d))}. Eerdere weken blijven zoals ze waren.</p>` : '';
  openVel(`<form data-form="taak" data-datum="${d}" data-taak="${t}">
      <h2 id="velKop">${esc(groot(kop))}</h2>${velden}${scope}${uitleg}
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Opslaan</button>${terug}<button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </form>`);
}

async function werkVel(d, wieId, start = {}) {
  const bestaand = await api.haal('gp_afspraken', `select=id,wie_id,dagdeel&soort=eq.werk&datum=eq.${d}`);
  const w = bestaand.find((x) => x.wie_id === wieId) || null;
  const ouders = personen.filter((p) => p.actief && p.soort === 'ouder');
  const kies = w ? w.wie_id : (wieId || lees('werker', ouders[0] && ouders[0].id));
  openVel(`<form data-form="werk" data-datum="${d}" data-id="${w ? w.id : ''}" data-gv="${start.gv || ''}">
      <h2 id="velKop">Werkdag, ${esc(dagNaam(d))}</h2>
      ${start.gv ? `<p class="voorstel">Uit Google Agenda.${w ? ' Deze werkdag staat er al; opslaan werkt hem bij.' : ''}</p>` : ''}
      <fieldset><legend>Wie werkt?</legend><div class="keuzes twee">${ouders.map((p) => radio('wie', p.id, kies === p.id, rondje(p.id, 'klein') + esc(p.naam))).join('')}</div></fieldset>
      <fieldset><legend>Hoe lang?</legend><div class="keuzes drie">${Object.entries(DAGDEEL).map(([k, l]) => radio('dagdeel', k, (start.dagdeel || (w ? w.dagdeel : 'hele')) === k, l)).join('')}</div></fieldset>
      <p class="klein">De overblijf vervalt dan vanzelf. Bij een hele dag passen opa en oma op en brengen en halen zij. Bij een halve dag zie je een waarschuwing als er iets botst.</p>
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Opslaan</button>${w ? '<button type="button" class="knop gevaar" data-doe="werkweg">Verwijderen</button>' : ''}<button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </form>`);
}

function herhaalTekst(a) {
  const wd = WEEKDAGEN[weekdag(a.datum)];
  const t = { geen: dagNaam(a.datum), week: 'elke ' + wd, '2weken': 'om de week op ' + wd, maand: 'elke maand op de ' + Number(a.datum.slice(8)) + 'e', jaar: 'elk jaar op ' + maandKort(a.datum) }[a.herhaling];
  return groot(t) + (a.herhaal_tot ? ', tot en met ' + maandKort(a.herhaal_tot) : '');
}

// Eén keer van een afspraak: brengen, halen en plek alleen voor die datum.
async function keerVel(d, a) {
  const [basis] = await api.haal('gp_afspraken', 'select=*&id=eq.' + a.afspraak_id);
  if (!basis) throw new Error('Deze afspraak bestaat niet meer.');
  const keuze = (veld, huidig) => `<div class="keuzes">${kiesbaar().map((p) => radio(veld, p.id, huidig === p.id, rondje(p.id, 'klein') + esc(p.naam))).join('')}${radio(veld, 'niemand', !huidig, 'Niemand')}</div>`;
  const anders = a.brengt_anders || a.haalt_anders || a.plek_anders || a.gaat_niet_door || !!a.keuze;
  const keuzeVeld = a.keuzes && a.keuzes.length ? `<fieldset><legend>Wat wordt het?</legend><div class="keuzes">${[...a.keuzes, ''].map((k) => radio('keuze', k, (a.keuze || '') === k, k ? esc(k) : 'Niet')).join('')}</div></fieldset>` : '';
  openVel(`<form data-form="keer" data-datum="${d}" data-id="${a.afspraak_id}" data-basis="${esc(JSON.stringify({ b: basis.brengt_id, h: basis.haalt_id }))}">
      <h2 id="velKop">${esc(a.titel)}, ${esc(dagNaam(d))}</h2>
      ${details({ ...a, notitie: basis.notitie, link: basis.link })}
      <p class="klein">Wat je hier kiest, geldt alleen voor deze keer.</p>
      <fieldset><legend>Wie brengt?</legend>${keuze('brengt', a.brengt_id)}</fieldset>
      <fieldset><legend>Wie haalt?</legend>${keuze('haalt', a.haalt_id)}</fieldset>
      ${keuzeVeld}
      <label class="veld">Plek deze keer<input name="plek" maxlength="120" value="${esc(a.plek_anders ? a.plek : '')}" placeholder="${esc(basis.plek_wisselt ? 'Waar is het deze keer?' : basis.plek || 'Zelfde als altijd')}" autocomplete="off"></label>
      <label class="veld vink"><input type="checkbox" name="nietdoor" ${a.gaat_niet_door ? 'checked' : ''}>Gaat deze keer niet door</label>
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Opslaan</button>${anders ? '<button type="button" class="knop licht" data-doe="keernormaal">Terug naar normaal</button>' : ''}</div>
      <div class="knoppen"><button type="button" class="knop licht" data-afspraak="${a.afspraak_id}" data-datum="${d}">Hele afspraak wijzigen</button><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </form>`);
  if (a.bijlagen) toonBijlagen(a.afspraak_id, false);
}

// De afspraak zelf: nieuw of wijzigen. d = de dag waarvandaan je kwam (voor 'stoppen vanaf').
// Tijd kiezen per kwartier: uur en minuten als twee keuzelijstjes, waarde in een verborgen veld.
function tijdKiezer(naam, waarde = '') {
  const [u, m] = waarde ? waarde.split(':') : ['', ''];
  const uren = [...new Set([...Array(18)].map((_, i) => String(i + 6).padStart(2, '0')).concat(u ? [u] : []))].sort();
  const minuten = [...new Set(['00', '15', '30', '45'].concat(m ? [m] : []))].sort();
  return `<span class="tijdkies"><select data-tk="u" aria-label="Uur"><option value="">--</option>${uren.map((x) => `<option ${x === u ? 'selected' : ''}>${x}</option>`).join('')}</select><b aria-hidden="true">:</b>`
    + `<select data-tk="m" aria-label="Minuten">${minuten.map((x) => `<option ${x === (m || '00') ? 'selected' : ''}>${x}</option>`).join('')}</select>`
    + `<input type="hidden" name="${naam}" value="${esc(waarde)}"></span>`;
}

async function afspraakVel(id, d, start = {}) {
  let a = { titel: '', categorie: 'gewoon', datum: d || vandaag(), begin_tijd: '', eind_tijd: '', vertrek: '', plek: '', plek_wisselt: false, herhaling: 'geen', herhaal_tot: '', brengt_id: null, haalt_id: null, vakantie_vrij: false, notitie: '', link: '', personen: [] };
  if (!id) {
    a = { ...a, ...Object.fromEntries(Object.entries(start).filter(([, v]) => v !== null && v !== undefined)) };
    if (a.categorie === 'spelen' && !a.brengt_id) a.brengt_id = await haaltUitSchool(a.datum);
    // Spelen is meestal van half vier tot vijf.
    if (a.categorie === 'spelen' && !start.voorstel && !a.begin_tijd && !a.eind_tijd) { a.begin_tijd = '15:30'; a.eind_tijd = '17:00'; }
  }
  if (id) {
    const [r] = await api.haal('gp_afspraken', 'select=*,gp_afspraak_personen(persoon_id)&id=eq.' + id);
    if (!r) throw new Error('Deze afspraak bestaat niet meer.');
    a = { ...r, personen: r.gp_afspraak_personen.map((x) => x.persoon_id) };
  }
  const opties = (huidig) => `<option value="">Niemand</option>${kiesbaar().map((p) => `<option value="${p.id}" ${huidig === p.id ? 'selected' : ''}>${esc(p.naam)}</option>`).join('')}`;
  const kan = id && a.herhaling !== 'geen' && d && d > a.datum;
  // Nieuw spelen of visite: de titel maken we zelf uit 'met wie' en de richting.
  const sv = !id && !start.voorstel && !start.gv && (a.categorie === 'spelen' || a.categorie === 'visite') ? a.categorie : '';
  const spelers = sv === 'spelen' ? a.personen.map(pers).filter((p) => p && p.soort === 'kind') : [];
  const kind = spelers.length ? { naam: metEn(spelers.map((p) => p.naam)), meer: spelers.length > 1 } : null;
  const heleDag = id ? !a.begin_tijd && !a.eind_tijd && !a.vertrek : ((a.categorie === 'belangrijk' || start.gv) && !a.begin_tijd);
  const meerOpen = !!(a.notitie || a.link || (a.keuzes && a.keuzes.length) || (start.voorstel && !start.dictaat));
  const wieGaanBlok = `<fieldset><legend>Wie gaan er?</legend><div class="keuzes">${personen.filter((p) => p.actief).map((p) => `<label><input type="checkbox" name="personen" value="${p.id}" ${a.personen.includes(p.id) ? 'checked' : ''}><span>${rondje(p.id, 'klein')}${esc(p.naam)}</span></label>`).join('')}</div></fieldset>`;
  const kopTekst = id ? 'Afspraak wijzigen' : `${SOORTTEKEN[a.categorie] || ''} ${CATEGORIE[a.categorie] || 'Afspraak'}${a.personen.length === 1 ? ': ' + esc(naam(a.personen[0])) : heleGezin(a.personen) ? ': hele gezin' : a.personen.length > 1 ? ': ' + esc(metEn(a.personen.map(naam))) : ''}`;
  const vrienden = sv ? await api.haal('gp_vrienden', 'select=naam,plek&order=gebruikt_op.desc&limit=80').catch(() => []) : [];
  vel.dataset.vrienden = JSON.stringify(vrienden);
  const svBlok = sv ? `<fieldset><legend>${sv === 'spelen' ? 'Waar spelen?' : 'Wie gaat waarheen?'}</legend><div class="keuzes">
        ${radio('richting', 'gaat', true, sv === 'spelen' ? `${esc(kind ? kind.naam : 'Kind')} ${kind && kind.meer ? 'gaan' : 'gaat'} ergens spelen` : 'Wij gaan op visite')}
        ${radio('richting', 'komt', false, sv === 'spelen' ? `Er komt iemand bij ons spelen` : 'Er komt iemand bij ons')}</div></fieldset>
      <label class="veld">${sv === 'spelen' ? 'Met wie?' : 'Wie?'}<input name="bijwie" maxlength="60" autocomplete="off" list="vriendenlijst" placeholder="${sv === 'spelen' ? 'Naam van het vriendje' : 'Bijvoorbeeld opa en oma'}"></label>
      <datalist id="vriendenlijst">${vrienden.map((v) => `<option value="${esc(v.naam)}"></option>`).join('')}</datalist>
      ${sv === 'spelen' ? `<label class="veld alleen-gaat">Adres of plek<input name="plek" maxlength="120" autocomplete="off" placeholder="Wordt onthouden voor de volgende keer"></label>` : ''}` : '';
  openVel(`<form data-form="afspraak" data-id="${id || ''}" data-gv="${start.gv || ''}" data-sv="${sv}" data-kind="${kind ? esc(kind.naam) : ''}">
      <h2 id="velKop">${kopTekst}</h2>
      ${start.dictaat ? `<div class="voorstel"><p>Je zei: “${esc(start.dictaat)}”</p>${start.mist.length ? `<p><b>Niet gehoord: ${esc(metEn(start.mist))}.</b> Vul dat hieronder zelf in.</p>` : '<p>Kijk het even na en tik op Opslaan.</p>'}
        <button type="button" class="knop licht" data-doe="dictaatweer" data-zin="${esc(start.dictaat)}" data-datum="${start.basisDag}">Zin aanpassen</button></div>` : ''}
      ${start.voorstel && !start.dictaat ? '<p class="voorstel">Voorstel uit de tekst. Kijk het even na; de hele tekst staat bij de notities.</p>' : ''}
      ${start.gv ? '<p class="voorstel">Uit Google Agenda. Kijk het even na en vul aan wie er brengt of haalt.</p>' : ''}
      ${id || start.voorstel || start.gv ? `<fieldset><legend>Soort</legend><div class="keuzes">${Object.entries(CATEGORIE).map(([k, l]) => radio('categorie', k, a.categorie === k, SOORTTEKEN[k] + ' ' + l)).join('')}</div></fieldset>` : `<input type="hidden" name="categorie" value="${a.categorie}">`}
      ${svBlok}
      ${sv ? '' : `<label class="veld">Wat?<input name="titel" required maxlength="80" value="${esc(a.titel)}" placeholder="${a.categorie === 'medisch' ? 'Bijvoorbeeld tandarts' : a.categorie === 'belangrijk' ? 'Bijvoorbeeld verjaardag oma' : a.categorie === 'visite' ? 'Bijvoorbeeld visite van de buren' : 'Wat is het?'}" autocomplete="off"></label>`}
      <div class="naast"><label class="veld">${a.herhaling === 'geen' ? 'Datum' : 'Eerste keer'}<input name="datum" type="date" required value="${a.datum}"></label>
        <label class="veld">Herhalen<select name="herhaling">${Object.entries(HERHALING).map(([k, l]) => `<option value="${k}" ${a.herhaling === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <label class="veld vink"><input type="checkbox" name="meerdaags" ${(a.dagen || 1) > 1 ? 'checked' : ''}>Meerdere dagen, bijvoorbeeld logeren</label>
      <label class="veld totdatum">Tot en met<input name="tot_datum" type="date" value="${(a.dagen || 1) > 1 ? plus(a.datum, a.dagen - 1) : ''}"><small>De begintijd hoort bij de eerste dag, de eindtijd bij de laatste.</small></label>
      <label class="veld vink"><input type="checkbox" name="heledag" ${heleDag ? 'checked' : ''}>Geen tijd (hele dag)</label>
      <div class="naast drie tijden"><div class="veld"><span class="vlabel">Begin</span>${tijdKiezer('begin_tijd', tijd(a.begin_tijd))}</div>
        <div class="veld"><span class="vlabel">Eind</span>${tijdKiezer('eind_tijd', tijd(a.eind_tijd))}</div>
        <div class="veld alleen-gaat"><span class="vlabel">Weg om</span>${tijdKiezer('vertrek', tijd(a.vertrek))}</div></div>
      ${sv === 'spelen' ? '' : `<label class="veld alleen-gaat">Plek<input name="plek" maxlength="120" value="${esc(a.plek || '')}" autocomplete="off"></label>`}
      ${sv ? '' : wieGaanBlok}
      <div class="naast alleen-gaat"><label class="veld">Wie brengt?<select name="brengt_id">${opties(a.brengt_id)}</select></label>
        <label class="veld">Wie haalt?<select name="haalt_id">${opties(a.haalt_id)}</select></label></div>
      <label class="veld">🎒 Meenemen<input name="meenemen" maxlength="300" value="${esc(a.meenemen || '')}" placeholder="Bijvoorbeeld zwemtas, handdoek" autocomplete="off"><small>Staat de avond ervoor in de melding</small></label>
      <label class="veld vink"><input type="checkbox" name="idee" ${a.idee ? 'checked' : ''}>Nog maar een idee <small>(telt nog niet mee in de planning)</small></label>
      <label class="veld vink"><input type="checkbox" name="in_agenda" ${a.in_agenda ? 'checked' : ''}>Ook in Google Agenda</label>
      <div class="herhaalt">
        <label class="veld vink"><input type="checkbox" name="vakantie_vrij" ${a.vakantie_vrij ? 'checked' : ''}>Niet in schoolvakanties</label>
        <label class="veld">Laatste keer<input name="herhaal_tot" type="date" value="${a.herhaal_tot || ''}"><small>Leeg: gaat door tot je hem stopt</small></label>
      </div>
      <details class="uitklap meeropties"${meerOpen ? ' open' : ''}><summary>Meer opties <small>notities, link, foto's${sv ? ', wie gaan er' : ''}</small></summary>
      ${sv ? wieGaanBlok : ''}
      <label class="veld vink"><input type="checkbox" name="plek_wisselt" ${a.plek_wisselt ? 'checked' : ''}>De plek is elke keer anders</label>
      ${notitieVeld('afspraakNotitie', a.notitie, 4000, 'Waarvoor is het, wat moet je meenemen of vragen, de uitslag.')}
      <label class="veld">Link naar mail of bericht<input name="link" type="url" maxlength="1000" value="${esc(a.link || '')}" placeholder="https://…" autocomplete="off"><small>Bijvoorbeeld de link van een mail in Gmail. Een screenshot kan ook, hieronder.</small></label>
      <div class="veld"><span>Foto's en screenshots</span>${id ? '<div class="fotos" data-fotos></div>' : ''}
        <label class="knop licht breed fotoknop">Foto of screenshot toevoegen<input type="file" name="fotos" accept="image/*" multiple></label>
        <small class="gekozen" aria-live="polite"></small></div>
      <label class="veld">Keuzevak<input name="keuzes" maxlength="200" value="${esc((a.keuzes || []).join(', '))}" autocomplete="off"><small>Optioneel. Opties met komma's ertussen; elke keer kies je er één, niets gekozen betekent niet.</small></label>
      </details>
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Opslaan</button><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
      ${id ? `<div class="knoppen kopierij"><button type="button" class="knop licht breed" data-doe="kopieer">📋 Kopiëren naar andere dag</button></div>` : ''}
      ${id ? `<div class="knoppen">${kan ? `<button type="button" class="knop gevaar" data-doe="stopvanaf" data-vanaf="${d}">Stoppen vanaf ${esc(maandKort(d))}</button>` : ''}<button type="button" class="knop gevaar" data-doe="afspraakweg">Helemaal verwijderen</button></div>` : ''}
    </form>`);
  if (id) toonBijlagen(id, true);
}

function vrijVel(x) {
  const v = vandaag();
  openVel(`<form data-form="vrij" data-id="${x ? x.id : ''}">
      <h2 id="velKop">${x ? esc(x.naam) : 'Vrije dag of vakantie'}</h2>
      <label class="veld">Naam<input name="naam" required maxlength="60" value="${esc(x ? x.naam : '')}" placeholder="Bijvoorbeeld studiedag" autocomplete="off"></label>
      <div class="naast"><label class="veld">Van<input name="van" type="date" required value="${x ? x.van : v}"></label>
      <label class="veld">Tot en met<input name="tot" type="date" required value="${x ? x.tot : v}"></label></div>
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Opslaan</button>${x ? '<button type="button" class="knop gevaar" data-doe="vrijweg">Verwijderen</button>' : ''}<button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </form>`);
}

function persoonVel(p) {
  const nieuw = !p;
  p = p || { naam: '', afkorting: '', soort: 'anders', kleur: KLEUREN[personen.length % KLEUREN.length], actief: true };
  openVel(`<form data-form="persoon" data-id="${nieuw ? '' : p.id}">
      <h2 id="velKop">${nieuw ? 'Persoon toevoegen' : esc(p.naam)}</h2>
      <label class="veld">Naam<input name="naam" required maxlength="40" value="${esc(p.naam)}" autocomplete="off"></label>
      <label class="veld">Letters in het rondje<input name="afkorting" maxlength="3" value="${esc(p.afkorting || '')}" autocomplete="off"><small>1 tot 3 tekens. Leeg: de eerste letter van de naam.</small></label>
      ${p.soort === 'samen' ? '<input type="hidden" name="soort" value="samen">' : `<fieldset><legend>Wie is het?</legend><div class="keuzes twee">${Object.entries(SOORTEN).map(([k, l]) => radio('soort', k, p.soort === k, l)).join('')}</div></fieldset>`}
      <fieldset><legend>Kleur</legend><div class="kleuren">${KLEUREN.map((k) => `<label><input type="radio" name="kleur" value="${k}" ${p.kleur === k ? 'checked' : ''} aria-label="Kleur ${k}"><span style="--k:${k}"></span></label>`).join('')}</div></fieldset>
      ${nieuw ? '' : `<label class="veld" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="actief" ${p.actief ? 'checked' : ''} style="width:24px;height:24px;min-height:0;margin:0">Laten zien bij het kiezen</label>`}
      <p class="foutregel" role="alert"></p>
      <div class="knoppen"><button class="knop">Opslaan</button><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </form>`);
}

/* ---------- Opslaan ---------- */
async function bewaarTaak(f) {
  const d = f.dataset.datum;
  const t = f.dataset.taak;
  const fd = new FormData(f);
  const wie = fd.get('wie');
  if (t !== 'eten' && !wie) throw new Error('Kies eerst wie het doet.');
  const tekst = String(fd.get('tekst') || '').trim();
  const leeg = t === 'eten' ? !tekst : wie === 'niemand';
  const rij = { wie_id: t === 'eten' || leeg ? null : wie, tijd: fd.get('tijd') || null, tekst: t === 'eten' ? tekst || null : null };
  if (fd.get('scope') === 'vast') {
    await api.rpc('gp_zet_vast', { p_weekdag: weekdag(d), p_taak: t, p_vanaf: d, p_wie: rij.wie_id, p_tijd: rij.tijd, p_tekst: rij.tekst, p_leeg: leeg });
  } else {
    await api.bewaarRij('gp_dagtaken', { datum: d, taak: t, afspraak_id: null, ...rij, plek: null, vervalt: leeg }, 'datum,taak,afspraak_id');
  }
}

async function bewaarWerk(f) {
  const fd = new FormData(f);
  const velden = { wie_id: fd.get('wie'), dagdeel: fd.get('dagdeel') };
  if (!velden.wie_id) throw new Error('Kies wie er werkt.');
  bewaar('werker', velden.wie_id);
  const r = f.dataset.id ? await api.wijzig('gp_afspraken', 'id=eq.' + f.dataset.id, velden)
    : await api.voegToe('gp_afspraken', { titel: 'Werk', soort: 'werk', datum: f.dataset.datum, ...velden });
  if (f.dataset.gv) await api.wijzig('gp_gvoorstellen', 'id=eq.' + f.dataset.gv, { status: 'overgenomen', afspraak_id: r.id }).catch(() => null);
}

async function bewaarKeer(f) {
  const fd = new FormData(f);
  const d = f.dataset.datum;
  const id = f.dataset.id;
  const basis = JSON.parse(f.dataset.basis);
  const sleutel = 'datum,taak,afspraak_id';
  const filter = (taak) => `datum=eq.${d}&taak=eq.${taak}&afspraak_id=eq.${id}`;
  for (const [taak, veld, standaard] of [['brengen', 'brengt', basis.b], ['halen', 'haalt', basis.h]]) {
    const keuze = fd.get(veld);
    const wie = !keuze || keuze === 'niemand' ? null : keuze;
    if (wie === standaard) await api.verwijderStil('gp_dagtaken', filter(taak));
    else await api.bewaarRij('gp_dagtaken', { datum: d, taak, afspraak_id: id, wie_id: wie, vervalt: !wie }, sleutel);
  }
  const plek = String(fd.get('plek') || '').trim();
  const keuze = String(fd.get('keuze') || '').trim() || null;
  const nietDoor = fd.get('nietdoor') === 'on';
  if (!plek && !nietDoor && !keuze) await api.verwijderStil('gp_dagtaken', filter('afspraak'));
  else await api.bewaarRij('gp_dagtaken', { datum: d, taak: 'afspraak', afspraak_id: id, plek: plek || null, tekst: keuze, vervalt: nietDoor }, sleutel);
}

// Snel kiezen in een keuzevak, direct vanaf het dagscherm.
async function kiesKeuze(d, a, keuze) {
  const filter = `datum=eq.${d}&taak=eq.afspraak&afspraak_id=eq.${a.afspraak_id}`;
  const plek = a.plek_anders ? a.plek : null;
  if (!keuze && !plek && !a.gaat_niet_door) await api.verwijderStil('gp_dagtaken', filter);
  else await api.bewaarRij('gp_dagtaken', { datum: d, taak: 'afspraak', afspraak_id: a.afspraak_id, plek, tekst: keuze || null, vervalt: a.gaat_niet_door }, 'datum,taak,afspraak_id');
}

// Vriendje (of visite) onthouden, met het adres als dat is ingevuld.
async function onthoudVriend(naamTekst, plek) {
  try {
    const [v] = await api.haal('gp_vrienden', 'select=id,plek&naam=ilike.' + encodeURIComponent(naamTekst.replace(/[*%,()]/g, '')));
    const rij = { naam: naamTekst, gebruikt_op: new Date().toISOString(), ...(plek ? { plek } : {}) };
    if (v) await api.wijzig('gp_vrienden', 'id=eq.' + v.id, rij);
    else await api.voegToe('gp_vrienden', rij);
  } catch (e) { /* onthouden is extra; de afspraak zelf is wel bewaard */ }
}

async function bewaarAfspraak(f) {
  const fd = new FormData(f);
  const leeg = (k) => String(fd.get(k) || '').trim() || null;
  const velden = {
    titel: leeg('titel'), datum: fd.get('datum'), herhaling: fd.get('herhaling'),
    begin_tijd: leeg('begin_tijd'), eind_tijd: leeg('eind_tijd'), vertrek: leeg('vertrek'),
    plek: leeg('plek'), plek_wisselt: fd.get('plek_wisselt') === 'on',
    brengt_id: leeg('brengt_id'), haalt_id: leeg('haalt_id'),
    vakantie_vrij: fd.get('vakantie_vrij') === 'on', herhaal_tot: fd.get('herhaling') === 'geen' ? null : leeg('herhaal_tot'),
    notitie: leeg('notitie'),
    meenemen: leeg('meenemen'),
    categorie: fd.get('categorie') || 'gewoon',
    link: leeg('link'),
    in_agenda: fd.get('in_agenda') === 'on',
    idee: fd.get('idee') === 'on',
    keuzes: (() => { const k = String(fd.get('keuzes') || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8); return k.length ? k : null; })()
  };
  velden.dagen = 1;
  if (fd.get('meerdaags') === 'on') {
    const tot = fd.get('tot_datum');
    if (!isDatum(tot)) throw new Error('Vul in tot en met welke dag het duurt.');
    const n = Math.round((new Date(tot + 'T12:00') - new Date(velden.datum + 'T12:00')) / 864e5) + 1;
    if (n < 1) throw new Error('De laatste dag ligt voor de eerste dag.');
    if (n > 60) throw new Error('Een afspraak kan hoogstens 60 dagen duren.');
    velden.dagen = n;
  }
  if (fd.get('heledag') === 'on') { velden.begin_tijd = null; velden.eind_tijd = null; velden.vertrek = null; }
  const sv = f.dataset.sv;
  if (sv) {
    let wie = String(fd.get('bijwie') || '').trim();
    const bekend = JSON.parse(vel.dataset.vrienden || '[]').find((x) => x.naam.toLowerCase() === wie.toLowerCase());
    if (bekend) wie = bekend.naam;
    const komt = fd.get('richting') === 'komt';
    const kind = f.dataset.kind;
    if (sv === 'spelen') velden.titel = komt ? (wie ? `${wie} komt spelen` : 'Vriendje komt spelen') + (kind ? ` bij ${kind}` : '') : `Spelen ${kind}${wie ? ' bij ' + wie : ''}`.trim();
    else velden.titel = komt ? (wie ? `Visite: ${wie}` : 'Visite') : (wie ? `Op visite bij ${wie}` : 'Op visite');
    if (komt) { velden.plek = velden.plek || 'Thuis'; velden.vertrek = null; if (sv === 'visite') { velden.brengt_id = null; velden.haalt_id = null; } }
    else if (sv === 'spelen' && wie && !velden.plek) velden.plek = 'Bij ' + wie;
    if (wie) await onthoudVriend(wie, komt || /^Bij /.test(velden.plek || '') ? null : velden.plek);
    velden.titel = velden.titel.slice(0, 80);
  }
  if (!velden.titel) throw new Error('Vul in wat het is.');
  if (velden.link && !/^https?:\/\//i.test(velden.link)) throw new Error('Een link begint met https://');
  if (!isDatum(velden.datum)) throw new Error('Vul een datum in.');
  if (velden.idee && velden.herhaling !== 'geen') throw new Error('Een idee kan niet herhalen. Haal het vinkje bij idee weg of kies Eén keer.');
  if (velden.herhaal_tot && velden.herhaal_tot < velden.datum) throw new Error('De laatste keer ligt voor de eerste keer.');
  if (velden.dagen === 1 && velden.begin_tijd && velden.eind_tijd && velden.eind_tijd < velden.begin_tijd) throw new Error('De eindtijd ligt voor de begintijd.');
  let id = f.dataset.id;
  if (id) await api.wijzig('gp_afspraken', 'id=eq.' + id, velden);
  else id = (await api.voegToe('gp_afspraken', { ...velden, soort: 'gewoon' })).id;
  await api.verwijderStil('gp_afspraak_personen', 'afspraak_id=eq.' + id);
  const wie = fd.getAll('personen').map((persoon_id) => ({ afspraak_id: id, persoon_id }));
  if (wie.length) await api.voegToe('gp_afspraak_personen', wie);
  if (f.dataset.gv) await api.wijzig('gp_gvoorstellen', 'id=eq.' + f.dataset.gv, { status: 'overgenomen', afspraak_id: id }).catch(() => null);
  const fotos = fd.getAll('fotos').filter((b) => b && b.size);
  for (let i = 0; i < fotos.length; i++) {
    f.querySelector('.gekozen').textContent = `Foto ${i + 1} van ${fotos.length} opslaan…`;
    const pad = `${api.mijnId()}/${crypto.randomUUID()}.jpg`;
    await api.uploadBijlage(pad, await verklein(fotos[i]));
    await api.voegToe('gp_bijlagen', { afspraak_id: id, pad });
  }
}

async function bewaarVrij(f) {
  const fd = new FormData(f);
  const velden = { naam: String(fd.get('naam')).trim(), van: fd.get('van'), tot: fd.get('tot') };
  if (!velden.naam) throw new Error('Vul een naam in.');
  if (!isDatum(velden.van) || !isDatum(velden.tot)) throw new Error('Vul beide datums in.');
  if (velden.tot < velden.van) throw new Error('De einddatum ligt voor de begindatum.');
  if (f.dataset.id) await api.wijzig('gp_vrij', 'id=eq.' + f.dataset.id, velden);
  else await api.voegToe('gp_vrij', velden);
}

async function bewaarPersoon(f) {
  const fd = new FormData(f);
  const velden = {
    naam: String(fd.get('naam')).trim(),
    afkorting: String(fd.get('afkorting') || '').trim() || null,
    soort: fd.get('soort'),
    kleur: fd.get('kleur') || KLEUREN[7]
  };
  if (!velden.naam) throw new Error('Vul een naam in.');
  if (f.dataset.id) await api.wijzig('gp_personen', 'id=eq.' + f.dataset.id, { ...velden, actief: fd.get('actief') === 'on' });
  else await api.voegToe('gp_personen', { ...velden, volgorde: Math.max(0, ...personen.map((p) => p.volgorde)) + 1 });
  await laadPersonen();
}

/* ---------- Inloggen ---------- */
function buitenScherm(html) {
  zetPlus(false);
  tabs.hidden = true;
  naarInstellingen.hidden = true;
  naarZoeken.hidden = true;
  document.getElementById('naarLocatie').hidden = true;
  scherm.innerHTML = `<div class="welkom"><img src="icons/icon-192.png" alt="" width="88" height="88">${html}</div>`;
}

function inlogScherm(fout = '') {
  buitenScherm(`<h1>Gezinsplanner</h1><p>Wie brengt, wie haalt en wat we eten</p>
    <form class="kaart" data-form="inloggen">
      <label class="veld">E-mailadres<input name="mail" type="email" required autocomplete="username" value="${esc(lees('mail', ''))}"></label>
      <label class="veld">Wachtwoord<input name="wachtwoord" type="password" required autocomplete="current-password"><small>Hetzelfde als in Leeshoek</small></label>
      <p class="foutregel" role="alert">${esc(fout)}</p>
      <button class="knop breed">Inloggen</button>
    </form>`);
}

function geenToegang() {
  buitenScherm(`<h1>Geen toegang</h1><p>Dit account (${esc(api.mijnMail())}) hoort niet bij de gezinsplanner.</p>
    <button class="knop licht breed" data-doe="uitloggen">Uitloggen</button>`);
}

/* ---------- Navigatie ---------- */
// Knop bovenin: opent de locatie-app (alleen op Android, die app bestaat alleen daar).
function zetLocatieKnop() {
  const knop = document.getElementById('naarLocatie');
  const ander = personen.find((p) => p.soort === 'ouder' && p.user_id && p.user_id !== api.mijnId());
  knop.hidden = !/Android/i.test(navigator.userAgent) || !ander;
  if (knop.hidden) return;
  const terug = location.origin + location.pathname + '?locatie=nee';
  knop.href = `intent://open#Intent;scheme=locatie-brandwijk;package=nl.brandwijk.locatie;S.browser_fallback_url=${encodeURIComponent(terug)};end`;
  knop.setAttribute('aria-label', `Waar is ${ander.naam}? Opent de locatie-app`);
  knop.title = `Waar is ${ander.naam}?`;
}
if (new URLSearchParams(location.search).get('locatie') === 'nee') {
  history.replaceState(null, '', location.pathname + location.hash);
  setTimeout(() => meld('De locatie-app opent niet. Open hem één keer zelf en tik op Bijwerken, of installeer hem opnieuw.', true), 800);
}

/* ---------- Navigatie (tabs) ---------- */
// Staat buiten #scherm, zodat hij stilstaat bij het vegen.
const plusKnop = document.createElement('button');
plusKnop.type = 'button'; plusKnop.className = 'plusknop'; plusKnop.dataset.nieuw = ''; plusKnop.textContent = '+ Afspraak'; plusKnop.hidden = true;
document.body.append(plusKnop);
// Op de telefoon alleen bij Dag, op de laptop staat de knop vast in het menu.
const plusHier = () => (breed() ? scherm.dataset.pagina !== 'keuken' : ['', 'dag'].includes(scherm.dataset.pagina));
function zetPlus(aan) {
  plusKnop.hidden = !aan;
  document.body.classList.toggle('metplus', aan);
}
function toonTabs(huidig) {
  tabs.hidden = false;
  naarInstellingen.hidden = false;
  naarZoeken.hidden = false;
  zetLocatieKnop();
  const actief = huidig === '' ? 'dag' : huidig;
  tabs.innerHTML = ['dag', 'week', 'todo', 'lijst', 'vast'].map((k) => (k === 'lijst'
    // De boodschappenlijst staat in Koopje: deze knop opent hem daar.
    ? `<a href="${KOOPJE}#/lijst" target="_blank" rel="noopener" aria-label="Boodschappen, opent in Koopje">${svg(k)}<span>Boodschappen</span></a>`
    : `<a href="#/${k}" ${k === actief ? 'aria-current="page"' : ''}>${svg(k)}<span>${PAGINAS[k].naam}${k === 'dag' ? '<span class="teller" id="teller" hidden></span>' : ''}</span></a>`)).join('');
  if (actief === 'dag' || (actief === 'week' && breed())) toonTeller(); else telNieuws(); // de dag, en de week op de laptop, halen de stand zelf op
}

async function route() {
  schermNr++;
  if (vel.open) vel.close();
  delete scherm.dataset.datum;
  delete scherm.dataset.regels;
  delete scherm.dataset.vrij;
  delete scherm.dataset.vaste;
  delete scherm.dataset.todo;
  delete scherm.dataset.gv;
  delete scherm.dataset.nieuwop;
  if (!api.ingelogd()) return inlogScherm();
  let [pagina = '', ...delen] = location.hash.replace(/^#\/?/, '').split('/');
  if (!PAGINAS[pagina]) { pagina = ''; delen = []; }
  // De laptop begint met de week, de telefoon met vandaag.
  if (pagina === '' && breed()) pagina = 'week';
  const P = PAGINAS[pagina];
  scherm.dataset.pagina = pagina;
  clearInterval(keukenKlok);
  document.body.classList.toggle('keukenmodus', pagina === 'keuken');
  zetPlus(plusHier());
  if (pagina === 'keuken') { tabs.hidden = true; } else { laatWakker(false); toonTabs(pagina); }
  try {
    await P.maak(delen);
  } catch (e) {
    toonFout(e);
  }
}

function toonFout(e) {
  if (e.uitgelogd) return inlogScherm('Log opnieuw in.');
  scherm.innerHTML = `<div class="kaart vol"><h2>Dit lukte niet</h2><p>${esc(e.message)}</p><button class="knop" data-doe="opnieuw">Opnieuw proberen</button></div>`;
}

async function start() {
  if (!api.ingelogd()) return inlogScherm();
  try {
    await laadPersonen();
  } catch (e) {
    if (e.uitgelogd) return inlogScherm('Log opnieuw in.');
    if (!e.offline || !personen.length) return toonFout(e);
  }
  if (!personen.length) return geenToegang();
  const stuk = gedeeld();
  await route();
  if (stuk) voorstelVel(stuk.tekst, stuk.onderwerp, vandaag()).catch(toonFout);
}

// Een afspraak in één zin vertellen; daarna volgt een voorstel om na te kijken.
function inspreekVel(d, zin = '') {
  openVel(`<div class="stappen">
      <h2 id="velKop">Afspraak inspreken</h2>
      <div class="veld"><label for="dictaat">Vertel in één zin wat, wie, wanneer en hoe laat</label>
        <div class="metmic"><textarea id="dictaat" rows="5" maxlength="600">${esc(zin)}</textarea>
        ${kanDicteren ? '<button type="button" class="mic" data-dicteer="dictaat" aria-pressed="false" aria-label="Inspreken"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>' : ''}</div>
        <small>${kanDicteren ? 'Tik op de microfoon om nog iets toe te voegen. ' : 'Gebruik de microfoon op je toetsenbord, of typ de zin. '}Bijvoorbeeld: 'Dinsdag om half vier tandarts voor ${esc(kinderen()[0]?.naam || 'mij')}, ik breng'.</small></div>
      <div class="knoppen"><button type="button" class="knop" data-doe="dictaatvoorstel" data-datum="${d}">Voorstel maken</button><button type="button" class="knop licht" data-doe="sluit">Annuleren</button></div>
    </div>`);
  if (zin) velGewijzigd = true;
  const knop = vel.querySelector('.mic');
  if (knop && !zin) dicteer(knop, vel.querySelector('#dictaat'));
}
async function dictaatVoorstel(zin, d) {
  const ik = (personen.find((p) => p.user_id === api.mijnId()) || {}).id;
  const { voorstel, vriend, mist } = leesDictaat(zin, { personen, ikId: ik, basis: d });
  if (vriend) {
    // Adres van een bekend vriendje staat al in de planner.
    const [v] = await api.haal('gp_vrienden', 'select=plek&naam=ilike.' + encodeURIComponent(vriend)).catch(() => []);
    if (v && v.plek) voorstel.plek = v.plek;
  }
  return afspraakVel(null, d, { ...voorstel, voorstel: true, dictaat: zin, mist, basisDag: d });
}

// Voorstel uit tekst (geplakt of gedeeld vanuit een andere app).
async function voorstelVel(tekst, onderwerp, d) {
  const v = leesAfspraak(tekst, onderwerp, personen);
  return afspraakVel(null, d, { ...v, datum: v.datum || d || vandaag(), voorstel: true });
}

function gedeeld() {
  const q = new URLSearchParams(location.search);
  if (!q.has('delen')) return null;
  const stuk = { onderwerp: q.get('title') || '', tekst: [q.get('text'), q.get('url')].filter(Boolean).join('\n') };
  history.replaceState(null, '', location.pathname + location.hash);
  return stuk.tekst || stuk.onderwerp ? stuk : null;
}

/* ---------- Gebeurtenissen ---------- */
async function verwerkFormulier(f) {
  const knop = f.querySelector('button:not([type="button"])');
  const fout = f.querySelector('.foutregel');
  if (fout) fout.textContent = '';
  knop.disabled = true;
  try {
    const soort = f.dataset.form;
    if (soort === 'inloggen') {
      const mail = f.mail.value.trim();
      await api.inloggen(mail, f.wachtwoord.value);
      bewaar('mail', mail);
      return start();
    }
    if (soort === 'taak') await bewaarTaak(f);
    if (soort === 'werk') await bewaarWerk(f);
    if (soort === 'persoon') await bewaarPersoon(f);
    if (soort === 'vrij') await bewaarVrij(f);
    if (soort === 'keer') await bewaarKeer(f);
    if (soort === 'afspraak') await bewaarAfspraak(f);
    if (soort === 'todo') await bewaarTodo(f);
    if (soort === 'etenweek') await bewaarEtenWeek(f);
    if (soort === 'bron') await bewaarBron(f);
    if (soort === 'etenlijst') {
      const n = await bewaarEtenLijst(f);
      vel.close();
      meld(n ? `${n} op de lijst in Koopje gezet` : 'Alles stond al op de lijst');
      return;
    }
    if (soort === 'idee') await bewaarIdee(f);
    if (soort === 'todo-snel') { await api.voegToe('gp_todo', { tekst: f.tekst.value.trim() }); meld('Toegevoegd'); return route(); }
    vel.close();
    meld(soort === 'afspraak' && f.dataset.kopie ? 'Gekopieerd naar ' + dagNaam(f.datum.value) : 'Opgeslagen');
    route();
  } catch (e) {
    if (e.uitgelogd) { vel.close(); return inlogScherm('Log opnieuw in.'); }
    if (fout) fout.textContent = e.message; else meld(e.message, true);
  } finally {
    knop.disabled = false;
  }
}

document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  verwerkFormulier(f);
});

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-oppasok],button[data-thema],[data-stapwie],[data-stapsoort],[data-dicteer],[data-vink],[data-todo],[data-kies],[data-doe],[data-taak],[data-werk],[data-wd],[data-persoon],[data-vrij],[data-keer],[data-afspraak],[data-nieuw]');
  // #scherm bewaart zelf ook data-todo en dergelijke: een tik op een lege plek is geen knop.
  if (!el || el === scherm) return;
  try {
    if (el.dataset.doe === 'sluit') return vel.close();
    if (el.dataset.doe === 'opnieuw') return start();
    if (el.dataset.doe === 'meldaan') { el.disabled = true; try { return await meldingenAan(); } finally { el.disabled = false; } }
    if (el.dataset.doe === 'melduit') return meldingenUit();
    if (el.dataset.doe === 'meldtest') { const sub = await mijnAbonnement(); const r = await api.functie('gezin-web', { vraag: 'test', endpoint: sub?.endpoint }); return meld(r.verstuurd ? 'Testmelding verstuurd' : 'Versturen lukte niet', !r.verstuurd); }
    if (el.dataset.doe === 'uitloggen') { try { const sub = kanMelden && await mijnAbonnement(); if (sub) { await api.verwijderStil('gp_webpush', 'endpoint=eq.' + encodeURIComponent(sub.endpoint)); await sub.unsubscribe(); } } catch (e) { /* toch uitloggen */ } await api.uitloggen(); bewaar('kopie', null); bewaar('dagen', null); dagen = {}; ander = null; nieuws = { items: [], op: 0 }; return inlogScherm(); }
    if (el.dataset.doe === 'installeer') { installeer.prompt(); installeer = null; return; }
    if (el.dataset.doe === 'normaal') {
      const f = el.closest('form');
      await api.verwijderStil('gp_dagtaken', `datum=eq.${f.dataset.datum}&taak=eq.${f.dataset.taak}&afspraak_id=is.null`);
      vel.close(); meld('Weer zoals normaal'); return route();
    }
    if (el.dataset.doe === 'werkweg') {
      await api.verwijder('gp_afspraken', 'id=eq.' + el.closest('form').dataset.id);
      vel.close(); meld('Werkdag verwijderd'); return route();
    }
    if (el.dataset.doe === 'keernormaal') {
      const f = el.closest('form');
      await api.verwijderStil('gp_dagtaken', `datum=eq.${f.dataset.datum}&afspraak_id=eq.${f.dataset.id}`);
      vel.close(); meld('Weer zoals normaal'); return route();
    }
    if (el.dataset.doe === 'reservekopie') { el.disabled = true; try { return await downloadKopie(); } finally { el.disabled = false; } }
    if (el.dataset.doe === 'etenlijst') return await etenLijstVel();
    if (el.dataset.doe === 'kopieer') {
      // Zelfde formulier, maar opslaan maakt een nieuwe afspraak.
      const f = el.closest('form');
      f.dataset.id = ''; f.dataset.kopie = '1';
      f.querySelector('#velKop').textContent = 'Afspraak kopiëren';
      f.querySelectorAll('[data-doe="afspraakweg"], [data-doe="stopvanaf"]').forEach((b) => b.remove());
      f.querySelector('[data-fotos]')?.remove();
      el.closest('.knoppen').remove();
      f.herhaling.value = 'geen'; f.herhaling.dispatchEvent(new Event('change', { bubbles: true }));
      const uitleg = document.createElement('p'); uitleg.className = 'voorstel';
      velGewijzigd = true;
      uitleg.textContent = 'Kies de nieuwe datum en tik op Opslaan. Je kunt ook nog iets anders aanpassen. Foto\'s gaan niet mee.';
      f.querySelector('#velKop').after(uitleg);
      f.datum.closest('label').firstChild.textContent = 'Datum';
      f.datum.value = ''; f.datum.focus();
      try { f.datum.showPicker(); } catch { /* niet overal */ }
      return;
    }
    if (el.dataset.doe === 'stopvanaf') {
      if (!confirm('Deze afspraak stoppen vanaf ' + dagNaam(el.dataset.vanaf) + '? Eerdere keren blijven staan.')) return;
      await api.wijzig('gp_afspraken', 'id=eq.' + el.closest('form').dataset.id, { herhaal_tot: plus(el.dataset.vanaf, -1) });
      vel.close(); meld('Gestopt'); return route();
    }
    if ('thema' in el.dataset && el.matches('button')) {
      const k = el.dataset.thema || null;
      bewaar('thema', k);
      window.zetThema(k);
      el.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
      return;
    }
    if (el.dataset.dicteer) return dicteer(el, document.getElementById(el.dataset.dicteer));
    if (el.dataset.doe === 'wakker') {
      const aan = !lees('keuken-wakker', true);
      bewaar('keuken-wakker', aan);
      await laatWakker(aan);
      el.setAttribute('aria-pressed', String(aan));
      el.textContent = aan ? 'Scherm blijft aan' : 'Scherm mag uit';
      return;
    }
    if (el.dataset.doe === 'gezien') {
      await api.bewaarRij('gp_gezien', { user_id: api.mijnId(), tot: el.dataset.tot }, 'user_id');
      nieuws = { items: [], op: 0 };
      vel.close();
      return route();
    }
    if (el.dataset.vink) {
      const t = JSON.parse(scherm.dataset.todo || '[]').find((x) => x.id === el.dataset.vink);
      if (!t) return;
      await api.wijzig('gp_todo', 'id=eq.' + t.id, { klaar: !t.klaar, klaar_op: t.klaar ? null : new Date().toISOString() });
      meld(t.klaar ? 'Weer open' : 'Afgevinkt');
      return route();
    }
    if (el.dataset.todo && !el.closest('dialog')) return todoVel(JSON.parse(scherm.dataset.todo || '[]').find((x) => x.id === el.dataset.todo));
    if (el.dataset.doe === 'todoweg') {
      if (!confirm('Deze to-do verwijderen?')) return;
      await api.verwijder('gp_todo', 'id=eq.' + el.closest('form').dataset.id);
      vel.close(); meld('Verwijderd'); return route();
    }
    if (el.dataset.doe === 'bijlageweg') {
      if (!confirm('Deze foto verwijderen?')) return;
      await api.verwijder('gp_bijlagen', 'id=eq.' + el.dataset.bid);
      await api.wisBijlagen([el.dataset.pad]).catch(() => { /* bestand blijft hooguit achter */ });
      el.closest('.foto').remove();
      meld('Foto verwijderd');
      return;
    }
    if (el.dataset.doe === 'afspraakweg') {
      if (!confirm('Deze afspraak helemaal verwijderen, ook alle eerdere en latere keren?')) return;
      const id = el.closest('form').dataset.id;
      const paden = (await api.haal('gp_bijlagen', 'select=pad&afspraak_id=eq.' + id)).map((b) => b.pad);
      await api.verwijder('gp_afspraken', 'id=eq.' + id);
      if (paden.length) await api.wisBijlagen(paden).catch(() => { /* bestanden blijven hooguit achter */ });
      vel.close(); meld('Verwijderd'); return route();
    }
    if ('kies' in el.dataset) {
      const a = afspraakOp(scherm.dataset.datum, el.dataset.id);
      if ((a.keuze || '') === el.dataset.kies) return;
      el.closest('.kiesrij').querySelectorAll('[data-kies]').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
      await kiesKeuze(scherm.dataset.datum, a, el.dataset.kies);
      return route();
    }
    if (el.dataset.keer) return await keerVel(dagBij(el), afspraakOp(dagBij(el), el.dataset.keer));
    if (el.dataset.afspraak) return await afspraakVel(el.dataset.afspraak, dagBij(el));
    if ('nieuw' in el.dataset) return nieuwVel(dagBij(el) || scherm.dataset.nieuwop || vandaag());
    if (el.dataset.stapwie) return soortVel(el.dataset.datum, el.dataset.stapwie);
    if (el.dataset.stapsoort) {
      const wie = el.dataset.wie;
      const ids = wie === 'gezin' ? gezinsleden().map((p) => p.id) : wie === 'kinderen' ? kinderen().map((p) => p.id) : [wie];
      return await afspraakVel(null, el.dataset.datum, { categorie: el.dataset.stapsoort, personen: ids });
    }
    if (el.dataset.doe === 'etenweek') return etenWeekVel();
    if (el.dataset.doe === 'bronnieuw') return bronVel();
    if (el.dataset.oppasok) {
      const [datum, wie_id] = el.dataset.oppasok.split('|');
      const rij = el.closest('.oppasdag');
      const aan = el.checked;
      rij.classList.toggle('klaar', aan);
      rij.querySelector('.oppasstand').textContent = aan ? '✓ bevestigd' : 'nog niet';
      const lijst = JSON.parse(scherm.dataset.oppas || '[]');
      const x = lijst.find((d) => d.datum === datum && d.wie_id === wie_id);
      if (x) x.ok = aan;
      scherm.dataset.oppas = JSON.stringify(lijst);
      const open = lijst.filter((d) => !d.ok).length;
      const knop = scherm.querySelector('[data-doe="oppasstuur"]');
      if (knop) knop.textContent = 'Overzicht versturen' + (open ? ` (${open} open)` : '');
      try {
        if (aan) await api.voegToe('gp_oppas_ok', { datum, wie_id }, 'ignore-duplicates');
        else await api.verwijderStil('gp_oppas_ok', `datum=eq.${datum}&wie_id=eq.${wie_id}`);
      } catch (fout) { el.checked = !aan; rij.classList.toggle('klaar', !aan); throw fout; }
      return;
    }
    if (el.dataset.doe === 'oppasstuur') {
      const tekst = oppasTekst(document.getElementById('oppasAlles')?.checked);
      if (!tekst) return meld('Alle dagen zijn al bevestigd. Vink aan dat je ook die wilt sturen.', true);
      if (navigator.share) { try { await navigator.share({ text: tekst }); } catch (e) { /* geannuleerd */ } return; }
      try { await navigator.clipboard.writeText(tekst); meld('Gekopieerd: plak het in een bericht'); } catch (e) { meld('Kopiëren lukte niet', true); }
      return;
    }
    if (el.dataset.doe === 'nieuws') return nieuwsVel();
    if (el.dataset.doe === 'taaknieuw') return taakVel(dagBij(el), el.dataset.soort, null);
    if (el.dataset.doe === 'ideenieuw') return ideeVel(dagBij(el) || vandaag());
    if (el.dataset.doe === 'ideedoen') {
      await api.wijzig('gp_afspraken', 'id=eq.' + el.dataset.id, { idee: false });
      meld('Staat nu in de planning');
      return await afspraakVel(el.dataset.id, dagBij(el));
    }
    if (el.dataset.doe === 'ideeweg') {
      if (!confirm('Dit idee weghalen?')) return;
      await api.verwijder('gp_afspraken', 'id=eq.' + el.dataset.id);
      meld('Weggehaald'); return route();
    }
    if (el.dataset.doe === 'nulezen') { el.disabled = true; return await leesNu(); }
    if (el.dataset.doe === 'bronweg') {
      if (!confirm('Deze agenda niet meer lezen? Afspraken die je al hebt overgenomen blijven staan.')) return;
      await api.verwijder('gp_agendabronnen', 'id=eq.' + el.dataset.id);
      meld('Verwijderd'); return route();
    }
    if (el.dataset.doe === 'negeerleeg') { await api.verwijderStil('gp_gnegeren', 'id=not.is.null'); meld('Lijst leeggemaakt'); return route(); }
    if (/^gv/.test(el.dataset.doe || '')) return await gvActie(el.dataset.doe, el.dataset.id);
    if (el.dataset.doe === 'agendalink' || el.dataset.doe === 'agendanieuw') {
      if (el.dataset.doe === 'agendanieuw' && !confirm('Een nieuwe link maken? De oude link werkt dan niet meer.')) return;
      const s = await api.rpc('gp_agenda_link', { p_nieuw: el.dataset.doe === 'agendanieuw' });
      const url = `${window.GP_CONFIG.url}/functions/v1/gezin-agenda?s=${s}`;
      document.getElementById('agendaVak').innerHTML = `<label class="veld">Jouw link (geheim houden)<input readonly value="${esc(url)}" onclick="this.select()"></label>
        <div class="knoppen"><button type="button" class="knop" data-doe="agendakopie">Link kopiëren</button><button type="button" class="knop licht" data-doe="agendanieuw">Nieuwe link maken</button></div>
        <ol class="klein uitleg"><li>Open <b>calendar.google.com</b> op een computer (in de telefoon-app kan dit niet).</li><li>Klik links bij <b>Andere agenda's</b> op <b>+</b> en kies <b>Via URL</b>.</li><li>Plak de link en klik op <b>Agenda toevoegen</b>.</li></ol>
        <p class="klein">Google haalt de agenda zelf op, meestal een paar keer per dag. Een wijziging staat er dus niet meteen in.</p>`;
      return;
    }
    if (el.dataset.doe === 'agendakopie') {
      const inp = document.querySelector('#agendaVak input');
      try { await navigator.clipboard.writeText(inp.value); meld('Gekopieerd'); } catch (e) { inp.select(); }
      return;
    }
    if (el.dataset.doe === 'inspreken') return inspreekVel(el.dataset.datum);
    if (el.dataset.doe === 'dictaatweer') return inspreekVel(el.dataset.datum, el.dataset.zin);
    if (el.dataset.doe === 'dictaatvoorstel') {
      const zin = vel.querySelector('#dictaat').value.trim();
      if (!zin) return meld('Spreek eerst een zin in.', true);
      stopDicteren();
      return await dictaatVoorstel(zin, el.dataset.datum);
    }
    if (el.dataset.doe === 'plakvoorstel') {
      const tekst = vel.querySelector('#plakTekst').value.trim();
      if (!tekst) return meld('Plak eerst de tekst.', true);
      return await voorstelVel(tekst, '', el.dataset.datum);
    }
    if (el.dataset.doe === 'vrijweg') {
      await api.verwijder('gp_vrij', 'id=eq.' + el.closest('form').dataset.id);
      vel.close(); meld('Verwijderd'); return route();
    }
    if ('vrij' in el.dataset && !el.closest('dialog')) return vrijVel(JSON.parse(scherm.dataset.vrij || '[]').find((x) => x.id === el.dataset.vrij));
    if (el.dataset.wd) {
      const wd = Number(el.dataset.wd);
      const regels = Object.fromEntries(JSON.parse(scherm.dataset.regels || '[]'));
      const v = vandaag();
      return taakVel(plus(v, (wd - weekdag(v) + 7) % 7), el.dataset.taak, regels[wd + el.dataset.taak], 'vast');
    }
    if (el.dataset.taak && dagBij(el) && !el.closest('dialog')) return taakVel(dagBij(el), el.dataset.taak, dagDelen(dagBij(el)).per[el.dataset.taak] || null);
    if ('werk' in el.dataset && dagBij(el)) return await werkVel(dagBij(el), el.dataset.werk);
    if ('persoon' in el.dataset) return persoonVel(pers(el.dataset.persoon));
  } catch (fout) {
    if (fout.uitgelogd) return inlogScherm('Log opnieuw in.');
    meld(fout.message, true);
  }
});

// Tik naast het onderblad, of de terugknop, sluit het. Is er iets ingevuld, dan eerst vragen.
for (const soort of ['input', 'change']) vel.addEventListener(soort, () => { velGewijzigd = true; });
vel.addEventListener('click', (e) => { if ((e.target === vel && magVelDicht()) || e.target.closest('a[href^="#/"]')) vel.close(); });
vel.addEventListener('cancel', (e) => { if (e.target === vel && !magVelDicht()) e.preventDefault(); });
vel.addEventListener('close', () => { velGewijzigd = false; });
vel.addEventListener('close', stopDicteren);
const tijdNaarMin = (t) => { const [u, m] = t.split(':').map(Number); return u * 60 + m; };
const minNaarTijd = (n) => { n = Math.max(0, Math.min(n, 23 * 60 + 45)); return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; };
function zetTijd(k, waarde) {
  const [u, m] = waarde.split(':');
  for (const [sel, w] of [[k.querySelector('[data-tk="u"]'), u], [k.querySelector('[data-tk="m"]'), m]]) {
    if (![...sel.options].some((o) => o.value === w)) sel.add(new Option(w, w));
    sel.value = w;
  }
  k.querySelector('input').value = waarde;
}

// Bekend vriendje gekozen: adres invullen.
vel.addEventListener('input', (e) => {
  if (e.target.name !== 'bijwie') return;
  const v = JSON.parse(vel.dataset.vrienden || '[]').find((x) => x.naam.toLowerCase() === e.target.value.trim().toLowerCase());
  const plek = e.target.form.querySelector('input[name="plek"]');
  if (v && v.plek && plek && (!plek.value || plek.dataset.auto)) { plek.value = v.plek; plek.dataset.auto = '1'; }
});

vel.addEventListener('change', (e) => {
  if (e.target.dataset.tk) {
    const k = e.target.closest('.tijdkies');
    const veld = k.querySelector('input');
    const oud = veld.value;
    const u = k.querySelector('[data-tk="u"]').value;
    veld.value = u ? `${u}:${k.querySelector('[data-tk="m"]').value}` : '';
    // Begintijd verschoven: eindtijd schuift evenveel mee.
    const eind = veld.name === 'begin_tijd' && veld.form && veld.form.querySelector('input[name="eind_tijd"]');
    if (eind && oud && veld.value && eind.value) zetTijd(eind.closest('.tijdkies'), minNaarTijd(tijdNaarMin(eind.value) + tijdNaarMin(veld.value) - tijdNaarMin(oud)));
    return;
  }
  if (e.target.name !== 'fotos') return;
  const n = e.target.files.length;
  e.target.closest('.veld').querySelector('.gekozen').textContent = n ? `${n} ${n === 1 ? 'foto' : "foto's"} gekozen, wordt opgeslagen bij Opslaan` : '';
});

// Terug in de app: opnieuw ophalen, want de ander kan iets gewijzigd hebben.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && api.ingelogd() && personen.length && !vel.open && ['', 'dag', 'week', 'vast', 'todo', 'keuken'].includes(scherm.dataset.pagina)) route();
});

window.addEventListener('hashchange', route);

/* ---------- Vegen naar een andere dag of week ---------- */
// Pointer-events: met touch-action pan-y (styles.css) houdt de browser horizontaal vegen niet voor zichzelf.
let veeg = null;
const magVegen = () => !vel.open && ['', 'dag', 'week'].includes(scherm.dataset.pagina);
function veegStart(x, y, doel) {
  veeg = magVegen() && !doel.closest('input,select,textarea') ? { x, y, lx: x, ly: y, tijd: Date.now() } : null;
}
function veegEinde() {
  if (!veeg) return;
  const dx = veeg.lx - veeg.x;
  const dy = veeg.ly - veeg.y;
  const duur = Date.now() - veeg.tijd;
  veeg = null;
  if (duur > 1200 || Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
  const stap = dx < 0 ? 1 : -1; // naar links vegen = verder in de tijd
  scherm.dataset.veeg = stap > 0 ? 'links' : 'rechts';
  setTimeout(() => { delete scherm.dataset.veeg; }, 400);
  blader(stap);
}
function blader(stap) {
  const d = location.hash.split('/')[2];
  const basis = isDatum(d) ? d : vandaag();
  location.hash = scherm.dataset.pagina === 'week' ? `#/week/${plus(maandagVan(basis), 7 * stap)}` : `#/dag/${plus(basis, stap)}`;
}
document.addEventListener('keydown', (e) => {
  const stap = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (stap && magVegen() && !tabs.hidden && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.target.closest('input,select,textarea')) blader(stap);
});
// Venster breder of smaller gemaakt: de week heeft voor elk een eigen opbouw. Staat er een venster open, dan pas na het sluiten.
function nieuweBreedte() {
  if (tabs.hidden) return;
  if (vel.open) vel.addEventListener('close', nieuweBreedte, { once: true });
  else if (scherm.dataset.pagina === 'week' || location.hash.length < 3) route();
  else zetPlus(plusHier());
}
breedScherm.addEventListener('change', nieuweBreedte);
document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && e.isPrimary && scherm.contains(e.target)) veegStart(e.clientX, e.clientY, e.target); }, { passive: true });
document.addEventListener('pointermove', (e) => { if (veeg && e.isPrimary) { veeg.lx = e.clientX; veeg.ly = e.clientY; } }, { passive: true });
document.addEventListener('pointerup', (e) => { if (veeg && e.isPrimary) { veeg.lx = e.clientX; veeg.ly = e.clientY; veegEinde(); } }, { passive: true });
// Afgebroken omdat de pagina ging schuiven: dan telt de beweging tot dat moment.
document.addEventListener('pointercancel', () => veegEinde(), { passive: true });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installeer = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* zonder werkt de app ook */ });

start();
