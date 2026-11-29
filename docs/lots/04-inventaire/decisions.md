# Décisions : Lot 4, Inventaire par impression

> Statut : clos, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 4, Inventaire par impression
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 4 (plan et justification complète dans
`docs/lots/04-inventaire/plan.md`, décisions validées le 2026-09-24) :

- Le proxy est une propriété du deck. `deck.proxy_allowed` remplace
  `card_copy.proxy_allowed`. Les refus 409 suivent : ajout ou modification d'une ligne à
  proxies dans un deck qui ne les autorise pas, retrait de l'autorisation à un deck qui en
  joue. Le refus qui portait sur l'entrée de stock a disparu.
- L'extension élargit la clé primaire (D1). Pas de clé technique : le client hors
  ligne désigne une entrée par des valeurs qu'il connaît, et les chemins restent lisibles.
- Toute entrée pointe une impression réelle (D2). La FK composite vers
  `card_printing` sert de dernier filet ; avant elle, le service rend un 404 (ou
  `not_found` par `/sync`), comme pour une langue inconnue. Un exemplaire dont on ignore
  l'extension se range sous une impression plausible, corrigée plus tard.
- Une carte jouée en proxy entre sous sa dernière version (D2a). L'UI prend
  `latest_card_set_id`, calculé une seule fois côté serveur (`services/catalog.py`) :
  date la plus récente des occurrences de l'impression, à défaut celle de l'extension,
  puis extension datée avant extension sans date, puis abréviation par ordre
  alphabétique. Le miroir local stocke la valeur au lieu de la recalculer, pour ne pas
  ouvrir d'écart entre en ligne et hors ligne comme celui de `fold_text`. C'est une
  valeur par défaut, pas une contrainte. La justification d'origine parlait d'une entrée
  de collection à 0 exemplaire : depuis `f3a91c47b2de`, une ligne tout-proxy n'en crée
  aucune, et c'est la **ligne de deck** qui a besoin de cette extension par défaut —
  l'extension reste dans sa clé, il faut bien en choisir une.
- Extension tampon pour une carte sans impression (D2b, D2c). L'import la crée au
  besoin (`is_placeholder`), la signale dans son rapport et en avertissement sans échouer,
  et la retire au rejeu une fois krcg corrigé si aucune entrée de stock ne l'utilise. C'est
  la seule suppression que l'import s'autorise. Aucune carte n'est concernée aujourd'hui.
- Aucune conversion de données (D3). La base ne contenait ni stock ni deck : les
  migrations refusent de tourner sur des tables non vides plutôt que de porter un code de
  conversion jamais exécuté. Choix de pilote, à ne pas reproduire sur Barrin.
- Pas de compatibilité avec l'ancienne file (D4). `card_set_id` est obligatoire dans
  toutes les écritures. Côté client, la base Dexie monte en versions 3 puis 4 : IndexedDB
  ne change pas la clé primaire d'un magasin existant, il faut le supprimer puis le
  recréer. Les miroirs sont vidés et rechargés, la file et `settled` ne sont pas
  réécrites. La marche à suivre sur une base en service (champ d'abord facultatif, le
  temps de vider les files) est décrite pour Barrin dans `frontend/src/offline/README.md`.
- La source reste krcg, avec ses extensions (D6). vtescsv a été évalué puis écarté.
  Limite acceptée : les 26 cartes qui ont plusieurs promos distinctes n'ont qu'une
  impression `Promo`, et leurs exemplaires promo se confondent dans le stock.

Limites connues à la clôture du Lot 4 :

- Les identifiants du catalogue sont devenus des références. L'import garde ceux des
  extensions et des impressions d'un rejeu à l'autre (vérifié sur la base de
  développement le 2026-09-25), mais un renommage d'abréviation chez krcg recréerait
  l'extension et laisserait orphelines les entrées de stock de l'ancienne.
- **Deux révisions de plus ne se rejouent pas hors ligne** (`upgrade head --sql`), à cause
  du mode batch ; le `xfail` existant couvre la plage, puisqu'il vise la tête.
- **Le handoff de design ne connaît pas l'extension** : l'UI du Lot 4 se contente d'un
  champ fonctionnel, le Lot 5 devra l'intégrer (noté dans `docs/lots/05-design-mobile/plan.md`).
- Sous OneDrive, uv et Playwright demandent une précaution. Les liens physiques de uv
  échouent dans le dossier synchronisé (`UV_LINK_MODE=copy`). Les fichiers que OneDrive
  n'a pas réécrits localement apparaissent à Node comme des liens symboliques, et
  Playwright les ignore sans prévenir : un run e2e n'est vert qu'avec le bon nombre de
  tests.
