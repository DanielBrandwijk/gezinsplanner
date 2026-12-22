# Gezinsplanner

Wie brengt, wie haalt, wie doet de overblijf en wat we eten. Gewone HTML/CSS/JS op GitHub Pages, met Supabase voor inloggen en gegevens.

## Onderdelen
- `index.html`, `styles.css`, `js/`: de app (Dag, Week, Vast, Instellingen).
- `config.js`: openbaar adres en openbare sleutel van Supabase. De beveiliging zit in de database.
- `sw.js`: offline openen. Nieuw bestand? Voeg het toe aan `BESTANDEN` en verhoog `CACHE`.
- `ontwerp/`: ontwerp en gezinsgegevens. Staat in `.gitignore` en gaat nooit naar GitHub.

## Database
Supabase-project van Marathontracker en Leeshoek, tabellen met voorvoegsel `gp_`.
- Toegang: alleen accounts in `gezin.leden` (Row Level Security).
- `gp_overzicht(van, tot)`: rekent vaste week, uitzonderingen en werkdagen uit. App, keukenscherm en widget gebruiken alle drie deze functie.
- `gp_agenda(van, tot)`: alle keren van de afspraken, met aanpassingen per keer (brengen, halen, plek, gaat niet door); slaat schoolvakanties over als dat zo is ingesteld.
- `gp_zet_vast(...)`: wijzigt de vaste week vanaf een datum in één keer.
- `gp_vrij`: schoolvakanties en vrije dagen; dan geen brengen, halen of overblijf.

## Lokaal bekijken
`python -m http.server 8170 --directory gezinsplanner` vanuit de map Coderen, of de startconfiguratie `gezinsplanner`.

## Online zetten
`git push` naar GitHub; GitHub Pages zet het online.
