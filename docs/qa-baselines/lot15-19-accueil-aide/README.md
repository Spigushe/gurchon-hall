# Lot 15 et Lot 19 : captures de l'accueil guidé, de l'aide et des tutoriels

> Statut : relevé du 2026-12-27, sur la branche `feat/accueil-guide`
> Lot : 15 (accueil) et 19 (centre d'aide, tutoriels)
> Voir aussi : [decisions du Lot 19](../../lots/19-aide-utilisateur/decisions.md), [decisions du Lot 15](../../lots/15-accueil/decisions.md)

Sept écrans à 390 × 844 (`mobile-390x844/`) et à 1440 × 900 (`desktop-1440x900/`),
pour un compte neuf : accueil au premier lancement avec la proposition du tour,
centre d'aide, deux étapes du tour « Découvrir l'application », un article, deux
étapes du tour « Ajouter une carte à sa collection » (feuille d'ajout ouverte).

Prises avec Chromium sur le serveur de développement, contre une base jetable
migrée à `d4b7e2a91c6f`, le catalogue de dix cartes de `backend/tests/fixtures` et
un compte de test, sans service worker. Aucun élément de `backend/vtes.db`.

À lire avec deux réserves : `01-accueil-premier-lancement.png` est une capture de
page entière, si bien que la barre d'onglets fixe du téléphone s'y retrouve au
milieu de la page, ce qu'elle ne fait pas à l'écran ; et `05-article-ma-collection.png`
montre « Relancer le tour guidé » au bureau, le tour ayant été terminé avant dans la
même session, et « Lancer le tour guidé » au téléphone.
