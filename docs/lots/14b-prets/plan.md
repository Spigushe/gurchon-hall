# Lot 14b : prêts de cartes (v2.5) : plan d'implémentation

> Statut : en préparation depuis le 2026-12-17 sur la branche `lot-14b-prets`, ouvert avant les Lots 15 et 15b sur décision de l'utilisateur ; D1 à D14 décidés le 2026-12-17 ; prêt pour l'étape A1
> Lot : 14b (v2.5), point 22 de la feuille de route de la v2 (ajouté le 2026-11-29, P2 du Lot 14)
> Voir aussi : [decisions.md](decisions.md), [../../roadmap-v2.md](../../roadmap-v2.md), [../14-inventaires/decisions.md](../14-inventaires/decisions.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/modele-donnees.md](../../reference/modele-donnees.md)

## Portée

Suivre ce qu'on prête et ce qu'on nous prête : à qui ou de qui, la date du
prêt, le détail, la date de retour effective et des notes. Les prêts vivent dans
la Collection, sous un rangement fictif, « Mes prêts » ; une carte prêtée sort
temporairement de la collection, une carte empruntée y entre jusqu'à son
retour, sans jamais servir un deck. Un deck qui a prêté une de ses cartes le
signale, et ne peut plus être joué en championnat national, en Grand Prix ni en
championnat continental tant que le prêt court. Le lot remplace la piste « Prêt de cartes à un ami » de la réserve d'idées.

Le lot est la v2.5, avant les Lots 15 et 15b (v2.6) et le Lot 16, tous à livrer
avant la coupure vers la v3 (V21). Il touche toutes les couches : modèle et
migration, contrat, `/sync` et miroir hors ligne, Collection, decks et accueil,
au téléphone et au bureau.

## Ce que le code fait aujourd'hui

Une entrée de collection (`card_copy`) compte des exemplaires d'une impression
(carte × langue × extension) dans un rangement. Rien ne marque un exemplaire en
particulier : un deck ne déplace aucune carte, il **prélève** des exemplaires
réels dans le rangement d'où il puise (« Non rangé » pour tous les decks). Le
libre d'une entrée, c'est le possédé moins ce que les decks vivants y
prélèvent.

- Côté serveur, ce prélèvement est calculé par `allocated_real`
  (`backend/app/services/stock.py`), appelé par l'écriture d'une ligne de deck,
  par la baisse d'une entrée de collection, par « Prendre au stock », l'import
  VDB et le changement d'impression. Il ne compte que les decks.
- Côté hors ligne, la projection par ligne (`projectStockLines`,
  `frontend/src/offline/vtes/stockLines.ts`) répartit le possédé en zones :
  une par rangement (son libre) et une par deck (son prélèvement). Le Lot 14 a
  prévu le prêt : une `ComputedZoneSource` de plus et une variante de
  `ComputedZoneId`, sans toucher à la répartition.
- Le journal `/sync` (`sync_operation`) porte un CHECK sur les types
  d'opération : en ajouter recrée la table, comme R20 l'a fait au Lot 14.
- Le carnet (Lot 8, `player`) garde déjà des personnes par compte, avec
  création à la volée depuis la saisie d'une partie.
- L'accueil est encore celui de la v2.4 : la refonte du Lot 15 vient après ce
  lot.

## Décisions de l'utilisateur (2026-12-17)

Recopiées dans [decisions.md](decisions.md).

**D1. Version.** Le Lot 14b est la v2.5 ; les Lots 15 et 15b passent en v2.6.

**D2. Une carte prêtée sort temporairement de la collection.** Elle n'est plus
libre et n'apparaît plus dans son rangement, mais dans « Mes prêts », jusqu'à
son retour. Si elle est prêtée depuis un deck, la ligne du deck la garde et
porte une icône « prêtée ».

**D3. La personne vient du carnet** (Lot 8), avec création à la volée.

**D4. Une carte prêtée vient de n'importe où** : d'un rangement, y compris
« Non rangé », ou d'un deck. Prêtée depuis un deck, elle reste comptée dans le
deck (D2) ; c'est le deck qui ne l'a plus en main.

**D5. Une carte empruntée entre dans la collection**, dans le pseudo-rangement
« Mes prêts », jusqu'à son retour. Elle ne sert aucun deck (D13) : ce point
corrige une première rédaction de D5, qui lui faisait servir un deck avec une
icône « empruntée ».

**D6. Retour partiel possible.** On rend tout ou partie des cartes d'un prêt.
La date de retour vaut le jour même par défaut et se change à la saisie comme
à la modification.

**D7. Hors ligne.** Un prêt se saisit, se modifie, se rend et se supprime hors
ligne : types `/sync` nouveaux, journal recréé.

**D8. « Mes prêts » est un rangement fictif** de la Collection, à côté des
rangements et de la zone « Dans un deck » : il n'a pas d'`inventory_id`, il se
calcule à partir des prêts en cours.

**D9. Les retards se voient sur l'accueil.** Un prêt dont la date de retour
prévue (facultative) est passée porte un marqueur, et l'accueil le signale.

**D10. Les prêts entrent dans l'export du compte** (forme 5).

**D11. Un prêt peut se supprimer**, en cours ou rendu, en plus d'être rendu.

Puis, en réponse aux questions Q1 à Q3 de la première version de ce plan :

**D12. Une carte prêtée depuis un deck reste dans le deck pendant tout le
prêt** (Q1). Elle y reste comptée comme possédée, et non comme un proxy : la
carte déjà dans un deck a un cycle de vie à part pendant un prêt. Le deck porte
la mention « avec au moins une carte prêtée ». Tant qu'un de ses prêts court,
il ne peut pas être joué en championnat national, en Grand Prix ni en
championnat continental : la saisie le refuse, comme elle refuse déjà le
multi-deck à ces niveaux (VEKN 3.1.5). La règle se rapproche de VEKN 4.5, qui
n'y autorise pas les proxies : sans sa carte, le deck ne se joue qu'avec un
proxy.

**D13. Une carte en prêt ne se prend pas au stock** (Q2). Une carte prêtée
n'est plus libre ; une carte empruntée n'est jamais proposée à un deck, ni par
le picker et le `+` des tableaux, ni par « Prendre au stock », ni par l'import
VDB.

**D14. Une ligne de deck peut baisser sous le nombre de ses exemplaires
prêtés** (Q3). Ceux qui sortent du deck restent prêtés et prennent « Non
rangé », d'où le deck les prenait, pour source. Le deck perd la mention de D12
quand il n'a plus de carte prêtée.

## Esquisse, à reprendre par l'architecte à l'étape A1

Deux tables nouvelles, par compte :

- `loan` : sens (`out`, prêté ; `in`, emprunté), la personne du carnet, la date
  du prêt, la date de retour prévue (facultative), des notes ;
- `loan_line` : impression, quantité prêtée, quantité rendue et date de son
  dernier retour (D6), et pour un prêt sortant sa source, un rangement ou un
  deck (D4).

Le prélèvement d'une carte prêtée dépend de sa source :

- depuis un rangement, la ligne de prêt prélève dans ce rangement, comme un
  deck : `allocated_real` devient « ce que prennent les decks **et les prêts en
  cours depuis un rangement** » ;
- depuis un deck, rien ne change dans les comptes : les exemplaires restent
  alloués au deck (D12), la ligne du deck sait seulement combien en sont
  prêtés ; si la ligne baisse sous ce nombre, le surplus prend « Non rangé »
  pour source et y prélève (D14).

Une carte empruntée n'est pas un `card_copy` : elle vient d'une ligne de prêt
entrant en cours, et la projection de la Collection l'ajoute dans la zone
« Mes prêts », hors du libre (D13). L'allocation des lignes de deck ne la voit
pas.

Le refus de D12 est une règle de jeu : fonction pure dans `vtes_rules.py`, à
côté de `MULTI_DECK_FORBIDDEN_TIERS`, avec sa jumelle TypeScript pour la saisie
hors ligne et une table de cas commune. Un prêt « court » à la date de
l'événement s'il a commencé ce jour-là ou avant et n'était pas entièrement
rendu.

Types `/sync` nouveaux (création, modification, retour, suppression d'un
prêt), révision R22 qui crée les deux tables et recrée le journal.

## À préciser à l'étape A1

Sans décision de l'utilisateur, sauf si un point en demande une :

- le symbole de « Mes prêts », l'icône « prêtée » d'une ligne de deck et la
  place de la mention de D12 ;
- la vue du rangement fictif : prêts sortants, puis emprunts ; en cours, puis
  rendus ;
- D12 dans le temps : un retour partiel ne garde que la date du dernier retour
  (D6), ce qui suffit pour un prêt rendu d'un coup mais pas pour dire, après
  coup, combien d'exemplaires restaient prêtés à une date passée. À trancher :
  un historique des retours, ou la règle appliquée sur la seule date du dernier
  retour ;
- D12 à rebours : un prêt saisi depuis un deck alors qu'une partie de ce niveau
  est déjà enregistrée à une date couverte par le prêt (refus, avertissement,
  ou rien) ;
- le rejeu `/sync` d'une partie refusée par D12 (motif de refus, comme le
  multi-deck).

## Étapes

1. A1, architecte-contrat : modèle, révision R22, schémas, routes, types
   `/sync`, règles de prélèvement (D2, D4, D13, D14) et de saisie (D12), table
   de cas ; mise à
   jour de `docs/reference/` (modèle, contrat, routes, `sync.md`,
   `regles-vtes.md` pour l'allocation).
2. Backend : services et routes des prêts, `allocated_real` étendu, refus de
   D12 dans les parties et les tournois, `/sync`, export du compte (D10).
3. Hors ligne : magasins Dexie, surcouche, source « prêt » de la projection,
   jumelle TypeScript de D12, écritures en file.
4. Interface : rangement fictif « Mes prêts » (D8), saisie, modification,
   retour partiel (D6) et suppression (D11) d'un prêt, icône des lignes de
   deck et mention du deck (D2, D12), marqueur de retard sur l'accueil (D9), au
   téléphone et au
   bureau.
5. Tests : pytest, vitest, e2e dont un prêt saisi hors ligne puis rejoué ;
   score CRAP ; recensement des `data-testid`.
6. Recette sur le staging, décisions, CHANGELOG, mise en production.
