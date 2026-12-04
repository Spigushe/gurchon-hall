-- Rapprochement d'une base avant et après R20 (af86e280b054), Lot 14, étape F.
--
-- La base migrée est `main`, la copie d'avant est attachée sous `avant`.
-- Les deux s'ouvrent en lecture seule. Mode d'emploi et commande dans
-- `docs/lots/14-inventaires/recette.md`, section « Rapprocher avant et après R20 ».
--
-- Une seule ligne de compteurs. Attendu : 0 partout, sauf `entrees` et
-- `comptes`, à recopier dans la checklist.
SELECT
  (SELECT count(*) FROM avant.card_copy) AS entrees,
  (SELECT count(*) FROM avant.user_account) AS comptes,
  -- Une entrée d'avant absente après, ou changée (quantité, note).
  (SELECT count(*) FROM (
     SELECT user_id, card_id, language_code, card_set_id, quantity_owned, notes
       FROM avant.card_copy
     EXCEPT
     SELECT user_id, card_id, language_code, card_set_id, quantity_owned, notes
       FROM main.card_copy)) AS entrees_perdues_ou_changees,
  -- Une entrée après qui n'existait pas avant.
  (SELECT count(*) FROM (
     SELECT user_id, card_id, language_code, card_set_id, quantity_owned, notes
       FROM main.card_copy
     EXCEPT
     SELECT user_id, card_id, language_code, card_set_id, quantity_owned, notes
       FROM avant.card_copy)) AS entrees_en_trop,
  -- Une entrée hors du « Non rangé » de son propre compte.
  (SELECT count(*) FROM main.card_copy c
     LEFT JOIN main.inventory i ON i.id = c.inventory_id AND i.user_id = c.user_id
    WHERE i.kind IS NULL OR i.kind <> 'unsorted') AS entrees_hors_non_range,
  -- Un compte sans exactement un « Non rangé ».
  (SELECT count(*) FROM main.user_account a
    WHERE (SELECT count(*) FROM main.inventory i
            WHERE i.user_id = a.id AND i.kind = 'unsorted') <> 1) AS comptes_sans_non_range,
  -- Un rangement autre que « Non rangé » (aucun ne doit exister à la montée).
  (SELECT count(*) FROM main.inventory WHERE kind <> 'unsorted') AS autres_rangements,
  -- Un deck non supprimé (archivé compris) hors du « Non rangé » de son compte,
  -- ou un deck supprimé qui garde un rangement.
  (SELECT count(*) FROM main.deck d
     LEFT JOIN main.inventory i ON i.id = d.inventory_id AND i.user_id = d.user_id
    WHERE (d.deleted_at IS NULL AND (i.kind IS NULL OR i.kind <> 'unsorted'))
       OR (d.deleted_at IS NOT NULL AND d.inventory_id IS NOT NULL)) AS decks_mal_rattaches,
  -- Disponible (possédé moins exemplaires réels des decks non supprimés),
  -- entrée par entrée : avant, tous les decks du compte ; après, ceux qui
  -- puisent dans le rangement de l'entrée (A4 du plan).
  (SELECT count(*) FROM (
     SELECT c.user_id, c.card_id, c.language_code, c.card_set_id,
            c.quantity_owned - coalesce((
              SELECT sum(dc.quantity - dc.proxy_quantity)
                FROM avant.deck_card dc JOIN avant.deck d ON d.id = dc.deck_id
               WHERE d.deleted_at IS NULL AND dc.user_id = c.user_id
                 AND dc.card_id = c.card_id AND dc.language_code = c.language_code
                 AND dc.card_set_id = c.card_set_id), 0)
       FROM avant.card_copy c
     EXCEPT
     SELECT c.user_id, c.card_id, c.language_code, c.card_set_id,
            c.quantity_owned - coalesce((
              SELECT sum(dc.quantity - dc.proxy_quantity)
                FROM main.deck_card dc JOIN main.deck d ON d.id = dc.deck_id
               WHERE d.deleted_at IS NULL AND d.inventory_id = c.inventory_id
                 AND dc.user_id = c.user_id
                 AND dc.card_id = c.card_id AND dc.language_code = c.language_code
                 AND dc.card_set_id = c.card_set_id), 0)
       FROM main.card_copy c)) AS disponibilites_changees,
  -- Une opération du journal qui aurait reçu un rangement à la recopie.
  (SELECT count(*) FROM main.sync_operation WHERE inventory_id IS NOT NULL) AS journal_avec_rangement;
