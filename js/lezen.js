// Maakt van een mail of bericht een voorstel voor een afspraak. Zonder AI: patronen voor datum, tijd, plek en soort.
// Alles blijft op de telefoon. Het is een voorstel; de gebruiker kijkt het na.

export const MAANDEN = {
  jan: 1, januari: 1, feb: 2, febr: 2, februari: 2, mrt: 3, maart: 3, apr: 4, april: 4, mei: 5,
  jun: 6, juni: 6, jul: 7, juli: 7, aug: 8, augustus: 8, sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, nov: 11, november: 11, dec: 12, december: 12
};
export const DAGEN = { maandag: 1, dinsdag: 2, woensdag: 3, donderdag: 4, vrijdag: 5, zaterdag: 6, zondag: 7 };

export const MEDISCH = /\b(huisarts|tandarts|mondhygi[eë]nist|orthodontist|ziekenhuis|poli(kliniek)?|fysio(therapeut|therapie)?|kinderarts|oogarts|dokter|apotheek|logopedi[ es]|bloedafname|vaccinatie|prik|consultatiebureau|jeugdarts|ggd|kno-arts|dermatoloog|psycholoog|specialist)\b/i;
export const BELANGRIJK = /\b(verjaardag|jarig|deadline|uiterlijk|inleveren|studiedag|rapport|vrij van school)\b/i;
export const SPELEN = /\b(spelen|speelafspraak|komt (bij ons )?spelen)\b/i;
export const VISITE = /\b(visite|op bezoek|komen (eten|logeren)|langskomen)\b/i;
const PLEKWOORD = /\b(praktijk|ziekenhuis|kliniek|centrum|school|sporthal|zwembad|gymzaal|apotheek|locatie|zaal|kerk|bibliotheek|straat|laan|weg|plein|dijk|kade)\b/i;

const twee = (n) => String(n).padStart(2, '0');
const iso = (j, m, d) => `${j}-${twee(m)}-${twee(d)}`;
const geldig = (j, m, d) => { const x = new Date(j, m - 1, d); return x.getFullYear() === j && x.getMonth() === m - 1 && x.getDate() === d; };

function zoekDatum(t, nu) {
  const jaar = nu.getFullYear();
  const vandaag = iso(jaar, nu.getMonth() + 1, nu.getDate());
  const kies = (m, d, j) => {
    if (j) return geldig(j, m, d) ? iso(j, m, d) : null;
    if (!geldig(jaar, m, d)) return null;
    const dit = iso(jaar, m, d);
    return dit >= vandaag ? dit : (geldig(jaar + 1, m, d) ? iso(jaar + 1, m, d) : null);
  };
  let m = t.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/);
  if (m) { const j = +m[3] < 100 ? 2000 + +m[3] : +m[3]; const r = kies(+m[2], +m[1], j); if (r) return { datum: r, stuk: m[0] }; }
  const maanden = Object.keys(MAANDEN).sort((a, b) => b.length - a.length).join('|');
  m = t.match(new RegExp(`\\b(\\d{1,2})\\s+(${maanden})\\.?(?:\\s+(\\d{4}))?\\b`, 'i'));
  if (m) { const r = kies(MAANDEN[m[2].toLowerCase()], +m[1], m[3] ? +m[3] : 0); if (r) return { datum: r, stuk: m[0] }; }
  m = t.match(/\b(\d{1,2})[-/](\d{1,2})\b(?![-/.]\d)/);
  if (m && +m[2] <= 12) { const r = kies(+m[2], +m[1], 0); if (r) return { datum: r, stuk: m[0] }; }
  const plusDagen = (n) => { const x = new Date(nu); x.setDate(x.getDate() + n); return iso(x.getFullYear(), x.getMonth() + 1, x.getDate()); };
  if (/\bovermorgen\b/i.test(t)) return { datum: plusDagen(2), stuk: 'overmorgen' };
  if (/\bmorgen\b/i.test(t)) return { datum: plusDagen(1), stuk: 'morgen' };
  m = t.match(/\b(volgende week\s+)?(maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag)\b/i);
  if (m) {
    const doel = DAGEN[m[2].toLowerCase()];
    const nuDag = ((nu.getDay() + 6) % 7) + 1;
    // Zonder 'volgende week': de eerstvolgende (vandaag telt mee). Met: die dag in de kalenderweek hierna.
    const n = m[1] ? (8 - nuDag) + (doel - 1) : (doel - nuDag + 7) % 7;
    return { datum: plusDagen(n), stuk: m[0] };
  }
  return null;
}

function zoekTijden(t) {
  const tijd = (u, m) => (+u <= 23 && +m <= 59 ? `${twee(+u)}:${twee(+m)}` : null);
  let m = t.match(/\b(\d{1,2})[:.](\d{2})\s*(?:uur\s*)?(?:-|–|tot|t\/m)\s*(\d{1,2})[:.](\d{2})\b/i);
  if (m) return { begin: tijd(m[1], m[2]), eind: tijd(m[3], m[4]) };
  m = t.match(/\b(\d{1,2})[:.](\d{2})\b/);
  if (m) return { begin: tijd(m[1], m[2]), eind: null };
  m = t.match(/\b(?:om|vanaf)\s+(\d{1,2})\s*uur\b/i);
  if (m) return { begin: tijd(m[1], '00'), eind: null };
  return { begin: null, eind: null };
}

function zoekPlek(regels) {
  for (const r of regels) {
    const m = r.match(/^\s*(?:locatie|adres|plaats|waar|plek)\s*:\s*(.+)$/i);
    if (m) return m[1].trim().slice(0, 120);
  }
  const r = regels.find((x) => PLEKWOORD.test(x) && x.length <= 80 && !/\d{1,2}[:.]\d{2}/.test(x));
  return r ? r.trim().replace(/[.,;]$/, '').slice(0, 120) : '';
}

const groot = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * @param {string} tekst  de gedeelde of geplakte tekst
 * @param {string} onderwerp  het onderwerp (bijv. van een mail), mag leeg
 * @param {Array} personen  [{id, naam, actief}]
 */
export function leesAfspraak(tekst, onderwerp, personen, nu = new Date()) {
  const alles = [onderwerp, tekst].filter(Boolean).join('\n');
  const regels = alles.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  const gevonden = zoekDatum(alles, nu);
  const zonderDatum = gevonden ? alles.replace(gevonden.stuk, ' ') : alles;
  const { begin, eind } = zoekTijden(zonderDatum);
  const wie = personen.filter((p) => p.actief && new RegExp(`(^|[^\\p{L}])${p.naam.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'iu').test(alles));

  let categorie = 'gewoon';
  const med = alles.match(MEDISCH);
  if (med) categorie = 'medisch';
  else if (SPELEN.test(alles)) categorie = 'spelen';
  else if (VISITE.test(alles)) categorie = 'visite';
  else if (BELANGRIJK.test(alles) && !begin) categorie = 'belangrijk';

  let titel = (onderwerp || '').replace(/^(re|fw|fwd|antw|doorst)\s*:\s*/i, '').trim();
  // Een algemeen onderwerp ('Bevestiging van uw afspraak') zegt minder dan het soort afspraak.
  if (med && /bevestig|herinner|afspraak|uitnodiging|reminder/i.test(titel)) titel = '';
  const bij = alles.match(/\bspelen\s+bij\s+(\p{Lu}[\p{L}-]+)/u);
  if (!titel && categorie === 'spelen') titel = `Spelen${wie.length === 1 ? ' ' + wie[0].naam : ''}${bij ? ' bij ' + bij[1] : ''}`;
  if (!titel && med) titel = groot(med[1].toLowerCase()) + (wie.length === 1 ? ' ' + wie[0].naam : '');
  if (!titel) titel = (regels.find((r) => r.length >= 3 && r.length <= 60 && !/^\d/.test(r)) || '').replace(/[.:]$/, '');

  return {
    titel: titel.slice(0, 80),
    datum: gevonden ? gevonden.datum : null,
    begin_tijd: begin, eind_tijd: eind,
    plek: zoekPlek(regels),
    categorie,
    personen: wie.map((p) => p.id),
    notitie: alles.slice(0, 4000)
  };
}
