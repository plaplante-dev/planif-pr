-- ============================================================
-- SCRIPT DE RÉINSERTION — Planif-PR
-- Coller ici les lignes INSERT générées par export_data.sql
-- puis exécuter dans la console SQL de Neon (ou psql)
-- ============================================================

-- Désactiver les contraintes de clé étrangère temporairement
SET session_replication_role = replica;

-- ─────────────────────────────────────────────────────────────
-- ÉTAPE 1 : Vider les tables (dans l'ordre pour éviter les
--            violations de clé étrangère) — OPTIONNEL
--            Décommenter si vous voulez repartir à zéro
-- ─────────────────────────────────────────────────────────────
-- TRUNCATE assignations, disponibilites, periodes, users,
--           email_templates, smtp_config RESTART IDENTITY CASCADE;


-- ─────────────────────────────────────────────────────────────
-- ÉTAPE 2 : Insérer les données
--            Coller ici les INSERT générés par export_data.sql
-- ─────────────────────────────────────────────────────────────

-- TABLE: users
-- INSERT INTO users (...) VALUES (...) ON CONFLICT (id) DO NOTHING;
-- ...

-- TABLE: periodes
-- INSERT INTO periodes (...) VALUES (...) ON CONFLICT (id) DO NOTHING;
-- ...

-- TABLE: disponibilites
-- INSERT INTO disponibilites (...) VALUES (...) ON CONFLICT (id) DO NOTHING;
-- ...

-- TABLE: assignations
-- INSERT INTO assignations (...) VALUES (...) ON CONFLICT (id) DO NOTHING;
-- ...

-- TABLE: email_templates
-- INSERT INTO email_templates (...) VALUES (...) ON CONFLICT (id) DO NOTHING;
-- ...

-- TABLE: smtp_config
-- INSERT INTO smtp_config (...) VALUES (...) ON CONFLICT (id) DO NOTHING;
-- ...


-- ─────────────────────────────────────────────────────────────
-- ÉTAPE 3 : Resynchroniser les séquences auto-increment
--            (OBLIGATOIRE après insertion avec IDs explicites)
-- ─────────────────────────────────────────────────────────────
SELECT setval(
  pg_get_serial_sequence('users', 'id'),
  COALESCE((SELECT MAX(id) FROM users), 0) + 1,
  false
);

SELECT setval(
  pg_get_serial_sequence('periodes', 'id'),
  COALESCE((SELECT MAX(id) FROM periodes), 0) + 1,
  false
);

SELECT setval(
  pg_get_serial_sequence('disponibilites', 'id'),
  COALESCE((SELECT MAX(id) FROM disponibilites), 0) + 1,
  false
);

SELECT setval(
  pg_get_serial_sequence('assignations', 'id'),
  COALESCE((SELECT MAX(id) FROM assignations), 0) + 1,
  false
);

SELECT setval(
  pg_get_serial_sequence('email_templates', 'id'),
  COALESCE((SELECT MAX(id) FROM email_templates), 0) + 1,
  false
);

SELECT setval(
  pg_get_serial_sequence('smtp_config', 'id'),
  COALESCE((SELECT MAX(id) FROM smtp_config), 0) + 1,
  false
);

-- Réactiver les contraintes
SET session_replication_role = DEFAULT;

-- Vérification rapide
SELECT 'users' AS table_name, COUNT(*) AS nb FROM users
UNION ALL SELECT 'periodes', COUNT(*) FROM periodes
UNION ALL SELECT 'disponibilites', COUNT(*) FROM disponibilites
UNION ALL SELECT 'assignations', COUNT(*) FROM assignations
UNION ALL SELECT 'email_templates', COUNT(*) FROM email_templates
UNION ALL SELECT 'smtp_config', COUNT(*) FROM smtp_config;
