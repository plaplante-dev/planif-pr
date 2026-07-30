/**
 * Paramètres système de Planif-PR
 * Pas d'écran de gestion — modifier directement en base de données si besoin.
 *
 * Table: parametres
 *   cle   TEXT PRIMARY KEY
 *   valeur TEXT NOT NULL
 *
 * Paramètres disponibles :
 *   seuil_equite_plages_restantes  (défaut: 5)
 *     À l'étape 3 de la génération, les PR ayant plus de N plages restantes
 *     sont considérés comme équivalents et ordonnés aléatoirement.
 */

import { neon } from "@neondatabase/serverless";

let _cache: Record<string, string> | null = null;

export async function getParams(): Promise<Record<string, string>> {
  if (_cache) return _cache;
  try {
    const sql = neon(process.env.DATABASE_URL!);
    // Créer la table si elle n'existe pas
    await sql`
      CREATE TABLE IF NOT EXISTS parametres (
        cle   TEXT PRIMARY KEY,
        valeur TEXT NOT NULL
      )
    `;
    // Insérer les valeurs par défaut si absentes
    await sql`
      INSERT INTO parametres (cle, valeur)
      VALUES ('seuil_equite_plages_restantes', '5')
      ON CONFLICT (cle) DO NOTHING
    `;
    const rows = await sql`SELECT cle, valeur FROM parametres`;
    _cache = Object.fromEntries(rows.map((r: any) => [r.cle, r.valeur]));
    return _cache;
  } catch {
    // En mode dev (SQLite) ou si la DB est inaccessible — retourner les défauts
    return { seuil_equite_plages_restantes: "5" };
  }
}

export async function getSeuilEquite(): Promise<number> {
  const p = await getParams();
  return parseInt(p.seuil_equite_plages_restantes ?? "5", 10);
}

// Invalider le cache (utile si un paramètre est modifié en cours d'exécution)
export function invalidateParamsCache() {
  _cache = null;
}
