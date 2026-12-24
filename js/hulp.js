// Kleine hulpjes voor alle schermen.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Datums als tekst 'jjjj-mm-dd', gerekend op het middaguur zodat zomertijd niet stoort.
const dt = (s) => new Date(s + 'T12:00');
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const vandaag = () => iso(new Date());
export const isDatum = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(dt(s));
export const plus = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
export const weekdag = (s) => ((dt(s).getDay() + 6) % 7) + 1; // 1 = maandag
export const maandagVan = (s) => plus(s, 1 - weekdag(s));
export const WEEKDAGEN = ['', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
export const dagNaam = (s) => dt(s).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
export const kortNaam = (s) => dt(s).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric' });
export const maandKort = (s) => dt(s).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
export function weeknr(s) {
  const d = dt(plus(s, 4 - weekdag(s)));
  const jan1 = new Date(d.getFullYear(), 0, 1, 12);
  return Math.floor((d - jan1) / 864e5 / 7) + 1;
}
export const tijd = (t) => (t ? t.slice(0, 5) : '');
export const groot = (s) => s.charAt(0).toUpperCase() + s.slice(1);

let klok;
export function meld(tekst, fout = false) {
  const el = document.getElementById('melding');
  el.textContent = tekst;
  el.classList.toggle('fout', fout);
  el.classList.add('zichtbaar');
  clearTimeout(klok);
  klok = setTimeout(() => el.classList.remove('zichtbaar'), fout ? 6000 : 3000);
}

// Eigen voorvoegsel: Leeshoek staat op hetzelfde adres.
export function lees(sleutel, anders = null) {
  try { return JSON.parse(localStorage.getItem('gezinsplanner.' + sleutel)) ?? anders; } catch (e) { return anders; }
}
export function bewaar(sleutel, waarde) {
  try {
    if (waarde === null) localStorage.removeItem('gezinsplanner.' + sleutel);
    else localStorage.setItem('gezinsplanner.' + sleutel, JSON.stringify(waarde));
  } catch (e) { /* opslag vol of uitgeschakeld */ }
}

// Foto of screenshot verkleinen tot een jpg die nog goed leesbaar is.
export async function verklein(bestand, max = 2000) {
  let beeld;
  try { beeld = await createImageBitmap(bestand); } catch (e) { throw new Error('Deze afbeelding kan niet worden geopend. Kies een foto of screenshot (jpg of png).'); }
  try {
    const f = Math.min(1, max / Math.max(beeld.width, beeld.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(beeld.width * f));
    c.height = Math.max(1, Math.round(beeld.height * f));
    c.getContext('2d').drawImage(beeld, 0, 0, c.width, c.height);
    const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    if (!b) throw new Error('Deze afbeelding kan niet worden verwerkt.');
    return b;
  } finally { beeld.close(); }
}

// Dicteren met de spraakherkenning van de telefoon. Zonder ondersteuning verschijnt er geen knop.
const Spraak = window.SpeechRecognition || window.webkitSpeechRecognition;
export const kanDicteren = !!Spraak;
let luister = null;
export function stopDicteren() { if (luister) luister.stop(); }
export function dicteer(knop, veld) {
  if (luister) { luister.stop(); return; }
  const r = new Spraak();
  r.lang = 'nl-NL';
  r.interimResults = true;
  r.continuous = false; // per zin; tik nog eens om verder te praten
  const begin = veld.value ? veld.value.replace(/\s*$/, veld.value.trim() ? ' ' : '') : '';
  const max = veld.maxLength > 0 ? veld.maxLength : 4000;
  let vast = '';
  const zet = (tekst) => { veld.value = (begin + tekst).slice(0, max); veld.dispatchEvent(new Event('input', { bubbles: true })); };
  r.onresult = (e) => {
    let tussen = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) vast += t; else tussen += t;
    }
    zet(vast + tussen);
  };
  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') meld('Geef de app toestemming om de microfoon te gebruiken.', true);
    else if (e.error !== 'no-speech' && e.error !== 'aborted') meld('Dicteren lukte niet. Probeer het nog eens.', true);
  };
  r.onend = () => {
    if (vast) zet(vast.charAt(0).toUpperCase() + vast.slice(1));
    luister = null;
    knop.classList.remove('aan');
    knop.setAttribute('aria-pressed', 'false');
    knop.setAttribute('aria-label', 'Inspreken');
  };
  luister = r;
  knop.classList.add('aan');
  knop.setAttribute('aria-pressed', 'true');
  knop.setAttribute('aria-label', 'Stoppen met inspreken');
  try { r.start(); } catch (e) { luister = null; knop.classList.remove('aan'); meld('Dicteren lukte niet.', true); }
}
