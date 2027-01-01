# v3 roadmap — Opening up to the community and internationalisation

> Status: steering, in preparation; first arbitrations on 2026-12-17 (V23), Lots 15 and 19 resumed in parallel on 2026-12-19 (V24), delivery in v2.6.0 decided on 2026-12-28 (V25) and in production on 2026-12-30, Lot 15b confirmed in v3 the same day (V26), the rest of the scope to be arbitrated
> Lot: v3 — Lots 15, 15b and 19, comments, conditional Archon; takes up points 20, 21, 23, 26 and 28 of v2
> See also: [roadmap](roadmap.md), [roadmap-v2.md](roadmap-v2.md), [architectural vision of the ecosystem](reference/vision-architecturale-ecosysteme.md), [modular split proposal](reference/proposition-decoupage-modulaire-et-microservices.md), [Lot 19 plan — user help](lots/19-aide-utilisateur/plan.md), [first thoughts on help](lots/a-venir/aide-plan.md), [Archon brief](lots/a-venir/brief-archon.md)

## Steering summary

v3 is envisaged as a version that opens up to a wider audience in the
VTES community. This roadmap gathers the proposed work streams; it does not
yet constitute a list of committed lots. The scope, priorities, languages,
calendar and release criteria remain to be arbitrated.

Work streams of v3:

- **Internationalisation (i18n)**: the interface is today in French;
  only the card names and texts, which come from the krcg catalogue, are in English. Prepare the i18n foundations and translate the priority journeys.
  The languages to deliver remain to be chosen; English is a candidate to be confirmed.
  i18n covers the interface, regional formats, help, tutorials and
  documentation, while preserving offline-first.
- **User experience**: improve onboarding, navigation,
  accessibility, empty states and main journeys, based on tests
  with players who do not know the application yet.
- **Home screen and suggestions**: Lot 15, the home screen redesign, moved to v3
  (V23), then was resumed on 2026-12-19 with Lot 19, for the home screen and
  onboarding (V24), and delivered with the help and tutorials in v2.6.0 on
  2026-12-30 (V25).
  Lot 15b, decklist suggestions and inventory of a deck (issue #49), also
  moves to v3, after the PostgreSQL migration.
- **Data reliability**: migration of the back end from SQLite to PostgreSQL,
  to lift the constraints of SQLite described in §5, along with tests of
  migration, backups, restore, monitoring and validation of
  concurrency and synchronisation.
- **Dedicated domain**: `gurchon-hall.org` (V19), one subdomain per service
  (V23), and the change of origin of the installed PWA that it entails.
- **Documentation**: standalone web help centre (Lot 19, V23), versioned
  publication and mandatory optimisation/reduction of the current format. Plan for
  the organisation of content by language and the access rules for private
  documents.
- **Shared identity, delayed (V23)**: the external Identity service and SSO
  leave the path of v3.0.0, which keeps the session cookie authentication
  of Lot 6. The framing of §6 remains for when they come back.
- **Data protection and GDPR**: map the personal data
  held, the free-text fields likely to receive sensitive data,
  third-party data in public reports, purposes, legal
  bases, retention periods, rights and security rules.
- **Comments on shared links**: comments first on
  reports, then on decklists; permissions, displayed identity,
  attachment to versions, moderation, deletion, notifications and life
  cycle to be detailed. A version of a report locks the comments
  that precede it.
- **Archon**: conditional integration. The developer access required for the API
  remains to be confirmed; use cases and feasibility must be validated
  before including it in the committed scope.

The proposed order, detailed in §11, is: scoping and audit, home screen
redesign (Lot 15), logical modularisation, PostgreSQL, decklist
suggestions and inventory of a deck (Lot 15b), dedicated domain and
subdomains, i18n foundations, GDPR scoping and privacy of shares,
translation and usability improvement, help centre (Lot 19), comments, then
Archon if its prerequisites are met; Identity and SSO come after, at a
date not set. Work may be carried out in parallel after clarifying
its dependencies.

v3 must not impose three applications or three business microservices:
the favoured path remains a modular monolith. Offline-first
operation is an achievement to be preserved.

## Decisions of v3

The decisions of v3 follow the numbering of those of v2
([roadmap-v2.md](roadmap-v2.md), V1 to V21).

### Decision of 2026-12-17

**V23. First arbitrations of v3**, on a decision of the user, after a
review of this roadmap:

1. **Lots 15 and 15b move to v3**, Lot 15b after the PostgreSQL
   migration (step 3 of §11), so that its Alembic revisions are written
   directly for PostgreSQL. They go back on
   points 1 and 2 of V21: v2 ends with, in order, Lot 14b and
   Lot 16. The branch `feat/accueil-guide` stays as it is until Lot 15
   is resumed. Lot 15b keeps its content (V17, V18) and still closes
   issue #49; until it, every deck draws from “Unsorted” (V18).
2. **Lot 19 belongs to v3.** Its plan
   ([lots/19-aide-utilisateur/plan.md](lots/19-aide-utilisateur/plan.md))
   takes up point 28 of v2 (help centre and dedicated domain, V19).
3. **SSO is delayed.** The separate Identity service and SSO leave the
   path of v3.0.0; the session cookie authentication of Lot 6
   stays in place. Their place will be set later.
4. **GDPR and comments enter the sequence** of §11, the GDPR
   scoping before any wider release.
5. **PostgreSQL is chosen** to lift the constraints of SQLite (§5).
6. **One subdomain per service**, which generalises the subdomains of V19
   (§8).
7. **Making the offline queue reliable** becomes a criterion of v3: a
   pending queue replays without loss through the change of domain, the
   PostgreSQL migration and any change of the session mechanism (§12).

### Decision of 2026-12-19

**V24. Resumption of Lot 15 and Lot 19 in parallel**, on a decision of
the user, to improve the home screen and onboarding:

1. **Lot 15 is resumed** on its branch `feat/accueil-guide` (guided home
   screen, plan and decisions D1 to D6), which leaves the pause of V23.
2. **Lot 19 is resumed at the same time** ([plan](lots/19-aide-utilisateur/plan.md)).
   Its scope does not change; this delivery only tackles the elements
   that the help and tutorials need. Both lots aim at the same
   thing: getting started with the application for someone who does not know
   it yet.
3. **The number of the delivery is not set.** Production is at v2.4.0.
   The "v2.5" of Lot 15 is abandoned; the delivery will be numbered according to
   what it carries, when its content is known.
4. **The elements of Lot 19 that the help and tutorials do not need**
   are not tackled in this delivery and keep their place (V19, V23).
   The sorting is done in the plan of the lot, when the work opens. What becomes of the
   v3.0.0 of V19 and V23, which carried the help centre, is to be reviewed once the
   delivery is numbered. Lot 15b remains after the PostgreSQL migration (V23),
   and Lot 14b and Lot 16 keep their place in v2 (V21); their numbers
   (v2.6 for Lot 14b) are to be reviewed likewise.

### Decision of 2026-12-28

**V25. The branch `feat/accueil-guide` ships in v2.6.0**, on a decision of
the user, when Lot 14b (v2.5.0) is merged into the branch. Lot 15 and the
elements of Lot 19 taken up by V24 are delivered under this number. The decisions
taken on the branch are renumbered, the V22 published on `main` keeping
its own: the former V22 and V23 of the branch are V23 and V24. V22
([roadmap-v2.md](roadmap-v2.md)) places Lot 15b in v2.6 and V23 in v3: this
point remains to be confirmed. The tutorials revision becomes R23
(`e5c9a1f37b24`) and the IndexedDB database moves to version 12.

### Decision of 2026-12-30

**V26. Lot 15b is delivered in v3**, after the PostgreSQL migration, on a
decision of the user. It confirms V23 and settles the point that V25
left open; V22, which placed it in v2.6, no longer applies to this lot. Its
content does not change (V17, V18) and it still closes issue #49. Only
Lot 16 remains to be delivered before the split towards v3 (V21).

**V27. Lot 20 goes before Lot 16, in v2.7.0**, on a decision of
the user the same day (D3 of the lot): the link with Master of the Night, point
29 of [roadmap-v2.md](roadmap-v2.md). Lot 16 is delayed and remains to be delivered before
the split towards v3 (V21).

### Decision of 2027-01-01

**V28. Lot 23 ships in v2.10.0, Lot 16 is dropped**, on a decision of the user:

1. **Lot 23, card scan for decks and loans**, is point 32 of
   [roadmap-v2.md](roadmap-v2.md); its rules are in
   [lots/23-scan-decks-prets/decisions.md](lots/23-scan-decks-prets/decisions.md).
2. **Lot 16, import of a VDB collection, is dropped.** The import does not go to the ideas backlog; the export
   of the collection, which was part of the lot, goes back there ([roadmap.md](roadmap.md)).
   VDB still exports a collection by card name only, without set or language.
3. **v2 stays open.** V21 and V26 made Lot 16 the last lot before the split towards v3. Lot 23
   does not take that place: other v2.x lots may follow on a decision of the user, and the date
   of the split is not set.

## 1. Intent

v3 is envisaged as a change of scale: moving Gurchon Hall from a tool that today is mainly French-speaking towards a more accomplished, more robust product that can be shared with a wider audience in the VTES community.

The current interface is entirely in French; only the card names and texts, from the krcg catalogue, are in English. v3 is the right moment to introduce internationalisation (i18n) into the foundations of the application, rather than adding translations late, screen by screen.

This opening up is not just a matter of translating labels. It means making the experience easier to discover and use, making the infrastructure and data more reliable, and studying the relevant community integrations.

**This proposal is a preparation framework, not a commitment to deliver every subject in a single version.** The final scope of v3, the languages, the exact content of the usability improvements and the Archon integration remain to be arbitrated.

## 2. Objectives of v3

1. **Open the application to more players**: reduce the obstacles to discovery, getting started and regular use.
2. **Internationalise the product**: allow several languages without duplicating the application or scattering texts through the code.
3. **Strengthen reliability**: replace SQLite with PostgreSQL for the shared back end, with controlled migrations, backups, restore and operations.
4. **Prepare a coherent ecosystem**: separate the responsibilities of Gurchon Hall and its services, each on its own subdomain; the shared identity service is delayed (V23).
5. **Improve guidance**: provide clear, accessible and up-to-date web documentation, as well as help journeys within the application.
6. **Assess the integration with Archon**: study then, if the prerequisites are obtained and the use case validated, connect Gurchon Hall to the Archon API.
7. **Preserve what has been achieved**: keep the existing journeys and the offline-first PWA operation.

## 3. Internationalisation (i18n) — a structuring work stream

### 3.1 Scope

i18n must cover the whole user experience, and not only the texts visible in components:

- labels, titles, menus, buttons, forms, contextual help and confirmation messages;
- empty states, loading, errors, validation and notifications;
- plurals, numbers, dates, times and regional formats;
- navigation, accessibility and tutorial content;
- user documentation published on the web;
- API error messages shown to the user, without making technical contracts depend on a language.

The rules texts and the VTES catalogue data must be handled separately from the interface labels. Proper nouns, card names, disciplines, clans, titles and official texts must not be translated automatically or confused with the interface translation resources.

### 3.2 Languages

- French remains a supported language and must not be degraded by the introduction of i18n.
- The additional language or languages to deliver in v3 remain to be decided.
- English is a natural candidate for reaching an international VTES audience, but its adoption as the first additional language must be confirmed.
- The mechanism must allow other languages to be added without reworking the architecture.

Language selection may rely on an explicit preference of the account or of the device, with a deterministic fallback rule. The exact behaviour between user preference, browser language and default language remains to be defined.

### 3.3 Technical principles

- Centralise translation resources in dedicated, versioned files or catalogues.
- Use stable and explicit keys; do not build sentences by concatenating translated fragments.
- Correctly handle plurals, variables, date formats, numbers and regional settings.
- Avoid visible texts hard-coded in components and error messages.
- Distinguish stable technical identifiers from localised labels.
- Plan for detection of missing keys and automated checking of resources.
- Define a fallback language and make missing translations visible in the development environment.
- Plan for texts to evolve without breaking data already recorded.

The choice of the i18n library, of the resource format and of the organisation of namespaces will be made after an audit of the front end and of the existing dependencies.

### 3.4 API and data

The APIs must carry stable identifiers, values and error codes, not French sentences intended for the interface.

- Technical errors expose a stable code and, if necessary, structured parameters.
- The front end turns these codes into messages in the active language.
- Business data is only localised when there is a real business need and a reliable translation source.
- Dates are stored in a non-localised format and displayed according to the active locale.
- Existing imports and exports must keep their compatibility and not depend on the interface language.

### 3.5 PWA and offline mode

Internationalisation must remain compatible with offline-first:

- the translation resources needed at start-up and for the essential journeys must be available offline;
- the service worker must cache the language resources according to an explicit strategy;
- changing language must not require a connection if the corresponding resources are already available;
- /sync operations remain independent of the display language;
- business data and synced messages must not be stored as localised sentences when codes or structured values are enough.

It will be necessary to arbitrate between bundling all the languages and downloading/caching the additional languages on demand. The cache size and the offline availability of the languages must be tested.

### 3.6 Documentation and tutorials

The web documentation and tutorials must follow the same language strategy:

- sources versioned by language;
- navigation that clearly identifies the language and the available translations;
- no assumed translation: an untranslated article must be flagged and properly point to an available language;
- consistency between the interface versions and the documented screenshots or instructions.

The format and weight of the current documents must be audited and reduced before web publication, as planned in the framing of lot 19.

## 4. User experience and opening to a wider audience

v3 should take advantage of the international opening to improve the overall quality of the experience, without presuming a complete redesign.

Areas to examine during a usability audit:

- getting started with a new account and understanding the value proposition;
- clarity of navigation and business terms;
- discovery of the Collection, Deck building and Results functions;
- first-use journey and empty states;
- mobile and desktop consistency;
- keyboard accessibility, contrast, focus and screen readers;
- feedback after actions, understandable errors and recovery;
- perceived performance, catalogue loading and behaviour on a degraded network;
- documentation, tutorials and contextual help;
- public sharing of resources and handling of links without an account.

Priorities will have to be set from the feedback of players who do not know the project, and not only from the habits of its author. Plan a test phase with a small group of French-speaking and non-French-speaking players before wider release.

The improvements to the experience must remain compatible with the vision of Gurchon Hall as the technical core and the three business domains Collection, Deck building and Results. They do not require creating three separate applications for v3.

## 5. Making the database reliable: SQLite to PostgreSQL

Replacing SQLite with PostgreSQL is chosen (V23) to lift the constraints of SQLite and support the opening to more users.

### 5.1 SQLite constraints to lift

Noted in the repository on 2026-12-17:

- **A single writer for the whole database.** A `/sync` batch is processed under an exclusive transaction, taken before any read (`app.db.locking`). If another write holds the database for more than 5 s, the driver's default delay, the route returns a 503 with `Retry-After` ([reference/sync.md](reference/sync.md)). The lock covers the whole database, hence all accounts at once: the more users there are, the more the batches of different accounts wait for each other.
- **No per-account lock.** The ideas backlog ([roadmap.md](roadmap.md), "Offline base") notes that a per-account `/sync` lock would be set under PostgreSQL by `pg_advisory_xact_lock(user_id)`; SQLite does not offer it.
- **One database per file, on the API machine.** Logically separate databases on the same server, wanted for the services (§6, §8), assume a database server reachable by several processes, which SQLite is not.

Size is not a constraint at this date. With 64 KiB pages, the maximum size of an SQLite database is about 281 TB (measured on 2026-12-17 on SQLite 3.53.1: `PRAGMA max_page_count` returns 4 294 967 294 pages). The limit of about 1 GB (`SQLITE_MAX_LENGTH`, compiled at 1 000 000 000 bytes) applies to a single string or a single BLOB, not to the database.

### 5.2 Work

Changing engine does not on its own guarantee better reliability: it must come with a strategy for backup, restore, monitoring and migration tests.

Work to plan:

1. Audit the current SQLite uses, transactions, locks, constraints, types and queries.
2. Check the compatibility of the SQLAlchemy models and Alembic migrations.
3. Define the PostgreSQL schema, roles, permissions and configuration.
4. Test a representative migration of the existing data.
5. Check the invariants and compare the data before/after migration.
6. Test concurrent operations, notably writes and the processing of /sync.
7. Set up automated backups, a documented retention and restore tests.
8. Define monitoring, alerts and the procedures in case of incident.
9. Plan a rollback before the production switch.

The Gurchon Hall application database and the database of the Identity service must remain logically separate, even if they are hosted on the same PostgreSQL server. No direct access of the business back end to the Identity tables must be introduced.

The sizing and level of high availability will have to match the expected use; one must not presume that a complex cluster is needed for the community launch.

## 6. Shared identity and ecosystem (delayed, V23)

**SSO is delayed (V23).** v3.0.0 keeps the session cookie authentication of Lot 6 ([reference/contrat-api.md](reference/contrat-api.md)). What follows is the framing to take up again when the Identity service comes back; its place in the roadmap is not set. Until then, Lot 19 does not create an Identity service, and the Archon sync, which V20 attached to the future account support, must find its place without it (§13).

The Identity service, when it comes back, will be a standalone service, outside the business back end of Gurchon Hall, in order to let several products share authentication.

Direction already envisaged:

- Identity service separate from the Gurchon Hall back end;
- dedicated Identity database, distinct from the business database;
- possible hosting on the same PostgreSQL server, with logical separation and distinct technical accounts;
- SSO for Gurchon Hall and any future products;
- centralised management of authentication and sessions;
- control of business authorisations kept by each product;
- possible integration with access to the documentation and, if validated, with Archon;
- its own subdomain (`account.gurchon-hall.org`, envisaged by V19).

The protocol (OIDC/OAuth 2.0 or another suitable standard), the client model, the scopes, the session durations and the revocation strategy must be defined in a dedicated architecture lot.

**Offline constraint:** Identity is needed for online operations and server exchanges, but must not prevent the PWA from starting or access to the local data already available offline. A revocation cannot be applied instantly to a disconnected device; this limit must be made explicit.

**Queue replay:** moving from the current session cookie to another mechanism invalidates open sessions. A queue of pending operations on a device must then replay without loss after reconnection, as §3 of CLAUDE.md requires; this is a gate criterion (§12).

## 7. Archon integration — conditional

The Archon integration is an objective to study, not a delivery commitment of v3.

The idea currently described in [brief-archon.md](lots/a-venir/brief-archon.md) concerns synchronising a tournament from Archon. It depends notably on the developer access required for the API, whose granting remains to be confirmed.

Before planning an implementation:

- confirm that the necessary role or developer access is obtained;
- check the current state of the API, its scope, its terms of use and its limits;
- confirm the priority use cases;
- define the data it is permitted and useful to import;
- document the OAuth2 authentication, the scopes and the storage of secrets;
- handle unavailability, errors, quotas and changes of the API;
- plan an explicit trigger by the user and an unavailable behaviour when offline;
- check the correspondences between Archon identifiers, players, tournaments and local data.

The shared identity can provide an integration point or client management, but it must not become a catch-all proxy. The Archon connector must have a dedicated scope and permissions.

If the access or use cases are not validated, the Archon lot stays off the critical path of v3.

### 7.1 Idea: the finalists' decklists for Lot 15b

*Idea recorded on 2026-12-17 at the user's request, not decided.* The corpus of the Lot 15b suggestions starts from krcg's TWDA, which only contains winning decks. Archon could add the finalists' decks to it. The detail, established from the survey of the API of 2026-11-02 and not rechecked since, is in the [Archon brief](lots/a-venir/brief-archon.md), section "Piste : les decklists des finalistes".

In summary:

- `/v1/decks?tournament=…` only serves the decks of a tournament once it is finished, according to its `decklists_mode` (winner only, finalists or all), and never a deck made private;
- an application token (`client_credentials`, scope `api:read`) is enough, called from the back end: this idea does not depend on the delayed Identity service (V23), only on the DEV role;
- the decks would be kept as common data, without a player identifier;
- proposed order: Lot 15b on the TWDA first, Archon afterwards as a second source, once the DEV role is obtained and a trial done.

## 8. Web documentation and dedicated domain

### 8.1 One subdomain per service (V23)

The tool leaves `spigushe.com` for a domain of its own, `gurchon-hall.org` (V19). Each service has its subdomain there (V23). V19 envisaged:

| Service | Subdomain | Status |
| --- | --- | --- |
| Application | `gurchon-hall.org` | V19 |
| Help centre | `wiki.gurchon-hall.org` | V19, Lot 19 |
| Public pages (shared lists, reports) | `share.gurchon-hall.org` | "perhaps" in V19, to be confirmed |
| Accounts | `account.gurchon-hall.org` | V19; delayed with SSO (V23) |
| API | to be chosen | served today under `api-gurchon.spigushe.com` |

Points to handle with the change of domain:

- an installed PWA remains tied to its origin: devices installed under `gurchon.spigushe.com` will have to replay their queue, then reinstall the application ([lots/a-venir/aide-plan.md](lots/a-venir/aide-plan.md)); plan the redirect and the communication to users;
- the session cookie, CORS (`BACKEND_CORS_ORIGINS`) and `API_ROUTE_PREFIXES` depend on the origins; to be reviewed for each subdomain;
- staging follows the same split.

### 8.2 Web documentation

v3 must make the help consultable independently of the application:

- standalone documentation site, responsive and reachable by URL;
- sources versioned in Git and reproducible publication;
- navigation, categories, search and deep links;
- articles aligned with the features actually delivered;
- contextual links from the application;
- content organised by language;
- management of public and private content according to permissions.

Reducing and optimising the current documentation format is mandatory before publication. The target format, the generator, the domain name, the hosting and the access rules remain to be decided in lot 19.

Public pages may be indexable and shareable. Private or administrative documents must not be exposed merely because they are published on the same site: their access control must be real, including for files and attachments.

## 9. Protection of personal data and GDPR

The community opening and the addition of interactions between accounts make a formal audit of personal data processing necessary before v3 is released. This section is a product and technical framing; it is neither a definitive legal characterisation nor an attestation of compliance.

### 9.1 Data currently held — functional inventory

Examining the README, the API contract and the current models brings out the following categories:

| Category | Data identified in the product | Points of attention |
| --- | --- | --- |
| Account | Email address, username, display name, role, creation date, password hash | The email address is personal data; the username and display name can publicly identify the holder. The clear-text password is not kept: only its Argon2id hash is. |
| Sessions and devices | SHA-256 hash of the session token, creation, last use and expiry dates, User-Agent | The raw token is not stored in the database; no IP address is kept in `auth_session`. The User-Agent can contribute to distinguishing a device. |
| Player identity | Name of the "Me" player account, names entered for opponents | Opponent names are personal data of third parties, even if those people have no Gurchon Hall account. |
| Play activity | Dates and times, venues and cities, tournaments, rounds, seats, personal results, decks played, rankings and notes | The history can reveal habits, movements, acquaintances and preferences. Aggregating dates, venues and results can make a person identifiable. |
| Venues | Name, city and free notes | The notes may contain personal information not anticipated by the model. |
| Collection and decks | Cards owned by language and set, storage places, deck names and descriptions, compositions, notes, versions and history | This data describes hobby interests and practices. It is personal when attached to an account, without automatically being special categories of data. |
| Public shares | Share tokens, visibility settings, live or frozen decklists, author, content of lists and reports | The token gives access to a public resource without authentication. A frozen version and a report can continue to expose historical data until revocation or deletion. |
| Technical data | Application logs, web server logs, errors and per-IP rate limits | The README states that the application logs contain neither request bodies nor IPs, but that the nginx logs keep the full path. It must be checked whether the share tokens appear in these paths, as well as the retention periods and access to the logs. |
| Local data | IndexedDB mirror per account, pending offline operations, PWA caches and consulted resources | The data remains on the device according to the life cycle of the browser and the application. Signing out and revoking a session cannot remotely erase a disconnected device. |

The JSON account export covers notably the account (without internal identifier or secret), the collection, decks, players, venues, tournaments, games and tables, shares and reports. It explicitly excludes sessions and the technical sync log. It will be necessary to check that this export is consistent with the scope of the rights of access and portability, without including third parties' personal data beyond what is justified.

### 9.2 Sensitive data: the risk of free-text fields

No structured field examined has the purpose of collecting health data, political opinions, religious or philosophical beliefs, trade union membership, genetic or biometric data, sex life or sexual orientation. VTES results, the collection and playing preferences are not, by nature, special categories of data within the meaning of Article 9 of the GDPR.

On the other hand, several `notes` fields are free text: notes of tournaments, games, participations, venues, deck descriptions or notes. Future comments probably will be too. A user could enter there, intentionally or not, information falling under Article 9 about themselves or a third party.

Safeguards to study:
- remind users in the free-text fields not to enter sensitive data or private information about other people;
- limit the uses of free-text fields to their business purpose; do not reuse them to build profiles or unannounced statistics;
- provide a means of rectification and deletion suited to each location;
- apply distinct visibility rules to private notes and to content included in a share;
- examine whether some notes can be replaced by less intrusive structured fields;
- define a handling procedure when sensitive or manifestly excessive data is reported.

If processing of special categories were to be considered, a valid Article 9 exception would have to be identified in addition to an Article 6 legal basis, and its necessity documented. A simple box of general acceptance of the terms of use must not be considered sufficient.

### 9.3 Public shares: heightened vigilance

The links to decklists and reports can be consulted without an account. The report can currently expose the author, the names of opponents, the decks, the tournament, the dates, the venue and the city. The author's notes and the notes about opponents have distinct inclusion settings; the current decisions and default values must be re-examined before the community opening.

Priority point of attention: **the owner of an account cannot, by the mere fact of publishing their report, be deemed authorised to make public all the personal data of the other players mentioned.** A distinction must be made between the data of the holder, that of the identified opponents and that of people who have no account on the service.

Before release:
- review the public-by-default nature of opponent names and of the notes about them;
- consider pseudonymising or masking third parties by default, with an explicit and documented choice for any exposure by name;
- explain clearly, before the link is created, which data will be visible to anyone who has the address;
- let the author preview the exact public content;
- document the consequences of a frozen version: it keeps a historical state and does not follow later corrections;
- check that a revocation does invalidate public access and define the behaviour of caches, backups and copies already downloaded;
- check the nginx logs: the tokens present in URL paths are access secrets to be treated as such, even though they are not passwords.

The `noindex` setting is not an access control: it asks search engines not to index, but does not make the link private. Protection rests on the token being hard to guess and on its revocation, with the limits inherent in any link that can be passed on.

### 9.4 Scoping requirements before opening

v3 must at least produce:
1. a map of the processing operations, purposes, categories of people, data, recipients, processors and flows;
2. a documented determination of the data controller and, where applicable, of the roles of service providers;
3. a legal basis per purpose, distinct from the exception possibly needed for Article 9;
4. a privacy notice accessible at registration and at the time of the relevant collections, with purposes, legal basis, recipients, retention periods or criteria, rights and point of contact;
5. retention periods defined by category, including for inactive accounts, logs, expired sessions, revoked shares, comments, backups and local data;
6. effective journeys for access, rectification, export, objection where applicable, restriction and erasure, including for public snapshots and comments;
7. a security and incident management policy proportionate to the risks, including access control, backups, restore, logging and handling of tokens;
8. an analysis of the need for a DPIA (data protection impact assessment) with regard to the processing and the real risks.

The expiry of sessions (14 days of inactivity, 90 days maximum) does not constitute a general retention period for the account. Likewise, revoking a link does not automatically erase the source data, downloaded copies or any backups. These cycles must be described separately.

### 9.5 Official references to use for the scoping

- CNIL, **RGPD — Chapitre II, principes** (GDPR, Chapter II, principles: Articles 5 to 11), notably the principles of Article 5 (minimisation, accuracy, storage limitation, integrity and confidentiality) and Article 9 (special categories of data), both on the same page: https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2
- CNIL, **Les durées de conservation des données** (data retention periods): https://www.cnil.fr/fr/passer-laction/les-durees-de-conservation-des-donnees (update date not checked: cnil.fr was not reachable on 2026-12-17 from the review environment)
- CNIL, **Conformité RGPD : informer les personnes et assurer la transparence** (GDPR compliance: informing people and ensuring transparency): https://www.cnil.fr/fr/conformite-rgpd-information-des-personnes-et-transparence
- CNIL, **Vérifier la pertinence des données** (checking the relevance of data), including the definition of sensitive data and questions of minimisation: https://www.cnil.fr/fr/verifier-la-pertinence-des-donnees

These references serve as a starting point. The characterisation of the processing, its legal basis and the applicable obligations must be checked against the actual organisation that will operate the service and its actual uses.

## 10. Comments on shared links

The roadmap postpones to v3 the comment system initially left out of the Report lot. The envisaged scope starts with shared reports, then extends to shared decklists. This is the first interaction between Gurchon Hall accounts; this work must therefore be designed with identity, authorisations and data protection, and not as a mere text field added to the public pages.

The rule already written into the roadmap is to be kept: **a new version of the report also locks the comments that precede it.** The model will have to specify which content/version each comment is attached to and distinguish the frozen history from the conversation still open.

Decisions to take when the lot opens:
- **Who can comment?** Authenticated accounts only, or visitors without an account. If visitors are allowed, define the means of limiting abuse and the level of identification displayed.
- **Where to comment?** First a shared report, then a shared decklist; specify whether comments are attached to the resource, to a specific version or both.
- **Displayed identity:** pseudonym, display name or anonymity; do not expose the email address.
- **Moderation:** reporting, hiding, handling of abuse, spam, unlawful statements and personal data published by mistake; designate who can intervene and according to what procedure.
- **Editing and deletion:** rights of the author, of the owner of the resource and of moderators; effect of a deletion on versions already locked; minimal retention of a moderation trace if necessary.
- **Notification to the author:** notification in the application or by email, settings and frequency; do not make the email address visible to commenters.
- **Life cycle:** closing of comments, deletion or revocation of the link, deletion of the account, retention of snapshots and purging of comments.
- **Protection of people:** warning about sensitive data and information about third parties; mechanism for reporting and rapid removal; explicit visibility rules.

Comments constitute an additional processing of personal data: published text, author, date, resource and version targeted, any modifications, reports and moderation actions. They must be included in the GDPR map, the export and the relevant rights journeys. Opening to anonymous visitors must not be decided by default.

The lot will have to define permissions on the server side; hiding a button in the interface is not enough. Offline operation will be limited to reading content already available, unless a specific design is made later: publishing, moderating and notifying require a connection. Any offline queueing of comments will have to handle duplicates, deletions and changes of rights before replay.

## 11. Proposed sequence of implementation

The exact order will depend on the audits and available resources. The following sequence aims to avoid building internationalisation or community integration on unstable foundations.

| Step | Work stream | Result / gate condition |
| --- | --- | --- |
| 0 | v3 scoping and audit | Scope, target audience, languages, uses, technical state and success criteria validated |
| 1 | Home screen redesign (Lot 15, V23) | Delivered in v2.6.0 on 2026-12-30 (V24, V25), with the help centre and two tutorials of Lot 19 |
| 2 | Architecture and modularisation | Collection / Deck building / Results boundaries, place of tournaments and reports, contracts and cross-cutting responsibilities clarified |
| 3 | PostgreSQL data base (Lot 19) | Migration tested, backup/restore proven, concurrency and /sync validated, pending queues replayed without loss |
| 3b | Decklist suggestions and inventory of a deck (Lot 15b, V23, V26) | After PostgreSQL: import of the TWDA, suggestions, choosing and changing the inventory of a deck; issue #49 closed |
| 4 | Dedicated domain and subdomains (Lot 19, V19, V23) | One subdomain per service, redirects, cookie and CORS reviewed, reinstallation of the PWA after replaying the queues |
| 5 | i18n foundations | Library, resources, locale handling, formats, plurals, fallback and tests integrated |
| 6 | GDPR scoping and privacy of shares | Map and requirements of §9.4 produced; default values of public shares reviewed (§9.3); prerequisite to any wider release |
| 7 | Translation and localisation of the experience | Priority journeys translated, terminology reviewed, documentation and tutorials aligned |
| 8 | Usability improvement | Feedback from new players, priority fixes, accessibility and mobile/desktop consistency |
| 9 | Help centre (Lot 19) | Lighter format, publication on its subdomain, languages and access policy validated |
| 10 | Comments (point 23 of v2) | Decisions of §10 taken, server-side permissions, integration into the GDPR map |
| 11 | Archon — if prerequisites met | Feasibility and access confirmed, use case validated, secure connector delivered or explicitly postponed |
| 12 | Release preparation | Multi-language tests, production migration, backups, monitoring, documentation and launch support |
| — | Shared identity and SSO (delayed, V23) | Outside the sequence; place to be set. External service, dedicated database, SSO and offline policy defined and tested |

Some steps can be prepared in parallel. i18n can be introduced on the front-end foundations during the infrastructure work, but the full translation must follow a stabilised interface and terminology.

v3 must not be considered ready for release if the migrations, restores, offline journeys, priority translations and first-use journeys are not validated.

## 12. Proposed success criteria

### Internationalisation

- no interface string remains hard-coded in the covered journeys, which an automatic check in CI verifies (lint rule or census, on the model of `scripts/testid-census.mjs`);
- the language can be changed without loss of data or unjustified reconnection;
- plurals and regional formats are correct;
- the resources needed for the essential journeys are available offline;
- missing translations are detected and the fallback is consistent;
- business data and contracts remain independent of the display language.

### Reliability

- SQLite → PostgreSQL migration rehearsed on a representative copy;
- business invariants and data checked before/after;
- backup and restore tested and documented;
- concurrent operations and synchronisation validated;
- deployment and rollback procedure known;
- a queue of pending operations on a device replays without loss after the PostgreSQL migration, after the change of domain (replay on the old origin, then reinstallation) and after any change of the session mechanism, verified by an offline e2e against a real back end;
- the four offline achievements of §3 of CLAUDE.md are rechecked on a phone over HTTPS on the new domain.

### Community opening

- a new player can understand the value proposition and get started without direct help;
- the main journeys are tested by people who do not know the application;
- help and documentation are accessible and consistent with the released version;
- offline behaviour and network limits are understandable;
- a feedback channel and a process for handling defects are defined.

### Archon

- no mandatory success criterion as long as the developer access and the use case are not confirmed;
- if the lot is selected, the authorisations, errors, quotas, imported data and offline scenarios are tested.

## 13. Decisions to take before freezing v3

1. Confirm that v3 aims at a wider community release.
2. Define the target audience and the priority usage scenarios.
3. Choose the languages to deliver, and confirm or not English as the first additional language.
4. Define the expected level of translation: whole interface, help, tutorials, documentation and public content.
5. Audit the front end and choose the technical i18n solution.
6. ~~Confirm the PostgreSQL migration~~: chosen (V23); its calendar remains.
7. ~~Define the Identity service and SSO~~: delayed (V23); their place remains to be set.
8. Confirm the publication and protection requirements of the documentation.
9. Confirm the Archon developer access and the use cases before including it in the committed scope; say where its OAuth2 client lives as long as Identity is delayed (V20 attached it to the future account support).
10. Define the release-readiness indicators: quality, performance, accessibility, user feedback and support capacity.
11. Say where tournaments and reports fit in the Collection / Deck building / Results split: the vision ([reference/vision-architecturale-ecosysteme.md](reference/vision-architecturale-ecosysteme.md), §5.3) excludes the organisation of tournaments from Results, whereas the tool manages them.
12. Choose the API subdomain and confirm `share.gurchon-hall.org`.
13. ~~Place Lot 15b relative to the PostgreSQL migration~~: after (V23, V26).
14. Decide whether the decklists of Archon finalists enter the corpus of Lot 15b (§7.1), after reading Archon's terms of use and a trial with the DEV role.
15. Set the version numbers: V19 places the help centre and the dedicated domain in v3.0.0; the place of the other steps of §11 (v3.0.0 or v3.x) remains to be decided.

## 14. Out of scope by default

Unless specifically decided, this proposal does not assume:

- the immediate creation of three applications or three business microservices;
- a complete redesign of the interface;
- the translation of the official card texts or VTES rules without an authorised source;
- offline availability of all private documentation content;
- two-way synchronisation with Archon;
- multi-region high availability or a complex distributed infrastructure;
- a public opening without a moderation, privacy and support policy;
- opening comments to anonymous visitors without an explicit decision and dedicated safeguards.

---

**Summary:** v3 must be prepared as a community opening version. i18n is a priority foundation work stream, on the same level as making PostgreSQL and offline replay reliable; shared identity is delayed (V23). Improving the experience and the documentation eases adoption. Archon remains a conditional integration, to be confirmed before committing to it. Offline-first remains a non-negotiable achievement.
