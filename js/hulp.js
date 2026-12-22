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
