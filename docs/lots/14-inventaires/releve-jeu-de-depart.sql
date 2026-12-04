-- Relevé du jeu de départ du staging (Lot 14, recette, section 2).
--
-- Lecture seule. Vaut avant comme après R20 : les entrées d'une même carte
-- × langue × extension sont additionnées sur tous les rangements, et un deck
-- compte s'il n'est pas supprimé, archivé compris. Juste après la montée,
-- avant toute saisie, il doit rendre exactement les mêmes lignes qu'avant.
--
-- Remplacer A_REMPLACER par le pseudo du compte de recette (ligne PSEUDO).
WITH compte AS (
  SELECT id FROM user_account WHERE username = 'A_REMPLACER'  -- PSEUDO
),
possede AS (
  SELECT k.card_id, k.language_code, k.card_set_id,
         sum(k.quantity_owned) AS possede,
         group_concat(k.notes, ' / ') AS notes
    FROM card_copy k JOIN compte u ON k.user_id = u.id
   GROUP BY k.card_id, k.language_code, k.card_set_id
),
joue AS (
  SELECT l.card_id, l.language_code, l.card_set_id,
         sum(l.quantity - l.proxy_quantity) AS joue,
         sum(l.proxy_quantity) AS proxies
    FROM deck_card l
    JOIN deck d ON d.id = l.deck_id AND d.deleted_at IS NULL
    JOIN compte u ON l.user_id = u.id
   GROUP BY l.card_id, l.language_code, l.card_set_id
),
cle AS (
  SELECT card_id, language_code, card_set_id FROM possede
  UNION
  SELECT card_id, language_code, card_set_id FROM joue
)
SELECT c.name AS carte, k.language_code AS langue, s.abbrev AS ext,
       coalesce(p.possede, 0) AS possede,
       coalesce(j.joue, 0) AS joue,
       coalesce(p.possede, 0) - coalesce(j.joue, 0) AS libre,
       coalesce(j.proxies, 0) AS proxies,
       coalesce(p.notes, '') AS notes
  FROM cle k
  JOIN card c ON c.id = k.card_id
  JOIN card_set s ON s.id = k.card_set_id
  LEFT JOIN possede p USING (card_id, language_code, card_set_id)
  LEFT JOIN joue j USING (card_id, language_code, card_set_id)
 WHERE c.name IN ('Govern the Unaligned', 'Deflection', 'Blood Doll',
                  'Majesty', 'Conditioning', 'Anson')
 ORDER BY c.name, s.abbrev, k.language_code;
