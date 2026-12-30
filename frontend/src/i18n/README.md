# Interface languages

English (default, reference), French, Spanish, German, Brazilian Portuguese.

- `messages/<locale>/<namespace>.ts`: one flat `camelCase` key per message. English defines the
  keys; `tsc` rejects a missing or extra key elsewhere, `tests/unit/i18n` checks the placeholders.
- `t("decks.title")`, `t("decks.deleted", { name })`, plural by the `count` parameter:
  `{ one: "{count} card", other: "{count} cards" }`.
- `rich("…", { link: (text) => <a>{text}</a> })` for a sentence that contains elements.
- `formatDate`, `formatNumber`, `formatList`, `compareText`: never a fixed tag given to `Intl`.
- One whole sentence per key. No sentence assembled from fragments, no word order or gender assumed.
- `node scripts/i18n-hardcoded.mjs [src/features/decks …]` lists text left in the code.
- The language is loaded before the application modules; changing it reloads the page. A label
  computed at module level is therefore safe.

## Never translated

Card, clan, discipline, sect, title and set names; official card text; the names Gurchon Hall,
Master of the Night, VDB, VEKN, Archon, TWD, krcg; user data; file formats and exports read by
other tools; URLs and `#/…` routes; `data-testid`; values sent to the API; console messages
(write those in English).

## Tone

Short, plain, sentence case. French: *vous*. Spanish: *tú*. German: *du*, lower case.
Portuguese: *você*. Quotes: “en”, « fr », «es», „de“, “pt”. In English and Brazilian text no
space before `:` `?` `!`.

## Glossary

| English | Français | Español | Deutsch | Português (BR) |
| --- | --- | --- | --- | --- |
| Home | Accueil | Inicio | Start | Início |
| Collection | Collection | Colección | Sammlung | Coleção |
| storage (place holding cards) | rangement | ubicación | Ablage | local de armazenamento |
| binder | classeur | carpeta | Ordner | fichário |
| copy / copies (of a card) | exemplaire | copia | Exemplar | cópia |
| owned / available | possédé / libre | en propiedad / disponible | im Besitz / verfügbar | possuída / disponível |
| proxy / proxies | proxy | proxy / proxies | Proxy / Proxies | proxy / proxies |
| set (expansion) | extension | expansión | Edition | expansão |
| printing | impression | impresión | Druck | impressão |
| crypt | crypte | cripta | Krypta | cripta |
| library | bibliothèque | biblioteca | Bibliothek | biblioteca |
| deck | deck | mazo | Deck | deck |
| decklist | liste | lista | Deckliste | lista |
| in preparation / complete (deck) | en préparation / complet | en preparación / completo | in Vorbereitung / vollständig | em preparação / completo |
| legal / legality | légal / légalité | legal / legalidad | legal / Legalität | legal / legalidade |
| banned | banni | prohibida | verboten | banida |
| game | partie | partida | Partie | partida |
| table / seat | table / position | mesa / posición | Tisch / Sitzplatz | mesa / posição |
| prey / predator | proie / prédateur | presa / depredador | Beute / Jäger | presa / predador |
| Game Win (GW) | Game Win (GW) | Game Win (GW) | Game Win (GW) | Game Win (GW) |
| victory point (VP) | point de victoire (VP) | punto de victoria (VP) | Siegpunkt (VP) | ponto de vitória (VP) |
| tournament / round / final | tournoi / ronde / finale | torneo / ronda / final | Turnier / Runde / Finale | torneio / rodada / final |
| standings | classement | clasificación | Rangliste | classificação |
| tournament report | compte-rendu | crónica | Turnierbericht | relatório |
| opponent | adversaire | oponente | Gegner | adversário |
| venue | lieu | lugar | Ort | local |
| address book (opponents, venues) | carnet | agenda | Adressbuch | agenda |
| statistics page (Bilan) | bilan | balance | Bilanz | balanço |
| loan / to lend / to borrow | prêt / prêter / emprunter | préstamo / prestar / tomar prestado | Leihe / verleihen / ausleihen | empréstimo / emprestar / pegar emprestado |
| lender / borrower | prêteur / emprunteur | prestamista / prestatario | Verleiher / Entleiher | quem emprestou / quem pegou |
| share link | lien de partage | enlace para compartir | Freigabelink | link de compartilhamento |
| sync / pending | synchronisation / en attente | sincronización / pendiente | Synchronisierung / ausstehend | sincronização / pendente |
| offline | hors ligne | sin conexión | offline | offline |
| device | appareil | dispositivo | Gerät | dispositivo |
| account / session | compte / session | cuenta / sesión | Konto / Sitzung | conta / sessão |
| sign in / sign out | se connecter / se déconnecter | iniciar sesión / cerrar sesión | anmelden / abmelden | entrar / sair |
| guided tour | tutoriel, tour guidé | visita guiada | Rundgang | tour guiado |
| assembly checklist | checklist d'assemblage | lista de montaje | Checkliste | checklist de montagem |
