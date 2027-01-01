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

## The user's choice

- `components/LocaleSelect` (`data-testid="locale-select"`): Account page (queued as
  `account.set_locale`), sign-in screen and public pages (device only).
- `features/language/accountLocale.ts`: the account's language wins over the device's, at sign-in
  and at start-up, unless a choice is still queued; it never reloads under an entry.
- `switchLocale` (`load.ts`) returns `false` when the device refuses storage.

## Server refusals

`refusal.ts`: `translateRefusal({ reason | code, params, causes, message })` uses
`errors.<camelCase of the code>` when it exists, else the server's English message. Codes and params
are in `contracts/error-codes.json`; a message may only use the declared params
(`tests/unit/i18n/errorCodes.test.ts`, which lists the codes still without a message). Plural forms
are picked by `count`, else by the only `…_count` param. Enumerated params (`tier`, `format`,
`kind`, `scope`) and `…_on` / `…_at` dates are formatted there.

A 422 raised by Pydantic (length, pattern, email address) has no code. On the account forms,
`features/auth/accountRefusal.ts` shows the rule of the refused field instead. Elsewhere the
English sentence is displayed.

## Installed application

`manifestLocales.ts` gives the manifest `name_localized` and `description_localized`, from
`common.appTitle` and `common.appDescription`. The browser picks the text in its own language,
not in the one chosen in the application; those without support show the English text.

Decisions: [`docs/lots/21-langues/decisions.md`](../../../docs/lots/21-langues/decisions.md).

## Never translated

Card, clan, discipline, sect, title and set names; official card text; the names Gurchon Hall,
Master of the Night, VDB, VEKN, Archon, TWD, krcg; user data; file formats and exports read by
other tools; URLs and `#/…` routes; `data-testid`; values sent to the API; console messages
(write those in English).

## Tone

Short, plain, sentence case. French: *vous*. Spanish: *tú*. German: *du*, lower case.
Portuguese: *você*. Quotes: “en”, « fr », «es», „de“, “pt”. In English and Brazilian text no
space before `:` `?` `!`.

“Player” is a neutral “person” in the languages that mark gender, singular and plural: *personne*,
*persona*, *Person*, *pessoa*. The same goes for every word that names a person (organiser,
finalist, username, owner…): name the function, the event or the thing instead. No “(s)” endings: use plural forms. `tests/unit/i18n/catalogs.test.ts` checks both.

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
| pool | réserve | reserva sanguínea | Pool | recurso |
| trifle | triviale | nimiedad | Trifle | trivial |
| basic / superior (discipline) | de base / supérieure | básica / superior | Basis / superior | básica / superior |
| vote / votes | voix | voto / votos | Stimme / Votes | voto / votos |
| advanced (vampire) | vampire avancé | vampiro avanzado | Advanced | vampiro avançado |
| deck | deck | mazo | Deck | deck |
| decklist | liste | lista | Deckliste | lista |
| in preparation / complete (deck) | en préparation / complet | en preparación / completo | in Vorbereitung / vollständig | em preparação / completo |
| legal / legality | légal / légalité | legal / legalidad | legal / Legalität | legal / legalidade |
| banned | banni | prohibida | verboten | banida |
| game | partie | partida | Partie | partida |
| table / seat | table / siège | mesa / posición | Tisch / Sitzplatz | mesa / posição |
| prey / predator | proie / prédateur | presa / depredador | Beute / Jäger | presa / predador |
| grand-prey / grand-predator | grande proie / grand prédateur | gran presa / gran depredador | Großbeute / Großjäger | grande presa / grande predador |
| Game Win (GW) | Game Win (GW) | Game Win (GW) | Game Win (GW) | Game Win (GW) |
| victory point (VP) | point de victoire (VP) | punto de victoria (VP) | Siegpunkt (VP) | ponto de vitória (VP) |
| tournament / round / final | tournoi / ronde / finale | torneo / ronda / final | Turnier / Runde / Finale | torneio / rodada / final |
| single deck / multi-deck | mono-deck / multi-deck | mazo único / multimazo | Ein-Deck / Multi-Deck | deck único / multideck |
| standings | classement | clasificación | Platzierung | classificação |
| tournament report | compte-rendu | crónica | Turnierbericht | relatório |
| player | personne | persona | Person | pessoa |
| opponent | adversaire, personne | oponente, persona | gegnerische Person | oponente, pessoa |
| author (label) | liste de, écrit par | lista de, escrita por | Liste von, verfasst von | lista de, escrito por |
| venue | lieu | lugar | Ort | local |
| address book (opponents, venues) | carnet | agenda | Adressbuch | agenda |
| statistics page (Bilan) | bilan | balance | Bilanz | balanço |
| loan / to lend / to borrow | prêt / prêter / emprunter | préstamo / prestar / tomar prestado | Leihe / verleihen / ausleihen | empréstimo / emprestar / pegar emprestado |
| lender / borrower | qui prête / qui emprunte | quien presta / quien toma prestado | wer verleiht / wer ausleiht | quem emprestou / quem pegou |
| username | identifiant | nombre de cuenta | Kontoname | nome de conta |
| organiser (tournament) | organisation | organización | Turnierleitung | organização |
| finalist (badge) | finale jouée | final jugada | Finale gespielt | final jogada |
| administrator (badge) | administration | administración | Administration | administração |
| share link | lien de partage | enlace para compartir | Freigabelink | link de compartilhamento |
| sync / pending | synchronisation / en attente | sincronización / pendiente | Synchronisierung / ausstehend | sincronização / pendente |
| offline | hors ligne | sin conexión | offline | offline |
| device | appareil | dispositivo | Gerät | dispositivo |
| account / session | compte / session | cuenta / sesión | Konto / Sitzung | conta / sessão |
| sign in / sign out | se connecter / se déconnecter | iniciar sesión / cerrar sesión | anmelden / abmelden | entrar / sair |
| guided tour | tutoriel, tour guidé | visita guiada | Rundgang | tour guiado |
| assembly checklist | checklist d'assemblage | lista de montaje | Checkliste | checklist de montagem |
