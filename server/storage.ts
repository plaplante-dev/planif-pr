import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq, and } from "drizzle-orm";
import * as schema from "@shared/schema";
import {
  users, periodes, disponibilites, assignations, emailTemplates, smtpConfig,
  type User, type InsertUser,
  type Periode, type InsertPeriode,
  type Disponibilite, type InsertDisponibilite,
  type Assignation, type InsertAssignation,
  type EmailTemplate, type InsertEmailTemplate,
  type SmtpConfig, type InsertSmtpConfig,
} from "@shared/schema";

function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquant");
  const sql = neon(url);
  return drizzle(sql, { schema });
}

// ─── Seed (appelé une seule fois au démarrage via init) ──────────────────────
export async function initDb() {
  const db = getDb();

  // Schema migrations
  try {
    const sql = neon(process.env.DATABASE_URL!);
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS direction BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE assignations ALTER COLUMN user_id_1 DROP NOT NULL`;
    await sql`ALTER TABLE assignations ALTER COLUMN user_id_2 DROP NOT NULL`;
    await sql`CREATE TABLE IF NOT EXISTS parametres (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)`;
    await sql`INSERT INTO parametres (cle, valeur) VALUES ('seuil_equite_plages_restantes', '5') ON CONFLICT (cle) DO NOTHING`;
    await sql`ALTER TABLE periodes ADD COLUMN IF NOT EXISTS date_limite_dispo TEXT NOT NULL DEFAULT ''`;
  } catch (_e) {
    // Migrations may fail if columns already exist or in dev mode — safe to ignore
  }

  // Admin
  const adminExists = await db.select().from(users).where(eq(users.role, "admin")).limit(1);
  if (adminExists.length === 0) {
    await db.insert(users).values({
      email: "admin@caserne300.ca",
      nom: "Administrateur",
      matricule: "ADMIN001",
      telephone: "000 000-0000",
      motDePasse: "admin123",
      niveauConfiance: "élevé",
      plagesMinimum: 0,
      statut: "actif",
      role: "admin",
    });
  }

  // Email templates
  const saisieExists = await db.select().from(emailTemplates).where(eq(emailTemplates.type, "saisie")).limit(1);
  if (saisieExists.length === 0) {
    await db.insert(emailTemplates).values([
      {
        type: "saisie",
        contenu: "Bonjour,\n\nVeuillez saisir vos disponibilités pour la période du {dateDebut} au {dateFin}.\n\nConnectez-vous à l'application Planif-PR pour entrer vos disponibilités.\n\nMerci de votre collaboration,\nL'équipe de la Caserne 300",
      },
      {
        type: "rappel",
        contenu: "Bonjour,\n\nCeci est un rappel pour saisir vos disponibilités pour la période du {dateDebut} au {dateFin}.\n\nVous n'avez pas encore saisi vos disponibilités. Veuillez vous connecter à l'application Planif-PR dès que possible.\n\nMerci,\nL'équipe de la Caserne 300",
      },
    ]);
  }

  // SMTP config
  const smtpExists = await db.select().from(smtpConfig).limit(1);
  if (smtpExists.length === 0) {
    await db.insert(smtpConfig).values({
      host: "", port: 587, secure: false,
      user: "", password: "",
      fromName: "Caserne 300", fromEmail: "",
    });
  }
}

// ─── IStorage interface ───────────────────────────────────────────────────────
export interface IStorage {
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByMatricule(matricule: string): Promise<User | undefined>;
  getAllUsers(): Promise<User[]>;
  getUserById(id: number): Promise<User | undefined>;
  createUser(data: InsertUser): Promise<User>;
  updateUser(id: number, data: Partial<InsertUser>): Promise<User | undefined>;
  deleteUser(id: number): Promise<void>;

  getAllPeriodes(): Promise<Periode[]>;
  getPeriodeById(id: number): Promise<Periode | undefined>;
  getLatestPeriode(): Promise<Periode | undefined>;
  createPeriode(data: InsertPeriode): Promise<Periode>;
  updatePeriode(id: number, data: Partial<InsertPeriode>): Promise<Periode | undefined>;
  deletePeriode(id: number): Promise<void>;
  checkDateOverlap(dateDebut: string, dateFin: string, excludeId?: number): Promise<boolean>;

  getDisponibilitesByPeriode(periodeId: number): Promise<Disponibilite[]>;
  getDisponibilitesByUserPeriode(userId: number, periodeId: number): Promise<Disponibilite[]>;
  getUsersWithDisponibilites(periodeId: number): Promise<number[]>;
  setDisponibilites(userId: number, periodeId: number, dispo: { date: string; plage: string }[]): Promise<void>;

  getAssignationsByPeriode(periodeId: number): Promise<Assignation[]>;
  saveAssignations(periodeId: number, items: InsertAssignation[]): Promise<void>;
  updateAssignation(id: number, data: Partial<InsertAssignation>): Promise<Assignation | undefined>;
  deleteAssignationsByPeriode(periodeId: number): Promise<void>;

  getEmailTemplate(type: string): Promise<EmailTemplate | undefined>;
  updateEmailTemplate(type: string, contenu: string): Promise<EmailTemplate>;

  getSmtpConfig(): Promise<SmtpConfig | undefined>;
  updateSmtpConfig(data: Partial<InsertSmtpConfig>): Promise<SmtpConfig>;
}

// ─── Neon/PostgreSQL implementation ──────────────────────────────────────────
class NeonStorage implements IStorage {
  private db() { return getDb(); }

  async getUserByEmail(email: string) {
    const rows = await this.db().select().from(users).where(eq(users.email, email)).limit(1);
    return rows[0];
  }
  async getUserByMatricule(matricule: string) {
    const rows = await this.db().select().from(users).where(eq(users.matricule, matricule)).limit(1);
    return rows[0];
  }
  async getAllUsers() {
    return this.db().select().from(users);
  }
  async getUserById(id: number) {
    const rows = await this.db().select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0];
  }
  async createUser(data: InsertUser) {
    const rows = await this.db().insert(users).values(data).returning();
    return rows[0];
  }
  async updateUser(id: number, data: Partial<InsertUser>) {
    const rows = await this.db().update(users).set(data).where(eq(users.id, id)).returning();
    return rows[0];
  }
  async deleteUser(id: number) {
    await this.db().delete(users).where(eq(users.id, id));
  }

  async getAllPeriodes() {
    return this.db().select().from(periodes);
  }
  async getPeriodeById(id: number) {
    const rows = await this.db().select().from(periodes).where(eq(periodes.id, id)).limit(1);
    return rows[0];
  }
  async getLatestPeriode() {
    const all = await this.db().select().from(periodes);
    if (!all.length) return undefined;
    return all.sort((a, b) => b.dateDebut.localeCompare(a.dateDebut))[0];
  }
  async createPeriode(data: InsertPeriode) {
    const now = new Date().toISOString();
    const rows = await this.db().insert(periodes).values({ ...data, createdAt: now }).returning();
    return rows[0];
  }
  async updatePeriode(id: number, data: Partial<InsertPeriode>) {
    const rows = await this.db().update(periodes).set(data).where(eq(periodes.id, id)).returning();
    return rows[0];
  }
  async deletePeriode(id: number) {
    const db = this.db();
    await db.delete(assignations).where(eq(assignations.periodeId, id));
    await db.delete(disponibilites).where(eq(disponibilites.periodeId, id));
    await db.delete(periodes).where(eq(periodes.id, id));
  }
  async checkDateOverlap(dateDebut: string, dateFin: string, excludeId?: number) {
    const all = await this.db().select().from(periodes);
    return all.some(p => {
      if (excludeId && p.id === excludeId) return false;
      return !(dateFin < p.dateDebut || dateDebut > p.dateFin);
    });
  }

  async getDisponibilitesByPeriode(periodeId: number) {
    return this.db().select().from(disponibilites).where(eq(disponibilites.periodeId, periodeId));
  }
  async getDisponibilitesByUserPeriode(userId: number, periodeId: number) {
    return this.db().select().from(disponibilites)
      .where(and(eq(disponibilites.userId, userId), eq(disponibilites.periodeId, periodeId)));
  }
  async getUsersWithDisponibilites(periodeId: number) {
    const rows = await this.db().select({ userId: disponibilites.userId })
      .from(disponibilites)
      .where(eq(disponibilites.periodeId, periodeId));
    return Array.from(new Set(rows.map(r => r.userId)));
  }
  async setDisponibilites(userId: number, periodeId: number, dispo: { date: string; plage: string }[]) {
    const db = this.db();
    await db.delete(disponibilites)
      .where(and(eq(disponibilites.userId, userId), eq(disponibilites.periodeId, periodeId)));
    if (dispo.length > 0) {
      await db.insert(disponibilites).values(
        dispo.map(d => ({ periodeId, userId, date: d.date, plage: d.plage }))
      );
    }
  }

  async getAssignationsByPeriode(periodeId: number) {
    return this.db().select().from(assignations).where(eq(assignations.periodeId, periodeId));
  }
  async saveAssignations(periodeId: number, items: InsertAssignation[]) {
    const db = this.db();
    await db.delete(assignations).where(eq(assignations.periodeId, periodeId));
    if (items.length > 0) {
      await db.insert(assignations).values(items);
    }
  }
  async updateAssignation(id: number, data: Partial<InsertAssignation>) {
    const rows = await this.db().update(assignations).set(data).where(eq(assignations.id, id)).returning();
    return rows[0];
  }
  async deleteAssignationsByPeriode(periodeId: number) {
    await this.db().delete(assignations).where(eq(assignations.periodeId, periodeId));
  }

  async getEmailTemplate(type: string) {
    const rows = await this.db().select().from(emailTemplates).where(eq(emailTemplates.type, type)).limit(1);
    return rows[0];
  }
  async updateEmailTemplate(type: string, contenu: string) {
    const existing = await this.getEmailTemplate(type);
    if (existing) {
      const rows = await this.db().update(emailTemplates).set({ contenu }).where(eq(emailTemplates.type, type)).returning();
      return rows[0];
    }
    const rows = await this.db().insert(emailTemplates).values({ type, contenu }).returning();
    return rows[0];
  }

  async getSmtpConfig() {
    const rows = await this.db().select().from(smtpConfig).limit(1);
    return rows[0];
  }
  async updateSmtpConfig(data: Partial<InsertSmtpConfig>) {
    const existing = await this.getSmtpConfig();
    if (existing) {
      const rows = await this.db().update(smtpConfig).set(data).where(eq(smtpConfig.id, existing.id)).returning();
      return rows[0];
    }
    const rows = await this.db().insert(smtpConfig).values(data as InsertSmtpConfig).returning();
    return rows[0];
  }
}

export const storage = new NeonStorage();
