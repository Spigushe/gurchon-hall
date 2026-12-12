# Étude de la saisie d'une carte par photo (gurchon-card-scan)

> Statut : étude en cours, hors lot ; piste de la réserve prévue pour une version majeure (décision de l'utilisateur du 2026-12-12)
> Lot : aucun, projet annexe
> Voir aussi : [roadmap.md](../../roadmap.md) (fiche « Saisir une carte par photo (OCR) »), [card-scan/README.md](../../../card-scan/README.md)

Journal des mesures de la librairie `card-scan/` (paquet `gurchon-card-scan`),
tenu par l'agent `card-scan` selon la skill `etude-ocr`. Chaque essai y entre
avec sa date, son jeu de photos, ses taux et la décision prise. Les photos et les
rapports complets restent hors du dépôt.

## Décisions de cadrage

| Date | Décision |
| --- | --- |
| 2026-12-12 | Version majeure : la piste ajoute une façon nouvelle de remplir la collection. |
| 2026-12-12 | Tout en local : lecture sur l'appareil, aucun service externe, aucune photo envoyée. |
| 2026-12-12 | Un formulaire par scan : scanner trois fois la même carte ouvre trois formulaires. |
| 2026-12-12 | Une librairie à part, `card-scan/`, du début de l'étude jusqu'à la mise en production. |
| 2026-12-12 | Une CI temporaire, `.github/workflows/card-scan.yml`, qui ne tourne que pour la branche `feat/card-scan`, au push et sur les PR qui la visent (types, tests, liens de la documentation). À la mise en production, ses jobs entrent dans `ci.yml` et le fichier est supprimé. |
| 2026-12-12 | Les itérations passent de préférence par une PR : une branche `card-scan/<sujet>` partie de `feat/card-scan`, une PR vers `feat/card-scan`, la CI temporaire comme contrôle. L'utilisateur pousse, ouvre et fusionne les PR. |
| 2026-12-12 | `ci.yml` ne tourne plus sur les PR qui visent `feat/card-scan` (`branches-ignore` sous `pull_request`), pour que les itérations ne relancent pas le backend et les e2e. Exclusion à retirer à la mise en production, avec la fusion de `card-scan.yml`. |

## Mesures

### 2026-12-12 : mesure de départ, deux cartes

Jeu : la première photo de l'utilisateur, deux cartes françaises récentes
(Conditionnement, New Blood ; Fiorenza Savona, Promo de 2021), recadrées une à
une. Moteur : Tesseract.js 7, modèles `eng` et `fra`, sans réglage. Catalogue :
krcg du jour, 4 212 cartes, 5 955 noms indexés.

| Taux | Valeur |
| --- | --- |
| `cardTop1` | 1 (2 sur 2) |
| `cardTop3` | 1 |
| `setTop1` | 0,5 (1 sur 2) |
| `copyrightRead` | 0 |
| `languageCorrect` | 1 |
| `ocrMsMean` | 2 455 ms sur PC, premier appel compris |

Les deux titres sont lus exactement, y compris le petit titre anglais
« Conditioning ». Aucune ligne de copyright n'est lisible, même recadrée et
agrandie à la main : l'extension tombe donc sur l'ordre par défaut, la plus
récente en tête. C'est juste pour Conditioning (New Blood est sa dernière
impression) et faux pour Fiorenza Savona (Promo Pack 3 passe devant la promo
de 2021). Le rapprochement prend 0,8 s sur PC contre les 5 955 noms.

Décision : deux photos ne mesurent rien, elles servent à vérifier que la chaîne
fonctionne de bout en bout. Prochaines étapes : constituer le jeu d'étude d'au
moins trente photos (skill `etude-ocr`), puis préfiltrer le rapprochement.

## Questions ouvertes

- Symboles d'extension : l'utilisateur peut les demander à l'éditeur. À savoir
  avant de s'en servir : sur quelles impressions ils figurent (aucun n'est
  visible sur les deux cartes de la première photo), si un symbole désigne une
  seule extension krcg, et si on a le droit de les embarquer dans l'application.
- Cartes anciennes : leur ligne de droits (White Wolf, Wizards of the Coast) et
  la présence du titre anglais sous un titre traduit restent à observer.
- Temps de lecture sur un vrai téléphone, et poids des modèles à télécharger.
- Images de krcg (relevé du 2026-12-12) : image anglaise par impression
  (`card/set/<extension>/`), images par langue sans extension (`card/fr/`,
  `card/es/`, `card/pt/`), archive `_all_cards.zip` de 255 Mo, aucune image par
  extension et par langue. Matière possible pour l'empreinte de l'illustration,
  pour l'entraînement et pour un jeu de cartes traduites ; droits à vérifier
  avant tout usage dans l'application.
