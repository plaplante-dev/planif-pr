import express from "express";
import serverless from "serverless-http";
import { storage, initDb } from "../../server/storage";
import { generateHoraire } from "../../server/scheduler";
import { sendDisponibiliteEmail, sendRappelEmail, sendHoraireEmail, sendHoraireEmailToUsers, createTransporter, getEmailRecipients, sendOneEmail } from "../../server/email";

const app = express();
app.use(express.json());

// Track whether DB is initialized (within this Lambda warm instance)
let dbReady = false;
async function ensureDb() {
  if (!dbReady) {
    await initDb();
    dbReady = true;
  }
}

// ─── Auth ─────────────────────────────────────────────────────────────────────
app.post("/api/auth/login", async (req, res) => {
  await ensureDb();
  const { email, motDePasse } = req.body;
  if (!email || !motDePasse) return res.status(400).json({ error: "Champs requis" });
  const user = await storage.getUserByEmail(email);
  if (!user || user.motDePasse !== motDePasse) {
    return res.status(401).json({ error: "Courriel ou mot de passe invalide" });
  }
  if (user.statut === "inactif") return res.status(403).json({ error: "Compte inactif" });
  const { motDePasse: _, ...safeUser } = user;
  res.json({ user: safeUser });
});

// ─── Users ────────────────────────────────────────────────────────────────────
app.get("/api/users", async (_req, res) => {
  await ensureDb();
  const all = (await storage.getAllUsers()).map(({ motDePasse, ...u }) => u);
  res.json(all);
});

app.get("/api/users/:id", async (req, res) => {
  await ensureDb();
  const user = await storage.getUserById(Number(req.params.id));
  if (!user) return res.status(404).json({ error: "Utilisateur introuvable" });
  const { motDePasse, ...safe } = user;
  res.json(safe);
});

app.post("/api/users", async (req, res) => {
  await ensureDb();
  try {
    const data = req.body;
    if (await storage.getUserByEmail(data.email)) return res.status(409).json({ error: "Courriel déjà utilisé" });
    if (await storage.getUserByMatricule(data.matricule)) return res.status(409).json({ error: "Matricule déjà utilisé" });
    const user = await storage.createUser(data);
    const { motDePasse, ...safe } = user;
    res.status(201).json(safe);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

app.put("/api/users/:id", async (req, res) => {
  await ensureDb();
  try {
    const user = await storage.updateUser(Number(req.params.id), req.body);
    if (!user) return res.status(404).json({ error: "Utilisateur introuvable" });
    const { motDePasse, ...safe } = user;
    res.json(safe);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

app.delete("/api/users/:id", async (req, res) => {
  await ensureDb();
  await storage.deleteUser(Number(req.params.id));
  res.json({ ok: true });
});

// ─── Périodes ─────────────────────────────────────────────────────────────────
app.get("/api/periodes", async (_req, res) => {
  await ensureDb();
  res.json(await storage.getAllPeriodes());
});

app.get("/api/periodes/latest", async (_req, res) => {
  await ensureDb();
  const p = await storage.getLatestPeriode();
  if (!p) return res.status(404).json({ error: "Aucune période" });
  res.json(p);
});

app.get("/api/periodes/:id", async (req, res) => {
  await ensureDb();
  // Guard: don't match sub-routes
  if (isNaN(Number(req.params.id))) return res.status(400).json({ error: "ID invalide" });
  const p = await storage.getPeriodeById(Number(req.params.id));
  if (!p) return res.status(404).json({ error: "Période introuvable" });
  res.json(p);
});

app.post("/api/periodes", async (req, res) => {
  await ensureDb();
  try {
    const { dateDebut, dateFin } = req.body;
    if (!dateDebut || !dateFin) return res.status(400).json({ error: "Dates requises" });
    if (dateDebut > dateFin) return res.status(400).json({ error: "Date début doit être avant date fin" });
    if (await storage.checkDateOverlap(dateDebut, dateFin)) {
      return res.status(409).json({ error: "Les dates se chevauchent avec une période existante" });
    }
    const p = await storage.createPeriode({ dateDebut, dateFin, statut: "brouillon" });
    res.status(201).json(p);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

app.put("/api/periodes/:id", async (req, res) => {
  await ensureDb();
  try {
    const id = Number(req.params.id);
    const { dateDebut, dateFin } = req.body;
    if (dateDebut && dateFin && await storage.checkDateOverlap(dateDebut, dateFin, id)) {
      return res.status(409).json({ error: "Les dates se chevauchent avec une période existante" });
    }
    const p = await storage.updatePeriode(id, req.body);
    if (!p) return res.status(404).json({ error: "Période introuvable" });
    res.json(p);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

app.delete("/api/periodes/:id", async (req, res) => {
  await ensureDb();
  await storage.deletePeriode(Number(req.params.id));
  res.json({ ok: true });
});

// ─── Email ────────────────────────────────────────────────────────────────────
app.post("/api/periodes/:id/envoyer-email", async (req, res) => {
  await ensureDb();
  try { res.json(await sendDisponibiliteEmail(Number(req.params.id))); }
  catch (e: any) { res.status(500).json({ error: e.message }); }
});

app.post("/api/periodes/:id/envoyer-rappel", async (req, res) => {
  await ensureDb();
  try {
    const periodeId = Number(req.params.id);
    // S'assurer que les IDs sont bien des numbers (pas des strings)
    const rawIds = req.body && Array.isArray(req.body.userIds) ? req.body.userIds : undefined;
    const userIds: number[] | undefined = rawIds ? rawIds.map((id: any) => Number(id)) : undefined;
    const periode = await storage.getPeriodeById(periodeId);
    if (periode?.statut === "publié" && userIds) {
      res.json(await sendHoraireEmailToUsers(periodeId, userIds));
    } else {
      res.json(await sendRappelEmail(periodeId, userIds));
    }
  }
  catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Nouveaux endpoints : un courriel à la fois (évite le timeout Netlify)
app.get("/api/periodes/:id/email-recipients", async (req, res) => {
  await ensureDb();
  try {
    const periodeId = Number(req.params.id);
    const type = (req.query.type as string) || "horaire";
    const rawIds = req.query.userIds ? String(req.query.userIds).split(",").map(Number) : undefined;
    res.json(await getEmailRecipients(periodeId, type as any, rawIds));
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

app.post("/api/periodes/:id/email-send-one", async (req, res) => {
  await ensureDb();
  try {
    const periodeId = Number(req.params.id);
    const { userId, type } = req.body;
    if (!userId || !type) return res.status(400).json({ error: "userId et type requis" });
    const result = await sendOneEmail(periodeId, Number(userId), type);
    res.json(result);
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// ─── Disponibilités ───────────────────────────────────────────────────────────
app.get("/api/periodes/:periodeId/disponibilites", async (req, res) => {
  await ensureDb();
  res.json(await storage.getDisponibilitesByPeriode(Number(req.params.periodeId)));
});

app.get("/api/periodes/:periodeId/disponibilites/:userId", async (req, res) => {
  await ensureDb();
  res.json(await storage.getDisponibilitesByUserPeriode(Number(req.params.userId), Number(req.params.periodeId)));
});

app.post("/api/periodes/:periodeId/disponibilites/:userId", async (req, res) => {
  await ensureDb();
  await storage.setDisponibilites(Number(req.params.userId), Number(req.params.periodeId), req.body.disponibilites || []);
  res.json({ ok: true });
});

// ─── Stats dashboard ──────────────────────────────────────────────────────────
app.get("/api/periodes/:periodeId/stats", async (req, res) => {
  await ensureDb();
  const periodeId = Number(req.params.periodeId);
  const activeUsers = (await storage.getAllUsers()).filter(u => u.statut === "actif" && u.role === "pr");
  const usersWithDispo = await storage.getUsersWithDisponibilites(periodeId);
  const withDispo = activeUsers.filter(u => usersWithDispo.includes(u.id));
  const withoutDispo = activeUsers.filter(u => !usersWithDispo.includes(u.id));
  res.json({
    total: activeUsers.length,
    avecDisponibilites: withDispo.length,
    sansDisponibilites: withoutDispo.length,
    pourcentage: activeUsers.length > 0 ? Math.round((withDispo.length / activeUsers.length) * 100) : 0,
    usersAvec: withDispo.map(({ motDePasse, ...u }) => u),
    usersSans: withoutDispo.map(({ motDePasse, ...u }) => u),
  });
});

// ─── Assignations / Horaire ───────────────────────────────────────────────────
app.get("/api/periodes/:periodeId/assignations", async (req, res) => {
  await ensureDb();
  res.json(await storage.getAssignationsByPeriode(Number(req.params.periodeId)));
});

app.post("/api/periodes/:periodeId/generer-horaire", async (req, res) => {
  await ensureDb();
  try {
    const periodeId = Number(req.params.periodeId);
    const { assignations: newAssignations, warnings } = await generateHoraire(periodeId);
    await storage.saveAssignations(periodeId, newAssignations);
    const saved = await storage.getAssignationsByPeriode(periodeId);
    res.json({ assignations: saved, warnings });
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

app.put("/api/assignations/:id", async (req, res) => {
  await ensureDb();
  try {
    const updated = await storage.updateAssignation(Number(req.params.id), req.body);
    if (!updated) return res.status(404).json({ error: "Assignation introuvable" });
    res.json(updated);
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

// Sommaire par PR
app.get("/api/periodes/:periodeId/stats/sommaire", async (req, res) => {
  await ensureDb();
  try {
    const periodeId = Number(req.params.periodeId);
    const activeUsers = (await storage.getAllUsers()).filter(u => u.statut === "actif" && u.role === "pr");
    const dispos = await storage.getDisponibilitesByPeriode(periodeId);
    const assignations = await storage.getAssignationsByPeriode(periodeId);
    const sommaire = activeUsers.map(u => {
      const { motDePasse, ...safeUser } = u;
      const disposUser = dispos.filter(d => d.userId === u.id);
      const nbDisposJour = disposUser.filter(d => d.plage === "jour").length;
      const nbDisposNuit = disposUser.filter(d => d.plage === "nuit").length;
      const assignsUser = assignations.filter(a => a.userId1 === u.id || a.userId2 === u.id);
      const nbAssignJour = assignsUser.filter(a => a.plage === "jour").length;
      const nbAssignNuit = assignsUser.filter(a => a.plage === "nuit").length;
      return { ...safeUser, nbDisposJour, nbDisposNuit, nbAssignJour, nbAssignNuit, nbAssignTotal: nbAssignJour + nbAssignNuit };
    });
    res.json(sommaire);
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

app.post("/api/periodes/:periodeId/publier", async (req, res) => {
  await ensureDb();
  try {
    const periodeId = Number(req.params.periodeId);
    const assignations = await storage.getAssignationsByPeriode(periodeId);

    // Vérifier que l'horaire a été généré
    if (assignations.length === 0) {
      return res.status(400).json({
        error: "Impossible de publier : aucun horaire n'a été généré pour cette période."
      });
    }

    // Vérifier que toutes les plages ont exactement 2 PR
    const incompletePlages = assignations.filter(a => a.userId1 === null || a.userId2 === null);
    if (incompletePlages.length > 0) {
      const liste = incompletePlages.map(a => `${a.date} (${a.plage})`).join(", ");
      return res.status(400).json({
        error: `Impossible de publier : ${incompletePlages.length} plage(s) n'ont pas 2 PR assignés. Corrigez d'abord : ${liste}`
      });
    }

    await storage.updatePeriode(periodeId, { statut: "publié" });
    // Les courriels sont envoyés un par un côté frontend via /email-send-one
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// ─── Email Templates ──────────────────────────────────────────────────────────
app.get("/api/email-templates/:type", async (req, res) => {
  await ensureDb();
  const t = await storage.getEmailTemplate(req.params.type);
  if (!t) return res.status(404).json({ error: "Template introuvable" });
  res.json(t);
});

app.put("/api/email-templates/:type", async (req, res) => {
  await ensureDb();
  res.json(await storage.updateEmailTemplate(req.params.type, req.body.contenu));
});

// ─── SMTP Config ──────────────────────────────────────────────────────────────
app.get("/api/smtp-config", async (_req, res) => {
  await ensureDb();
  const config = await storage.getSmtpConfig();
  if (!config) return res.json({});
  const { password, ...safe } = config;
  res.json({ ...safe, password: password ? "****" : "" });
});

app.put("/api/smtp-config", async (req, res) => {
  await ensureDb();
  const data = { ...req.body };
  if (data.password === "****") delete data.password;
  const config = await storage.updateSmtpConfig(data);
  const { password, ...safe } = config;
  res.json({ ...safe, password: config.password ? "****" : "" });
});

app.post("/api/smtp-config/test", async (_req, res) => {
  await ensureDb();
  try {
    const transporter = await createTransporter();
    if (!transporter) return res.status(400).json({ error: "SMTP non configuré — veuillez remplir les paramètres SMTP d'abord." });
    await transporter.verify();
    res.json({ ok: true, message: "Connexion SMTP réussie" });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

export const handler = serverless(app);
