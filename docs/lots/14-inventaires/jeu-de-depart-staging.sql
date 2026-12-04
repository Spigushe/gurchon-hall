-- Jeu de départ du staging pour la recette du Lot 14 (partie en ligne).
--
-- À appliquer sur la base du staging encore en v1.2.2 (R19, f7a3c9e1b5d2),
-- avant de déployer la branche, pour que R20 convertisse quelque chose de
-- représentatif. Mode d'emploi : `docs/lots/14-inventaires/recette.md`,
-- section 2. Jamais sur la production.
--
-- Avant de lancer : remplacer A_REMPLACER par le pseudo du compte de recette
-- (ligne marquée PSEUDO ci-dessous).
--
-- Le script s'arrête sans rien écrire, sur une contrainte au nom explicite,
-- si la base n'est pas en R19, si le pseudo ne désigne pas un compte, si une
-- carte ou une extension manque au catalogue, ou si le compte a déjà une
-- entrée, une ligne de deck ou un deck « Recette R20 » sur les mêmes
-- impressions. Il ne se rejoue donc pas deux fois sur le même compte.
--
-- Ce qu'il écrit, pour un seul compte (12 exemplaires sur 7 entrées) :
--
--   carte                 langue  ext.   possédé  joué  libre  note
--   Govern the Unaligned  EN      Jyhad  2        1     1
--   Govern the Unaligned  FR      Jyhad  1        1     0
--   Deflection            EN      Jyhad  1        0     1
--   Deflection            EN      V5     2        0     2
--   Blood Doll            EN      V5     3        2     1      oui
--   Majesty               EN      V5     2        2     0
--   Anson                 EN      Jyhad  1        0     1
--
--   « Recette R20 en cours #9014 », brouillon, proxies permis :
--     Blood Doll 2, Majesty 1, Conditioning 1 en proxy (sans entrée) ;
--   « Recette R20 archivé #9014 », brouillon archivé :
--     Majesty 1, Govern the Unaligned EN 1 et FR 1 ;
--   « Recette R20 supprimé #9014 », archivé puis supprimé, liste figée dans
--     `deleted_deck_card` (Blood Doll 2, Deflection V5 1), qui ne réserve rien.
--
-- Les trois decks sont des brouillons : un deck actif doit être légal (douze
-- vampires, soixante cartes), et un brouillon réserve ses exemplaires réels
-- exactement comme un deck actif.

PRAGMA foreign_keys = ON;

CREATE TEMP TABLE recette_param (username TEXT NOT NULL, user_id INTEGER);
INSERT INTO recette_param (username) VALUES ('A_REMPLACER');  -- PSEUDO

CREATE TEMP TABLE recette_carte (
  cle TEXT PRIMARY KEY,
  nom TEXT NOT NULL,
  extension TEXT NOT NULL,
  card_id INTEGER,
  card_set_id INTEGER
);
INSERT INTO recette_carte (cle, nom, extension) VALUES
  ('GOV',   'Govern the Unaligned', 'Jyhad'),
  ('DEF_J', 'Deflection',           'Jyhad'),
  ('DEF_5', 'Deflection',           'V5'),
  ('DOLL',  'Blood Doll',           'V5'),
  ('MAJ',   'Majesty',              'V5'),
  ('COND',  'Conditioning',         'V5'),
  ('ANSON', 'Anson',                'Jyhad');

-- Les entrées à écrire : carte, langue, quantité, note.
CREATE TEMP TABLE recette_entree (
  cle TEXT NOT NULL,
  language_code TEXT NOT NULL,
  quantity_owned INTEGER NOT NULL,
  notes TEXT
);
INSERT INTO recette_entree VALUES
  ('GOV',   'EN', 2, NULL),
  ('GOV',   'FR', 1, NULL),
  ('DEF_J', 'EN', 1, NULL),
  ('DEF_5', 'EN', 2, NULL),
  ('DOLL',  'EN', 3, 'Recette R20 : note d''avant le lot'),
  ('MAJ',   'EN', 2, NULL),
  ('ANSON', 'EN', 1, NULL);

-- Les decks et leurs lignes. `supprime` : la liste va dans `deleted_deck_card`.
CREATE TEMP TABLE recette_deck (
  nom TEXT PRIMARY KEY,
  proxy_allowed INTEGER NOT NULL,
  archive INTEGER NOT NULL,
  supprime INTEGER NOT NULL
);
INSERT INTO recette_deck VALUES
  ('Recette R20 en cours',  1, 0, 0),
  ('Recette R20 archivé',   0, 1, 0),
  ('Recette R20 supprimé',  0, 1, 1);

CREATE TEMP TABLE recette_ligne (
  deck TEXT NOT NULL,
  cle TEXT NOT NULL,
  language_code TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  proxy_quantity INTEGER NOT NULL
);
INSERT INTO recette_ligne VALUES
  ('Recette R20 en cours',  'DOLL',  'EN', 2, 0),
  ('Recette R20 en cours',  'MAJ',   'EN', 1, 0),
  ('Recette R20 en cours',  'COND',  'EN', 1, 1),
  ('Recette R20 archivé',   'MAJ',   'EN', 1, 0),
  ('Recette R20 archivé',   'GOV',   'EN', 1, 0),
  ('Recette R20 archivé',   'GOV',   'FR', 1, 0),
  ('Recette R20 supprimé',  'DOLL',  'EN', 2, 0),
  ('Recette R20 supprimé',  'DEF_5', 'EN', 1, 0);

-- Résolution du compte, des cartes et des extensions.
UPDATE recette_param SET user_id = (
  SELECT a.id FROM user_account a WHERE a.username = recette_param.username);
UPDATE recette_carte SET card_id = (
  SELECT c.id FROM card c WHERE c.name = recette_carte.nom AND c.advanced = 0);
UPDATE recette_carte SET card_set_id = (
  SELECT s.id FROM card_set s
    JOIN card_printing p ON p.card_set_id = s.id AND p.card_id = recette_carte.card_id
   WHERE s.abbrev = recette_carte.extension);

-- Gardes : une contrainte qui échoue arrête le script avant toute écriture
-- dans la base, et son nom dit pourquoi.
CREATE TEMP TABLE recette_garde (
  revision INTEGER CONSTRAINT base_pas_en_r19_f7a3c9e1b5d2 CHECK (revision = 1),
  compte INTEGER CONSTRAINT pseudo_inconnu_remplacer_A_REMPLACER CHECK (compte = 1),
  homonymes INTEGER CONSTRAINT nom_de_carte_ambigu CHECK (homonymes = 0),
  cartes INTEGER CONSTRAINT carte_ou_extension_absente_du_catalogue CHECK (cartes = 0),
  deja INTEGER CONSTRAINT jeu_deja_present_sur_ce_compte CHECK (deja = 0)
);
INSERT INTO recette_garde VALUES (
  (SELECT count(*) FROM alembic_version WHERE version_num = 'f7a3c9e1b5d2'),
  (SELECT count(*) FROM user_account a JOIN recette_param p ON a.username = p.username),
  (SELECT count(*) FROM recette_carte r
    WHERE (SELECT count(*) FROM card c WHERE c.name = r.nom AND c.advanced = 0) > 1),
  (SELECT count(*) FROM recette_carte WHERE card_id IS NULL OR card_set_id IS NULL),
  (SELECT count(*) FROM card_copy k
     JOIN recette_param p ON k.user_id = p.user_id
     JOIN recette_carte r ON k.card_id = r.card_id AND k.card_set_id = r.card_set_id)
  + (SELECT count(*) FROM deck_card l
     JOIN deck d ON d.id = l.deck_id AND d.deleted_at IS NULL
     JOIN recette_param p ON l.user_id = p.user_id
     JOIN recette_carte r ON l.card_id = r.card_id AND l.card_set_id = r.card_set_id)
  + (SELECT count(*) FROM deck d JOIN recette_param p ON d.user_id = p.user_id
      WHERE d.name LIKE 'Recette R20%')
);

BEGIN;

INSERT INTO card_copy (user_id, card_id, language_code, card_set_id, quantity_owned, notes)
SELECT p.user_id, r.card_id, e.language_code, r.card_set_id, e.quantity_owned, e.notes
  FROM recette_entree e
  JOIN recette_carte r ON r.cle = e.cle
  CROSS JOIN recette_param p;

-- Horodatage au format qu'écrit l'application (microsecondes comprises).
INSERT INTO deck (user_id, name, discriminator, status, proxy_allowed,
                  archived_at, deleted_at, created_at, updated_at)
SELECT p.user_id, d.nom, '9014', 'draft', d.proxy_allowed,
       CASE WHEN d.archive THEN strftime('%Y-%m-%d %H:%M:%S', 'now') || '.000000' END,
       CASE WHEN d.supprime THEN strftime('%Y-%m-%d %H:%M:%S', 'now') || '.000000' END,
       strftime('%Y-%m-%d %H:%M:%S', 'now') || '.000000',
       strftime('%Y-%m-%d %H:%M:%S', 'now') || '.000000'
  FROM recette_deck d CROSS JOIN recette_param p;

INSERT INTO deck_card (deck_id, card_id, language_code, card_set_id, user_id,
                       quantity, proxy_quantity)
SELECT k.id, r.card_id, l.language_code, r.card_set_id, p.user_id,
       l.quantity, l.proxy_quantity
  FROM recette_ligne l
  JOIN recette_deck d ON d.nom = l.deck AND d.supprime = 0
  JOIN recette_carte r ON r.cle = l.cle
  CROSS JOIN recette_param p
  JOIN deck k ON k.user_id = p.user_id AND k.name = l.deck AND k.discriminator = '9014';

INSERT INTO deleted_deck_card (deck_id, card_id, language_code, card_set_id,
                               quantity, proxy_quantity)
SELECT k.id, r.card_id, l.language_code, r.card_set_id, l.quantity, l.proxy_quantity
  FROM recette_ligne l
  JOIN recette_deck d ON d.nom = l.deck AND d.supprime = 1
  JOIN recette_carte r ON r.cle = l.cle
  CROSS JOIN recette_param p
  JOIN deck k ON k.user_id = p.user_id AND k.name = l.deck AND k.discriminator = '9014';

COMMIT;
