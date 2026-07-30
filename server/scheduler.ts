import { storage } from "./storage";
import { getSeuilEquite } from "./params";
import type { InsertAssignation } from "@shared/schema";

// ─── Types internes ────────────────────────────────────────────────────────────

interface Plage {
  date: string;
  plage: "jour" | "nuit";
  key: string; // `${date}_${plage}`
}

interface PRInfo {
  id: number;
  nom: string;
  niveauConfiance: "bas" | "moyen" | "élevé";
  direction: boolean;
  plagesMinimum: number;
  dispos: Set<string>;         // clés de plages disponibles
  assigned: Set<string>;       // clés de plages assignées
}

interface PlageState {
  key: string;
  date: string;
  plage: "jour" | "nuit";
  userId1: number | null;
  userId2: number | null;
  popularite: number;          // nb de PR actifs disponibles pour cette plage
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function getDow(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).getDay(); // 0=Dim … 6=Sam
}

function isWeekdayJour(p: Plage): boolean {
  if (p.plage !== "jour") return false;
  const dow = getDow(p.date);
  return dow >= 1 && dow <= 5;
}

/**
 * Détermine si un PR peut être ajouté à une plage, selon la règle de compatibilité
 * des niveaux de confiance.
 *
 * Tableau de compatibilité (PR à assigner vs ce qui est déjà dans la plage) :
 *   Bas   + Élevé  → ✅
 *   Bas   + Moyen  → ❌
 *   Bas   + Bas    → ❌
 *   Bas   + vide   → ✅
 *   Moyen + Élevé  → ✅
 *   Moyen + Moyen  → ✅
 *   Moyen + Bas    → ❌
 *   Moyen + vide   → ✅
 *   Élevé + tout   → ✅
 */
function isCompatible(pr: PRInfo, plage: PlageState, prMap: Map<number, PRInfo>): boolean {
  const existing = [plage.userId1, plage.userId2]
    .filter((id): id is number => id !== null)
    .map(id => prMap.get(id)!);

  if (pr.niveauConfiance === "élevé") return true;

  if (pr.niveauConfiance === "moyen") {
    // Moyen ne peut pas être avec un Bas déjà assigné
    return !existing.some(e => e.niveauConfiance === "bas");
  }

  // Bas ne peut être qu'avec un Élevé
  if (pr.niveauConfiance === "bas") {
    return existing.every(e => e.niveauConfiance === "élevé");
  }

  return true;
}

/**
 * Plages "restantes" pour un PR à l'étape 3.
 * = dispos non encore assignées à lui, sur des plages pas encore pleines,
 *   et compatibles avec son niveau de confiance.
 */
function plagesRestantes(pr: PRInfo, plageMap: Map<string, PlageState>, prMap: Map<number, PRInfo>): PlageState[] {
  const result: PlageState[] = [];
  for (const key of pr.dispos) {
    if (pr.assigned.has(key)) continue;
    const ps = plageMap.get(key);
    if (!ps) continue;
    if (ps.userId1 !== null && ps.userId2 !== null) continue; // plage pleine
    if (!isCompatible(pr, ps, prMap)) continue;
    result.push(ps);
  }
  return result;
}

// ─── Export principal ──────────────────────────────────────────────────────────

export interface HoraireResult {
  assignations: InsertAssignation[];
  warnings: string[];
}

export async function generateHoraire(periodeId: number): Promise<HoraireResult> {
  const periode = await storage.getPeriodeById(periodeId);
  if (!periode) throw new Error("Période introuvable");

  const allUsers = (await storage.getAllUsers()).filter(
    u => u.statut === "actif" && u.role === "pr"
  );
  const dispos = await storage.getDisponibilitesByPeriode(periodeId);
  const seuilEquite = await getSeuilEquite();

  // ── Validations initiales ────────────────────────────────────────────────────
  if (allUsers.length === 0) {
    throw new Error("Aucun PR actif. Ajoutez des premiers répondants avant de générer un horaire.");
  }
  if (dispos.length === 0) {
    throw new Error("Aucune disponibilité saisie pour cette période.");
  }
  const usersWithDispo = new Set(dispos.map(d => d.userId));
  if (usersWithDispo.size < 2) {
    throw new Error(`Seulement ${usersWithDispo.size} PR a saisi des disponibilités. Il en faut au minimum 2.`);
  }

  // ── Construire la liste de toutes les plages ─────────────────────────────────
  const [sy, sm, sd] = periode.dateDebut.split("-").map(Number);
  const [ey, em, ed] = periode.dateFin.split("-").map(Number);
  const start = new Date(sy, sm - 1, sd);
  const end   = new Date(ey, em - 1, ed);

  const allPlages: Plage[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const dateStr = d.toISOString().split("T")[0]; // YYYY-MM-DD (local new Date ok ici car on itère)
    // Re-format to avoid TZ issues
    const dd = d.getDate().toString().padStart(2, "0");
    const mm = (d.getMonth() + 1).toString().padStart(2, "0");
    const yy = d.getFullYear();
    const ds = `${yy}-${mm}-${dd}`;
    allPlages.push({ date: ds, plage: "jour", key: `${ds}_jour` });
    allPlages.push({ date: ds, plage: "nuit", key: `${ds}_nuit` });
  }

  // ── Construire la map des PR ─────────────────────────────────────────────────
  const prMap = new Map<number, PRInfo>();
  for (const u of allUsers) {
    prMap.set(u.id, {
      id: u.id,
      nom: u.nom,
      niveauConfiance: u.niveauConfiance as "bas" | "moyen" | "élevé",
      direction: (u as any).direction ?? false,
      plagesMinimum: u.plagesMinimum ?? 0,
      dispos: new Set(dispos.filter(d => d.userId === u.id).map(d => `${d.date}_${d.plage}`)),
      assigned: new Set(),
    });
  }

  // ── Construire la map des états de plages ────────────────────────────────────
  const plageMap = new Map<string, PlageState>();
  for (const p of allPlages) {
    const popularite = allUsers.filter(u => {
      const pr = prMap.get(u.id)!;
      return pr.dispos.has(p.key);
    }).length;
    plageMap.set(p.key, {
      key: p.key,
      date: p.date,
      plage: p.plage,
      userId1: null,
      userId2: null,
      popularite,
    });
  }

  // Helper : assigner un PR à une plage
  function assign(pr: PRInfo, ps: PlageState) {
    if (ps.userId1 === null) {
      ps.userId1 = pr.id;
    } else {
      ps.userId2 = pr.id;
    }
    pr.assigned.add(ps.key);
  }

  const warnings: string[] = [];

  // ════════════════════════════════════════════════════════════════════════════
  // ÉTAPE 1 — Assigner 1 PR Direction par plage jour lun-ven
  // ════════════════════════════════════════════════════════════════════════════
  const weekdayJourPlages = allPlages.filter(p => isWeekdayJour(p));
  const directionPRs = [...prMap.values()].filter(pr => pr.direction);

  for (const plage of weekdayJourPlages) {
    const ps = plageMap.get(plage.key)!;
    const available = shuffle(directionPRs.filter(pr => pr.dispos.has(plage.key)));
    if (available.length > 0) {
      assign(available[0], ps);
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // ÉTAPE 2 — Assignation du minimum de plages pour chaque PR
  // ════════════════════════════════════════════════════════════════════════════

  // Trier par nombre de dispos croissant, à égalité → aléatoire
  const prsByDispos = shuffle([...prMap.values()]).sort(
    (a, b) => a.dispos.size - b.dispos.size
  );

  for (const pr of prsByDispos) {
    const needed = pr.plagesMinimum - pr.assigned.size;
    if (needed <= 0) continue;

    // Plages disponibles, compatibles, pas encore pleines, pas déjà assignées à ce PR
    const candidates = [...pr.dispos]
      .map(key => plageMap.get(key)!)
      .filter(ps =>
        ps &&
        !pr.assigned.has(ps.key) &&
        (ps.userId1 === null || ps.userId2 === null) &&
        isCompatible(pr, ps, prMap)
      );

    // Trier par popularité croissante (moins populaire = plus prioritaire), à égalité → aléatoire
    const sorted = shuffle(candidates).sort((a, b) => a.popularite - b.popularite);

    let assigned = 0;
    for (const ps of sorted) {
      if (assigned >= needed) break;
      assign(pr, ps);
      assigned++;
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // ÉTAPE 3 — Assignation des plages restantes (round-robin)
  // ════════════════════════════════════════════════════════════════════════════

  let progress = true;
  while (progress) {
    progress = false;

    const allPRs = [...prMap.values()];
    const totalAssigned = allPRs.reduce((s, pr) => s + pr.assigned.size, 0);
    const moyenne = allPRs.length > 0 ? totalAssigned / allPRs.length : 0;

    // Séparer les plages incomplètes (1 PR) des plages vides (0 PR)
    // Les plages incomplètes doivent être complétées en priorité, sans contrainte d'équité
    const plagesIncompletes = [...plageMap.values()].filter(
      ps => ps.userId1 !== null && ps.userId2 === null
    );
    const plagesVides = [...plageMap.values()].filter(
      ps => ps.userId1 === null && ps.userId2 === null
    );

    // SOUS-ÉTAPE A : Compléter les plages incomplètes (1 PR → 2 PR)
    // Aucune contrainte d'équité ici — on doit combler ces plages
    for (const ps of plagesIncompletes) {
      // Trouver un PR compatible disponible pour cette plage
      const candidates = shuffle([...prMap.values()]).filter(pr =>
        pr.dispos.has(ps.key) &&
        !pr.assigned.has(ps.key) &&
        isCompatible(pr, ps, prMap)
      );
      if (candidates.length === 0) continue;
      // Trier par assignations croissantes pour l'équité
      candidates.sort((a, b) => a.assigned.size - b.assigned.size);
      assign(candidates[0], ps);
      progress = true;
    }

    // SOUS-ÉTAPE B : Combler les plages vides avec Option A (équité)
    // Calculer les plages restantes pour chaque PR (plages vides uniquement)
    const prWithRestantes = allPRs
      .map(pr => ({
        pr,
        restantes: plagesRestantes(pr, plageMap, prMap).filter(
          ps => ps.userId1 === null && ps.userId2 === null
        ),
        assignCount: pr.assigned.size,
      }))
      .filter(x => x.restantes.length > 0 && x.assignCount <= moyenne);

    if (prWithRestantes.length === 0) {
      // Si aucun PR sous la moyenne mais il reste des plages vides,
      // lever la contrainte pour ne pas bloquer indéfiniment
      const prSansContrainte = allPRs
        .map(pr => ({
          pr,
          restantes: plagesRestantes(pr, plageMap, prMap).filter(
            ps => ps.userId1 === null && ps.userId2 === null
          ),
          assignCount: pr.assigned.size,
        }))
        .filter(x => x.restantes.length > 0);
      if (prSansContrainte.length === 0) break;

      const normalise = (n: number) => Math.min(n, seuilEquite + 1);
      const sorted = shuffle(prSansContrainte).sort(
        (a, b) => normalise(a.restantes.length) - normalise(b.restantes.length)
      );
      for (const { pr } of sorted) {
        const freshRestantes = plagesRestantes(pr, plageMap, prMap)
          .filter(ps => ps.userId1 === null && ps.userId2 === null);
        if (freshRestantes.length === 0) continue;
        const sortedPlages = shuffle(freshRestantes).sort((a, b) => a.popularite - b.popularite);
        assign(pr, sortedPlages[0]);
        progress = true;
      }
      continue;
    }

    // Trier : plages restantes croissantes; ceux avec > seuilEquite considérés égaux → aléatoire
    const normalise = (n: number) => Math.min(n, seuilEquite + 1);
    const sorted = shuffle(prWithRestantes).sort(
      (a, b) => normalise(a.restantes.length) - normalise(b.restantes.length)
    );

    // Un tour : chaque PR éligible reçoit 1 plage vide
    for (const { pr } of sorted) {
      const freshRestantes = plagesRestantes(pr, plageMap, prMap)
        .filter(ps => ps.userId1 === null && ps.userId2 === null);
      if (freshRestantes.length === 0) continue;

      const currentMoyenne = allPRs.reduce((s, p) => s + p.assigned.size, 0) / allPRs.length;
      if (pr.assigned.size > currentMoyenne) continue;

      const sortedPlages = shuffle(freshRestantes).sort((a, b) => a.popularite - b.popularite);
      assign(pr, sortedPlages[0]);
      progress = true;
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // Construire le résultat final (une entrée par plage, même vide)
  // ════════════════════════════════════════════════════════════════════════════

  const result: InsertAssignation[] = allPlages.map(p => {
    const ps = plageMap.get(p.key)!;
    return {
      periodeId,
      date: p.date,
      plage: p.plage,
      userId1: ps.userId1,
      userId2: ps.userId2,
    };
  });

  // ── Avertissements ───────────────────────────────────────────────────────────
  const emptyPlages  = result.filter(r => r.userId1 === null && r.userId2 === null).length;
  const singlePRPlages = result.filter(r => r.userId1 !== null && r.userId2 === null).length;
  const totalPlages  = result.length;

  if (emptyPlages > 0) {
    warnings.push(
      `${emptyPlages} plage(s) sur ${totalPlages} n'ont aucun PR disponible et apparaîtront vides dans l'horaire.`
    );
  }
  if (singlePRPlages > 0) {
    warnings.push(
      `${singlePRPlages} plage(s) n'ont qu'un seul PR assigné (contraintes de disponibilité ou de niveau de confiance).`
    );
  }

  // Vérifier les PR dont le minimum n'a pas été atteint
  for (const pr of prMap.values()) {
    if (pr.assigned.size < pr.plagesMinimum) {
      warnings.push(
        `${pr.nom} : minimum de ${pr.plagesMinimum} plage(s) non atteint (${pr.assigned.size} assignée(s)) — disponibilités ou contraintes insuffisantes.`
      );
    }
  }

  // Vérifier les plages jour semaine sans PR Direction
  const weekdayJourSansDirection = weekdayJourPlages.filter(p => {
    const ps = plageMap.get(p.key)!;
    const ids = [ps.userId1, ps.userId2].filter((id): id is number => id !== null);
    return !ids.some(id => prMap.get(id)?.direction);
  });
  if (weekdayJourSansDirection.length > 0) {
    warnings.push(
      `${weekdayJourSansDirection.length} plage(s) de jour en semaine sans PR Direction (aucun disponible).`
    );
  }

  return { assignations: result, warnings };
}
