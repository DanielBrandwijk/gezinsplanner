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

## Widget
- Haalt elk kwartier gegevens op en meteen na een wijziging. Om 18.00 uur komt morgen bovenaan.
- Gebruikt een eigen leessleutel (`gp_widget`): alleen vandaag en morgen, zonder plek, notitie, adres, telefoonnummer of achternaam.
- Elk gezinslid kan een telefoon loskoppelen in de widget-app. De database moet eerst `2026-12-31-widgetsleutel.sql` hebben, pas daarna de nieuwe APK.
- Rode regel bovenaan: wat nog geregeld moet worden, zoals 'Niemand haalt om 15.30 uur'.

## Reservekopie
- Elke nacht bewaart de database een kopie van alle plannergegevens, 30 dagen lang.
- Instellingen, Reservekopie downloaden: dezelfde kopie als bestand (`gp_reservekopie()`, alleen voor gezinsleden). Zet dat bestand nooit in deze map op GitHub.
- Terugzetten en de opzet van de database: `supabase/LEESMIJ.md`. Die map staat in `.gitignore` en blijft lokaal.

## Lokaal bekijken
`python -m http.server 8170 --directory gezinsplanner` vanuit de map Coderen, of de startconfiguratie `gezinsplanner`.

## Online zetten
`git push` naar GitHub; GitHub Pages zet het online.
