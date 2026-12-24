// Maakt van een ingesproken zin een voorstel voor een afspraak. Alles gebeurt op de telefoon, met vaste patronen.
// Werkwijze: elk herkend stuk (dag, tijd, brengen, plek…) gaat uit de zin; wat overblijft is de titel.
import { MAANDEN, DAGEN, MEDISCH, BELANGRIJK, SPELEN, VISITE } from './lezen.js';

const GETALLEN = { een: 1, 'één': 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9, tien: 10, elf: 11, twaalf: 12, dertien: 13, veertien: 14, vijftien: 15, zestien: 16, zeventien: 17, achttien: 18, negentien: 19, twintig: 20, dertig: 30, veertig: 40, vijfenveertig: 45 };
const getal = (s) => (/^\d+$/.test(s) ? +s : GETALLEN[s.toLowerCase()]);
const langEerst = (lijst) => [...lijst].sort((a, b) => b.length - a.length).join('|');
const G = '\\d{1,2}|' + langEerst(Object.keys(GETALLEN));
const G2 = '\\d{1,2}|' + langEerst(Object.keys(GETALLEN).filter((g) => GETALLEN[g] !== 1));
const MND = langEerst(Object.keys(MAANDEN));
const DAG = Object.keys(DAGEN).join('|');
// Een tijd na 'om', 'van' of 'tot' mag kaal zijn ('om 3'); zonder zo'n woord moet het echt op een tijd lijken.
const T = `\\d{1,2}[:.]\\d{2}(?:\\s*uur)?|(?:${G})\\s+uur\\s+\\d{2}|(?:(?:${G}|kwart)\\s+(?:minuten\\s+)?(?:voor|over)\\s+)?(?:half\\s+)?(?:${G})(?:\\s*uur)?`;
const T_LOS = `\\d{1,2}[:.]\\d{2}(?:\\s*uur)?|(?:${G})\\s+uur\\s+\\d{2}|(?:(?:${G}|kwart)\\s+(?:minuten\\s+)?(?:voor|over)\\s+(?:half\\s+)?|half\\s+)(?:${G})(?:\\s*uur)?|(?:${G2})\\s*uur`;

const heel = (bron, vlag = 'iu') => new RegExp(`(?<![\\p{L}\\d])(?:${bron})(?![\\p{L}\\d])`, vlag);
const twee = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${twee(d.getMonth() + 1)}-${twee(d.getDate())}`;
const groot = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const metEn = (n) => (n.length > 1 ? n.slice(0, -1).join(', ') + ' en ' + n[n.length - 1] : n[0] || '');
const veilig = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Namen klinken soms hetzelfde maar worden anders geschreven (h op het eind, y of i, d of t).
const klank = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/h$/, '').replace(/y/g, 'i').replace(/z/g, 's').replace(/d$/, 't').replace(/(.)\1+/g, '$1');

// Minuten na middernacht, op de klok van twaalf; het dagdeel komt later.
function klok(s) {
  s = s.toLowerCase().replace(/minuten\s+/, '').trim();
  let m = s.match(/^(\d{1,2})[:.](\d{2})/) || s.match(/^(\S+)\s+uur\s+(\d{2})$/);
  if (m) { const u = getal(m[1]); return u <= 23 && +m[2] <= 59 ? u * 60 + +m[2] : null; }
  m = s.match(/^(?:(\S+)\s+(voor|over)\s+)?(half\s+)?(\S+?)(?:\s*uur)?$/);
  if (!m) return null;
  let min = getal(m[4]) * 60 - (m[3] ? 30 : 0);
  if (m[1]) { const x = m[1] === 'kwart' ? 15 : getal(m[1]); min += m[2] === 'voor' ? -x : x; }
  return min >= 0 && min < 24 * 60 ? min : null;
}
function opDag(min, dagdeel) {
  if (min === null) return null;
  const halve = 12 * 60;
  if (min >= halve || dagdeel === 'ochtend') return min;
  // Zonder dagdeel: vóór zeven uur bedoelt niemand de nacht, dus dan is het middag.
  const grens = dagdeel === 'avond' ? 12 : 7;
  return min < grens * 60 ? min + halve : min;
}
const alsTijd = (min) => (min === null || min >= 24 * 60 ? null : `${twee(Math.floor(min / 60))}:${twee(min % 60)}`);

/**
 * @param {string} zin
 * @param {{personen: Array, ikId?: string, basis?: string, nu?: Date}} o  basis = dag waarop de planner openstond
 */
export function leesDictaat(zin, { personen, ikId = null, basis = null, nu = new Date() }) {
  let t = ' ' + zin.replace(/\s+/g, ' ').trim() + ' ';
  const pak = (bron, vlag) => {
    const m = t.match(bron instanceof RegExp ? bron : heel(bron, vlag));
    if (m) t = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ');
    return m;
  };
  const actief = personen.filter((p) => p.actief);
  const leden = actief.filter((p) => p.soort === 'kind' || p.soort === 'ouder');

  // Namen gelijk trekken met hoe ze in de planner staan.
  t = t.replace(/[\p{L}]+/gu, (w) => { const p = w.length > 2 && leden.find((x) => klank(x.naam) === klank(w)); return p ? p.naam : w; });

  let notitie = null;
  let m = pak(/[,.]?\s*(?<![\p{L}])notitie\s*:?\s+(.+)$/iu);
  if (m) notitie = groot(m[1].trim());

  pak('(?:kun je |wil je )?(?:maak|zet|plan|voeg)(?: er)?(?: even)?(?: een)?(?: nieuwe)?(?: afspraak)?(?: (?:in de agenda|in de planner|toe))?(?: dat)?|nieuwe afspraak|afspraak maken');
  pak('in de (?:agenda|planner)');
  const idee = !!pak('misschien|(?:het is )?(?:nog )?(?:maar )?een idee');

  // Herhaling
  let herhaling = 'geen';
  if (pak('om de (?:week|twee weken|2 weken|veertien dagen|14 dagen)|(?:elke|iedere) (?:twee|2) weken|tweewekelijks')) herhaling = '2weken';
  else if (pak('(?:elke|iedere) week|wekelijks')) herhaling = 'week';
  else if (pak('(?:elke|iedere) maand|maandelijks')) herhaling = 'maand';
  else if (pak('(?:elk|ieder) jaar|jaarlijks')) herhaling = 'jaar';
  else if ((m = t.match(heel(`(?:elke|iedere) (${DAG})`)))) { herhaling = 'week'; t = t.replace(m[0], m[1]); }

  // Dagdeel: 'vrijdagmiddag', 'morgen avond', "'s avonds", 'vanavond'
  let dagdeel = null;
  const deel = (s) => (/avond|nacht/i.test(s) ? 'avond' : /middag/i.test(s) ? 'middag' : 'ochtend');
  t = t.replace(new RegExp(`(?<![\\p{L}])(${DAG}|overmorgen|morgen) ?(ochtend|morgen|middag|avond)(?![\\p{L}])`, 'iu'), (_, d, x) => { dagdeel = deel(x); return d; });
  if ((m = pak(/['’]?(?<![\p{L}])s (morgens|ochtends|middags|avonds)(?![\p{L}])/iu))) dagdeel = deel(m[1]);
  let vandaag = false;
  if ((m = pak('van(?:ochtend|morgen|middag|avond)'))) { dagdeel = deel(m[0]); vandaag = true; }
  if ((m = pak('in de (?:ochtend|middag|avond)'))) dagdeel = deel(m[0]);
  if (!dagdeel && /avond|uit eten|bioscoop|concert/i.test(t)) dagdeel = 'avond';

  // Datum
  const dag0 = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate(), 12);
  const over = (n) => { const d = new Date(dag0); d.setDate(d.getDate() + n); return iso(d); };
  const nuDag = ((nu.getDay() + 6) % 7) + 1;
  const opMaand = (d, mnd, j) => {
    for (const jaar of j ? [+j] : [nu.getFullYear(), nu.getFullYear() + 1]) {
      const x = new Date(jaar, mnd - 1, d, 12);
      if (x.getMonth() === mnd - 1 && (j || iso(x) >= iso(dag0))) return iso(x);
    }
    return null;
  };
  const maandNr = (s) => MAANDEN[s.toLowerCase()];
  const naar = (d) => (d - nuDag + 7) % 7;
  let datum = null; let tot = null; let herhaal_tot = null;
  if (herhaling !== 'geen' && (m = pak(`tot(?: en met)? (${G})(?:e|de|ste)? (${MND})(?: (\\d{4}))?`))) herhaal_tot = opMaand(getal(m[1]), maandNr(m[2]), m[3]);
  // Meerdere dagen: 'van 3 tot 5 januari', 'van vrijdag tot en met zondag'
  if ((m = pak(`(?:van )?(${G})(?: (${MND}))? (?:tot en met|tot|t/m) (${G}) (${MND})(?: (\\d{4}))?`))) {
    datum = opMaand(getal(m[1]), maandNr(m[2] || m[4]), m[5]); tot = opMaand(getal(m[3]), maandNr(m[4]), m[5]);
  } else if ((m = pak(`(?:van )?(volgende week )?(${DAG}) (?:tot en met|tot|t/m) (${DAG})`))) {
    const a = DAGEN[m[2].toLowerCase()]; const n = m[1] ? 7 - nuDag + a : naar(a);
    datum = over(n); tot = over(n + ((DAGEN[m[3].toLowerCase()] - a + 7) % 7));
  } else if ((m = pak(`(?:op )?(?:(?:${DAG}) )?(?:de )?(${G})(?:e|de|ste)? (${MND})(?: (\\d{4}))?`))) {
    datum = opMaand(getal(m[1]), maandNr(m[2]), m[3]);
  } else if ((m = pak(`(?:op )?(?:(?:${DAG}) )?(\\d{1,2})[-/](\\d{1,2})(?:[-/](\\d{4}))?`)) && +m[2] <= 12) {
    datum = opMaand(+m[1], +m[2], m[3]);
  } else if ((m = pak(`(?:op |(?:${DAG}) )(?:de )?(\\d{1,2})(?:e|de|ste)|de (\\d{1,2})(?:e|de|ste)(?= om| van| naar|\\s*$)`))) {
    for (let i = 0; i < 62 && !datum; i++) if (+over(i).slice(8) === +(m[1] || m[2])) datum = over(i);
  } else if ((m = pak(`(?:op )?(${DAG}) over (${G}) (?:week|weken)`))) {
    datum = over(naar(DAGEN[m[1].toLowerCase()]) + 7 * getal(m[2]));
  } else if ((m = pak(`over (${G}) (dag|dagen|week|weken|maand|maanden)`))) {
    const n = getal(m[1]);
    if (/^maand/i.test(m[2])) { const x = new Date(dag0); x.setMonth(x.getMonth() + n); datum = iso(x); } else datum = over(/^w/i.test(m[2]) ? n * 7 : n);
  } else if ((m = pak(`(?:op )?(?:volgende week (?:op )?(${DAG})|(${DAG}) volgende week)`))) {
    datum = over(7 - nuDag + DAGEN[(m[1] || m[2]).toLowerCase()]);
  } else if (pak('overmorgen')) datum = over(2);
  else if (pak('morgen')) datum = over(1);
  else if (pak('vandaag')) datum = over(0);
  else if ((m = pak(`(?:op )?(?:(volgende|aanstaande|komende|deze) )?(${DAG})`))) {
    let n = naar(DAGEN[m[2].toLowerCase()]);
    // 'Volgende vrijdag' vlak voor vrijdag betekent die van een week later.
    if (/volgende/i.test(m[1] || '') && n <= 2) n += 7;
    datum = over(n);
  } else if (pak('volgende week')) datum = over(7);
  if (!datum && vandaag) datum = over(0);

  // Tijden
  let duur = null;
  if ((m = pak(`(?:(?:het )?duurt |gedurende )(?:ongeveer )?(anderhalf uur|een half uur|half uur|(?:${G}) uur|(?:een )?kwartier|(?:${G}) minuten|drie kwartier)(?: lang)?|(anderhalf uur|een half uur|(?:${G}) uur|(?:${G}) minuten|drie kwartier) lang`))) {
    const s = (m[1] || m[2]).toLowerCase();
    duur = /anderhalf/.test(s) ? 90 : /half/.test(s) ? 30 : /drie kwartier/.test(s) ? 45 : /kwartier/.test(s) ? 15 : getal(s.split(' ')[0]) * (/uur/.test(s) ? 60 : 1);
  }
  let vertrek = null; let begin = null; let eind = null;
  if ((m = pak(`(?:(?:we |ik |wij )?(?:moeten |moet |gaan |ga )?)(?:weg|vertrek|vertrekken|weggaan) om (${T})|om (${T}) (?:weg|vertrekken|weggaan)`))) vertrek = opDag(klok(m[1] || m[2]), dagdeel);
  if ((m = pak(`(?:van |vanaf |om |tussen )?(${T}) ?(?:tot|en|-|–|t/m) ?(${T_LOS})`) || pak(`(?:van |vanaf |tussen )(${T}) ?(?:tot|en|-|–) ?(${T})`))) {
    begin = opDag(klok(m[1]), dagdeel); eind = opDag(klok(m[2]), dagdeel);
  } else {
    if ((m = pak(`tot (?:ongeveer )?(${T})`))) eind = opDag(klok(m[1]), dagdeel);
    if ((m = pak(`(?:om|vanaf|rond|van)(?: ongeveer)? (${T})`) || pak(T_LOS))) begin = opDag(klok(m[1] || m[0]), dagdeel);
  }
  if (begin !== null && eind !== null && eind <= begin) eind = eind + 720 < 1440 && eind + 720 > begin ? eind + 720 : null;
  if (begin !== null && eind === null && duur) eind = begin + duur;

  // Brengen en halen, alleen als er een kind in de zin zit
  const kindNamen = leden.filter((p) => p.soort === 'kind').map((p) => veilig(p.naam));
  const kindErin = (kindNamen.length && heel(kindNamen.join('|')).test(t)) || heel('de kinderen|kinderen').test(t);
  const rijders = actief.filter((p) => p.soort !== 'kind');
  const samen = actief.find((p) => p.soort === 'samen');
  const ouders = leden.filter((p) => p.soort === 'ouder');
  let brengt_id = null; let haalt_id = null;
  if (kindErin && rijders.length) {
    const N = langEerst(rijders.map((p) => veilig(p.naam)));
    const WIE = `(?:${N}|ik)(?: en (?:${N}|ik))?|wij|we`;
    const zoek = (s) => {
      if (/^(wij|we)$/i.test(s)) return samen ? samen.id : null;
      const heelNaam = rijders.find((p) => p.naam.toLowerCase() === s.toLowerCase());
      if (heelNaam) return heelNaam.id;
      const los = s.split(/ en /i).map((x) => (/^ik$/i.test(x) ? ikId : (rijders.find((p) => p.naam.toLowerCase() === x.toLowerCase()) || {}).id));
      return los.length > 1 && samen && los.every((id) => ouders.some((o) => o.id === id)) ? samen.id : los[0] || null;
    };
    const B = 'brengt|breng|brengen'; const H = 'haalt|haal|halen';
    const NA = '(?: (?:haar|hem|ze|hen))?(?: weer)?(?: op| weg)?';
    if ((m = pak(`(?:en )?(?:(${WIE}) (?:(?:${B}) en (?:${H})|(?:${H}) en (?:${B}))|(?:(?:${B}) en (?:${H})|(?:${H}) en (?:${B})) (${WIE}))${NA}`))) brengt_id = haalt_id = zoek(m[1] || m[2]);
    else {
      if ((m = pak(`(?:en )?(?:(${WIE}) (?:${B})|(?:${B}) (${WIE}))${NA}`))) brengt_id = zoek(m[1] || m[2]);
      if ((m = pak(`(?:en )?(?:(${WIE}) (?:${H})|(?:${H}) (${WIE}))${NA}`))) haalt_id = zoek(m[1] || m[2]);
    }
  }

  // Meenemen
  let meenemen = null;
  m = pak(/[,.]?\s*(?<![\p{L}])(?:en )?(?:(?:we|ik|wij|hij|zij|ze) )?(?:neemt|neem|nemen|moeten|moet) (?:(?:we|ik|wij|hij|zij|ze) )?([^,.]+?) mee(?:nemen)?(?![\p{L}])/iu)
    || pak(/[,.]?\s*(?<![\p{L}])(?:en )?meenemen:? (.+)$/iu) || pak(/[,.]\s*([^,.]+?) meenemen(?![\p{L}])/iu);
  if (m) meenemen = m[1].replace(/^(?:een|de|het|haar|zijn|hun) /i, '').replace(/[\s.,]+$/, '').slice(0, 300) || null;

  // Soort
  const med = t.match(MEDISCH);
  let categorie = 'gewoon';
  if (med) categorie = 'medisch';
  else if (SPELEN.test(t)) categorie = 'spelen';
  else if (VISITE.test(t)) categorie = 'visite';
  else if (BELANGRIJK.test(t) && begin === null) categorie = 'belangrijk';
  if (herhaling === 'geen' && /(?<![\p{L}])(verjaardag|jarig)(?![\p{L}])/iu.test(t) && begin === null && !tot) herhaling = 'jaar';

  // Wie
  let wie = leden.filter((p) => heel(veilig(p.naam)).test(t));
  let genoemd = wie.slice();
  // 'Uit eten met …' (de andere ouder): dan ga je zelf ook mee.
  if (wie.length === 1 && wie[0].soort === 'ouder' && wie[0].id !== ikId && heel('met ' + veilig(wie[0].naam)).test(t)) {
    wie = leden.filter((p) => p.id === ikId || p.id === wie[0].id); genoemd = [];
  }
  if (pak('(?:met )?(?:het |ons )?hele gezin|(?:wij |we )?allemaal|met (?:z\'n|zijn) allen')) wie = leden;
  else if (pak('(?:met )?(?:de|onze) kinderen')) wie = [...new Set([...wie, ...leden.filter((p) => p.soort === 'kind')])];
  if (heel('ik|mij|mijn').test(t) && !wie.length) wie = leden.filter((p) => p.id === ikId);
  else if (heel('wij|we').test(t) && !wie.length) wie = leden;

  // Plek
  let plek = '';
  const maandOfDag = heel(`${MND}|${DAG}`);
  if ((m = pak(/[,.]?\s*(?<![\p{L}])(?:op )?(?:het )?(?:adres|locatie|plek)(?: is)?:? ([^,.]+)/iu))) plek = m[1];
  else if ((m = pak(/(?<![\p{L}])(?:[Oo]p|[Ii]n|[Aa]an) (?:de |het )?(\p{Lu}[\p{L}-]*(?: \p{Lu}[\p{L}-]*)* \d+ ?[a-z]?)(?![\p{L}\d])/u))) plek = m[1];
  else if ((m = pak(/(?<![\p{L}])(?:in|bij|op) (?:de |het |een )?([\p{L}-]*(?:zwembad|sporthal|sportzaal|gymzaal|bibliotheek|buurthuis|kerk|speeltuin|park|theater|bioscoop|school))(?![\p{L}])/iu))) plek = m[1];
  else {
    m = t.match(/(?<![\p{L}])[Ii]n (\p{Lu}[\p{L}'-]+(?: aan den? \p{Lu}[\p{L}-]+)?)(?![\p{L}])/u);
    if (m && !maandOfDag.test(m[1]) && !leden.some((p) => p.naam === m[1])) { pak(new RegExp(veilig(m[0]), 'u')); plek = m[1]; }
  }
  plek = groot(plek.trim()).slice(0, 120);

  // Titel: wat er overblijft, met de naam achteraan ('Zwemles Kind')
  const WEG = 'maar|even|voor|en|op|om|van|met|naar|in|de|het|is|zijn|heeft|hebben|hebt|heb|moet|moeten|gaat|gaan|ga|dan|tot|een|er|ik|we|wij|hij|zij|ze|dat|ook|weer|nog|uur|bij|toe|hem|haar|mij|mijn|onze|al';
  const komt = categorie === 'spelen' && heel('komt|komen').test(t);
  let rest = t;
  if (genoemd.length) {
    const N = langEerst(genoemd.map((p) => veilig(p.naam)));
    rest = rest.replace(heel(`(?:(?:van|voor|met) )?(?:${N})(?:(?:, | en )(?:${N}))*`, 'giu'), ' ');
  }
  const schoon = (s) => {
    s = s.replace(/\s+([,.!?])/g, '$1').replace(/\s+/g, ' ');
    let oud;
    do { oud = s; s = s.replace(/^[\s,.!?:;-]+|[\s,.!?:;-]+$/g, '').replace(new RegExp(`^(?:${WEG})(?![\\p{L}])`, 'iu'), '').replace(new RegExp(`(?<![\\p{L}])(?:${WEG})$`, 'iu'), ''); } while (s !== oud);
    return s;
  };
  // 'bij … eten' wordt 'eten bij …'
  rest = rest.replace(/(?<![\p{L}])bij ([^,.]+?) (eten|logeren|spelen|slapen)[\s.]*$/iu, '$2 bij $1');
  rest = schoon(rest).replace(/^afspraak (?:bij|voor) (?:de |het )?/i, '');
  const namen = metEn(genoemd.map((p) => p.naam));
  const kinderen = wie.filter((p) => p.soort === 'kind');
  let titel;
  if (komt) {
    const gast = (t.match(/\p{Lu}[\p{L}-]+/gu) || []).find((w) => !leden.some((p) => p.naam === w) && !heel(WEG + '|komt|komen|spelen').test(w));
    titel = `${gast || 'Vriendje'} komt spelen${kinderen.length ? ' bij ' + metEn(kinderen.map((p) => p.naam)) : ''}`;
    if (!plek) plek = 'Thuis';
  } else {
    titel = groot(rest);
    if (namen && genoemd.length <= 2) titel = !titel ? '' : / bij /i.test(titel) ? titel.replace(/ bij /i, ` ${namen} bij `) : `${titel} ${namen}`;
    if (categorie === 'visite' && !plek && heel('komt|komen').test(t)) plek = 'Thuis';
  }
  const bij = categorie === 'spelen' && !komt ? (titel.match(/ bij ([\p{L}-]+)/iu) || [])[1] : null;
  if (bij) titel = titel.replace(` bij ${bij}`, ` bij ${groot(bij)}`);
  if (bij && !plek) plek = 'Bij ' + groot(bij);

  const dagen = datum && tot ? Math.round((new Date(tot + 'T12:00') - new Date(datum + 'T12:00')) / 864e5) + 1 : 1;
  const v = {
    titel: titel.slice(0, 80), categorie,
    datum: datum || basis || over(0), dagen: dagen > 1 && dagen <= 60 ? dagen : 1,
    begin_tijd: alsTijd(begin), eind_tijd: alsTijd(eind), vertrek: alsTijd(vertrek),
    plek, herhaling, herhaal_tot, brengt_id, haalt_id, meenemen, notitie,
    idee: idee && herhaling === 'geen', personen: wie.map((p) => p.id)
  };
  return { voorstel: v, vriend: bij, mist: [!datum && 'dag', begin === null && categorie !== 'belangrijk' && 'tijd', !v.titel && 'wat het is'].filter(Boolean) };
}
