-- ============================================================
-- SCRIPT D'EXTRACTION — Planif-PR
-- Exécuter dans la console SQL de Neon (ou psql)
-- Génère des INSERT réutilisables pour toutes les tables
-- ============================================================

-- Désactiver les contraintes de clé étrangère temporairement
SET session_replication_role = replica;

-- ─── users ───────────────────────────────────────────────────
\echo '-- TABLE: users'
SELECT
  'INSERT INTO users (id, email, nom, matricule, telephone, mot_de_passe, niveau_confiance, plages_minimum, statut, role) VALUES (' ||
  id || ', ' ||
  quote_literal(email) || ', ' ||
  quote_literal(nom) || ', ' ||
  quote_literal(matricule) || ', ' ||
  quote_literal(telephone) || ', ' ||
  quote_literal(mot_de_passe) || ', ' ||
  quote_literal(niveau_confiance) || ', ' ||
  plages_minimum || ', ' ||
  quote_literal(statut) || ', ' ||
  quote_literal(role) ||
  ') ON CONFLICT (id) DO NOTHING;'
FROM users
ORDER BY id;

-- ─── periodes ────────────────────────────────────────────────
\echo '-- TABLE: periodes'
SELECT
  'INSERT INTO periodes (id, date_debut, date_fin, statut, created_at) VALUES (' ||
  id || ', ' ||
  quote_literal(date_debut) || ', ' ||
  quote_literal(date_fin) || ', ' ||
  quote_literal(statut) || ', ' ||
  quote_literal(COALESCE(created_at, '')) ||
  ') ON CONFLICT (id) DO NOTHING;'
FROM periodes
ORDER BY id;

-- ─── disponibilites ──────────────────────────────────────────
\echo '-- TABLE: disponibilites'
SELECT
  'INSERT INTO disponibilites (id, periode_id, user_id, date, plage) VALUES (' ||
  id || ', ' ||
  periode_id || ', ' ||
  user_id || ', ' ||
  quote_literal(date) || ', ' ||
  quote_literal(plage) ||
  ') ON CONFLICT (id) DO NOTHING;'
FROM disponibilites
ORDER BY id;

-- ─── assignations ────────────────────────────────────────────
\echo '-- TABLE: assignations'
SELECT
  'INSERT INTO assignations (id, periode_id, date, plage, user_id_1, user_id_2) VALUES (' ||
  id || ', ' ||
  periode_id || ', ' ||
  quote_literal(date) || ', ' ||
  quote_literal(plage) || ', ' ||
  user_id_1 || ', ' ||
  user_id_2 ||
  ') ON CONFLICT (id) DO NOTHING;'
FROM assignations
ORDER BY id;

-- ─── email_templates ─────────────────────────────────────────
\echo '-- TABLE: email_templates'
SELECT
  'INSERT INTO email_templates (id, type, contenu) VALUES (' ||
  id || ', ' ||
  quote_literal(type) || ', ' ||
  quote_literal(contenu) ||
  ') ON CONFLICT (id) DO NOTHING;'
FROM email_templates
ORDER BY id;

-- ─── smtp_config ─────────────────────────────────────────────
\echo '-- TABLE: smtp_config'
SELECT
  'INSERT INTO smtp_config (id, host, port, secure, "user", password, from_name, from_email) VALUES (' ||
  id || ', ' ||
  quote_literal(host) || ', ' ||
  port || ', ' ||
  secure || ', ' ||
  quote_literal("user") || ', ' ||
  quote_literal(password) || ', ' ||
  quote_literal(from_name) || ', ' ||
  quote_literal(from_email) ||
  ') ON CONFLICT (id) DO NOTHING;'
FROM smtp_config
ORDER BY id;

-- Réactiver les contraintes
SET session_replication_role = DEFAULT;

\echo '-- Export terminé'
