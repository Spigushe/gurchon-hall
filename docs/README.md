# gurchon-hall documentation

> Status: reference, index, to be kept up to date at each document added or closed
> Lot: none
> See also: [roadmap.md](roadmap.md), [CHANGELOG.md](CHANGELOG.md)

Entry point of `docs/`. The project brief remains [`CLAUDE.md`](../CLAUDE.md);
this file says which document to read depending on what you are looking for. Each document starts
with three lines, `Status`, `Lot` and `See also`:

- **reference**: true today, updated when it changes;
- **closed**: document of a finished lot, frozen as to substance (its punctuation was
  retouched on 2026-11-29); a decision it carries may have been replaced since
  (the files of `reference/` are authoritative);
- **in progress**, **delivered**: open lot, or delivered but not yet closed;
- **proposal**: nothing is decided, or only in part;
- **steering**: roadmap and backlog of undecided ideas.

This organisation (reference, history, steering) dates from the reorganisation of
2026-11-28; the document that proposed it, outdated, was removed on 2026-12-12 (it
can be read at commit `931ffa9`).
Each lot has its directory in `lots/`: `plan.md`, `brief.md` if there is one,
`decisions.md` and `handoff/` (Claude Design specification and its brief). The
`.dc.html` prototypes, the screenshots and the Nocturne design system stay together
in `design/`, because the prototypes load from there through relative paths.

The relative links of these files and the `docs/…` paths cited in the repository are
checked by `node scripts/check-docs-links.mjs`, in CI (job `docs`) and in
`scripts/run.ps1 test`. Moving or renaming a file here therefore requires
rewriting its references in the same PR.

## Reference

| Document | Content |
| --- | --- |
| [`reference/regles-vtes.md`](reference/regles-vtes.md) | VEKN rules applied, then the tool's conventions |
| [`reference/modele-donnees.md`](reference/modele-donnees.md) | tables, invariants, Alembic revisions as a table |
| [`reference/contrat-api.md`](reference/contrat-api.md) | role of the routes, authentication, errors, contract conventions |
| [`reference/routes.md`](reference/routes.md) | overall tracking of routes: access, codes, lot of origin |
| [`reference/sync.md`](reference/sync.md) | tracking of `POST /sync` release by release: types, idempotency, conflicts, lock, client references, change log |
| [`reference/lien-jeu.md`](reference/lien-jeu.md) | format of the links exchanged with Master of the Night, which commits a partner |
| [`reference/deploiement.md`](reference/deploiement.md) | going live on the VPS, staging, backups and restore |
| [`reference/qa-crap.md`](reference/qa-crap.md) | CRAP score: scale, threshold, baselines in `qa-baselines/crap/` |
| [`reference/vision-architecturale-ecosysteme.md`](reference/vision-architecturale-ecosysteme.md) | proposal: target vision of Gurchon Hall as a technical core and interconnected business products (v3) |
| [`reference/proposition-decoupage-modulaire-et-microservices.md`](reference/proposition-decoupage-modulaire-et-microservices.md) | proposal: modularisation, order of the modules and possible extraction into microservices (v3) |
| [`design/README.md`](design/README.md) | prototypes, screenshots and Nocturne design system, with the index of handoffs |
| [`../frontend/src/offline/README.md`](../frontend/src/offline/README.md) | offline layer: Dexie, queue, replay engine |

§5, §6 and §7 of CLAUDE.md only keep a summary and refer to these files.

The references to the "Decisions" and "Roadmap" sections of CLAUDE.md were rewritten on 2026-11-29 to the
lot's `decisions.md` or [`roadmap.md`](roadmap.md). A reference "CLAUDE.md §5" to
"§7" left in a closed document targets CLAUDE.md at commit `5376a8c`, whose text
is today in `reference/`.

## Steering

| Document | Content |
| --- | --- |
| [`roadmap.md`](roadmap.md) | table of contents of the roadmaps by version and backlog of undecided ideas |
| [`roadmap-v1.md`](roadmap-v1.md) | v1 roadmap (v1.0.0 to v1.2.2), closed: Lots 0 to 13, points 1 to 16 |
| [`roadmap-v2.md`](roadmap-v2.md) | v2 roadmap, in progress, authoritative: points 17 to 32, Lot 23 (v2.10.0) in preparation; decisions V1 to V22 |
| [`roadmap-v3.md`](roadmap-v3.md) | v3 roadmap, in preparation: Lot 19, i18n, PostgreSQL, dedicated domain, GDPR, comments, conditional Archon; decisions from V23 |
| [`CHANGELOG.md`](CHANGELOG.md) | version log, from v1.0.0 to v2.9.0 |
| [`releases/`](releases/) | English release notes, one file per version, published with `scripts/publish-release-notes.mjs` |

## Lots, in delivery order

| Lot | Version | Documents | Status |
| --- | --- | --- | --- |
| 3: Offline-first | | [brief](lots/03-sync/brief.md), [decisions](lots/03-sync/decisions.md) | closed (state at the end of Lot 3) |
| 4: Inventory by printing | | [plan](lots/04-inventaire/plan.md), [decisions](lots/04-inventaire/decisions.md) | closed |
| 4b: Acquisition from a deck | | [plan 4b](lots/04-inventaire/04b-acquisition-depuis-deck.md), [decisions](lots/04-inventaire/decisions.md) | closed |
| 5: Mobile design | | [plan](lots/05-design-mobile/plan.md), [handoff](lots/05-design-mobile/handoff/MOBILE.md), [decisions](lots/05-design-mobile/decisions.md) | closed |
| 5bis: Desktop design | | [plan](lots/05bis-design-bureau/plan.md), [handoff](lots/05bis-design-bureau/handoff/DESKTOP.md), [decisions](lots/05bis-design-bureau/decisions.md) | closed |
| 5c: Mobile / desktop symmetry | | [plan](lots/05c-symetrie/plan.md), [decisions](lots/05c-symetrie/decisions.md) | closed |
| 6: Accounts | | [plan](lots/06-comptes/plan.md), [decisions](lots/06-comptes/decisions.md) | closed |
| 7: Games and tournaments | | [plan](lots/07-parties/plan.md), [handoff](lots/07-parties/handoff/LOT7.md), [decisions](lots/07-parties/decisions.md) | closed |
| Search | | [plan](lots/07b-chercher/plan.md), [brief](lots/07b-chercher/brief.md), [handoff](lots/07b-chercher/handoff/CHERCHER.md), [decisions](lots/07b-chercher/decisions.md) | closed on 2026-11-06 |
| Deck display | | [plan](lots/07c-affichage-decks/plan.md), [handoff](lots/07c-affichage-decks/handoff/DECKS.md), [decisions](lots/07c-affichage-decks/decisions.md) | closed on 2026-11-07 |
| 8: Analysis | | [plan](lots/08-analyse/plan.md), [handoff](lots/08-analyse/handoff/LOT8.md), [decisions](lots/08-analyse/decisions.md) | closed on 2026-11-13 |
| 9: VDB import | | [plan](lots/09-import-vdb/plan.md), [decisions](lots/09-import-vdb/decisions.md) | closed on 2026-11-17 |
| 11: Deployment | v1.0.0 | [reference](reference/deploiement.md), [decisions](lots/11-deploiement/decisions.md) | reference |
| 12: Consolidation | v1.1.0 | [plan](lots/12-consolidation/plan.md), [handoff](lots/12-consolidation/handoff/LOT12.md), [decisions](lots/12-consolidation/decisions.md) | closed on 2026-11-21 |
| 13: Sharing | v1.2.0 | [plan](lots/13-partage/plan.md), [decisions](lots/13-partage/decisions.md) | closed on 2026-11-23 |
| 13b: Report | v1.2.1 | [plan](lots/13b-compte-rendu/plan.md), [handoff](lots/13b-compte-rendu/handoff/COMPTE-RENDU.md), [decisions](lots/13b-compte-rendu/decisions.md) | closed on 2026-11-27 |
| 13c: Usage feedback | v1.2.2 | [plan](lots/13c-retours-usage/plan.md), [handoff](lots/13c-retours-usage/handoff/COMPTE-RENDU-ECRAN.md), [decisions](lots/13c-retours-usage/decisions.md) | delivered on 2026-11-28 |
| 14: Inventories and binders | v2.0.0 | [plan](lots/14-inventaires/plan.md), [acceptance](lots/14-inventaires/recette.md), [decisions](lots/14-inventaires/decisions.md) | delivered on 2026-12-08 |
| VDB import | v2.2.0 | [plan](lots/14c-import-vdb/plan.md), [acceptance](lots/14c-import-vdb/recette.md), [decisions](lots/14c-import-vdb/decisions.md) | delivered on 2026-12-10 |
| 17: Missing cards and assembly | v2.3.0 | [plan](lots/17-manques-assemblage/plan.md), [acceptance](lots/17-manques-assemblage/recette.md), [decisions](lots/17-manques-assemblage/decisions.md) | delivered on 2026-12-12 (in production, PR #93) |
| 18: Change the printing of a deck line | v2.4.0 | [plan](lots/18-impression-proxy/plan.md), [acceptance](lots/18-impression-proxy/recette.md), [decisions](lots/18-impression-proxy/decisions.md) | delivered on 2026-12-14 (in production, PR #94) |
| 14b: Loans | v2.5 | [plan](lots/14b-prets/plan.md), [acceptance](lots/14b-prets/recette.md), [decisions](lots/14b-prets/decisions.md) | delivered on 2026-12-28 (in production, PR #99) |
| Loan follow-ups and fixes | v2.5.1 | [plan](lots/14d-suites-prets/plan.md), [acceptance](lots/14d-suites-prets/recette.md), [decisions](lots/14d-suites-prets/decisions.md) | delivered on 2026-12-29 (in production, PR #107), issues #100 to #106 |
| 15: Home page redesign | v2.6.0 | [plan](lots/15-accueil/plan.md), [acceptance](lots/19-aide-utilisateur/recette.md) (shared with Lot 19), [decisions](lots/15-accueil/decisions.md) | delivered on 2026-12-30 (in production, PR #97) |
| 19: Help centre and tutorials (first delivery) | v2.6.0 | [plan](lots/19-aide-utilisateur/plan.md), [acceptance](lots/19-aide-utilisateur/recette.md), [decisions](lots/19-aide-utilisateur/decisions.md) | delivered on 2026-12-30 (in production, PR #97); the rest of the lot is in v3 |
| 20: Link with Master of the Night | v2.7.0 | [plan](lots/20-lien-jeu/plan.md), [decisions](lots/20-lien-jeu/decisions.md), [format](reference/lien-jeu.md) | delivered on 2026-12-31 (in production, PR #110); acceptance of the link on devices still to be done |
| 21: Interface languages | v2.8.0 | [decisions](lots/21-langues/decisions.md) | delivered on 2026-12-31 (in production, PR #112) |
| 22: Card scan (beta) | v2.9.0 | [decisions](lots/22-card-scan/decisions.md), [study](lots/a-venir/card-scan-etude.md) | delivered on 2027-01-01 (in production, PR #121) |
| 23: Card scan for decks and loans | v2.10.0 | [plan](lots/23-scan-decks-prets/plan.md), [decisions](lots/23-scan-decks-prets/decisions.md) | in progress, opened on 2027-01-01 |

Lots 0 to 2 have no plan of their own; their decisions are in
[`lots/00-02-socle/decisions.md`](lots/00-02-socle/decisions.md). Lot 10 was
dropped on 2026-11-17, Lot 16 on 2027-01-01 (V28); v1.1.1 (sign in by name), v2.0.1 (update
popup, full application name), v2.1.0 (bulk deletion in
the Collection) and v2.7.1 (fixes and usage feedback) are out of lot
([`lots/hors-lot/decisions.md`](lots/hors-lot/decisions.md), with the other
out-of-lot fixes).

## Coming next

| Subject | Document | Status |
| --- | --- | --- |
| Inventories (Lots 14 to 17) | [`inventaires-plan.md`](lots/a-venir/inventaires-plan.md) | design reference; Lot 14 delivered ([decisions](lots/14-inventaires/decisions.md)), v2.1.0 (bulk deletion), VDB import lot delivered (v2.2.0), Lot 17 delivered (v2.3.0, [decisions](lots/17-manques-assemblage/decisions.md)), Lot 14b delivered (v2.5.0, [decisions](lots/14b-prets/decisions.md)), then Lot 15b in v3, after PostgreSQL (V26) |
| Take from stock (VDB import lot, v2.2) | [`prendre-au-stock-plan.md`](lots/a-venir/prendre-au-stock-plan.md) | settled by the VDB import lot (v2.2.0): P5 replaced by P1 of the lot, P6 decided by P6 of the lot |
| Archon sync (v3) | [`brief-archon.md`](lots/a-venir/brief-archon.md) | proposal, not started |
| Help centre and dedicated domain (v3.0.0) | [`aide-plan.md`](lots/a-venir/aide-plan.md) | first thoughts, taken up by Lot 19 (V23) |
| Lot 19, continuation: dedicated domain and PostgreSQL (v3) | [`plan.md`](lots/19-aide-utilisateur/plan.md) | proposed scoping, to be approved; help centre and two tutorials delivered in v2.6.0 (V24, V25); Identity and SSO delayed (V23) |
| Accuracy of the card scan (Lot 22) | [`card-scan-etude.md`](lots/a-venir/card-scan-etude.md) | study in progress in the [`card-scan/`](../card-scan/README.md) library; rules in force in the [decisions](lots/22-card-scan/decisions.md) |
| Open a deck from another site | [`liens-et-partage.md`](lots/a-venir/liens-et-partage.md) | proposal: `registerProtocolHandler` to be ruled out, `share_target` as a lead |

## Incidents

| Date | Document |
| --- | --- |
| 2026-09-29 | [100% proxy deck line refused](incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md) |
| 2026-10-01 | [“Unknown deck” after deleting a deck](incidents/2026-10-01-deck-inconnu-apres-suppression.md) |

## QA baselines

`qa-baselines/`: CRAP baselines (`crap/`, read by the scripts and the CI),
censuses of `data-testid` (`testids-*.txt`) and screenshots by lot. Its
paths are read by code: do not move them without updating
`backend/scripts/crap_report.py`, `frontend/scripts/crap-report.mjs`,
`scripts/run.ps1`, `scripts/run.sh` and the CI.
