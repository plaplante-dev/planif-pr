import { pgTable, text, integer, serial, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// ─── Users (PR + Admin) ───────────────────────────────────────────────────────
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  nom: text("nom").notNull(),
  matricule: text("matricule").notNull().unique(), // max 8 chars
  telephone: text("telephone").notNull(), // format 999 999-9999
  motDePasse: text("mot_de_passe").notNull(), // max 20 chars plain
  niveauConfiance: text("niveau_confiance").notNull().default("moyen"), // bas | moyen | élevé
  plagesMinimum: integer("plages_minimum").notNull().default(0),
  statut: text("statut").notNull().default("actif"), // actif | inactif
  role: text("role").notNull().default("pr"), // admin | pr
  direction: boolean("direction").notNull().default(false), // membre de la direction
});

export const insertUserSchema = createInsertSchema(users).omit({ id: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

// ─── Périodes ─────────────────────────────────────────────────────────────────
export const periodes = pgTable("periodes", {
  id: serial("id").primaryKey(),
  dateDebut: text("date_debut").notNull(), // ISO date string YYYY-MM-DD
  dateFin: text("date_fin").notNull(),
  dateLimiteDispo: text("date_limite_dispo").default(""), // date limite saisie dispos (optionnel)
  statut: text("statut").notNull().default("brouillon"), // brouillon | publié
  createdAt: text("created_at").notNull().default(""),
});

export const insertPeriodeSchema = createInsertSchema(periodes).omit({ id: true, createdAt: true });
export type InsertPeriode = z.infer<typeof insertPeriodeSchema>;
export type Periode = typeof periodes.$inferSelect;

// ─── Disponibilités ───────────────────────────────────────────────────────────
export const disponibilites = pgTable("disponibilites", {
  id: serial("id").primaryKey(),
  periodeId: integer("periode_id").notNull(),
  userId: integer("user_id").notNull(),
  date: text("date").notNull(), // YYYY-MM-DD
  plage: text("plage").notNull(), // "jour" | "nuit"
});

export const insertDisponibiliteSchema = createInsertSchema(disponibilites).omit({ id: true });
export type InsertDisponibilite = z.infer<typeof insertDisponibiliteSchema>;
export type Disponibilite = typeof disponibilites.$inferSelect;

// ─── Assignations (horaire généré) ───────────────────────────────────────────
export const assignations = pgTable("assignations", {
  id: serial("id").primaryKey(),
  periodeId: integer("periode_id").notNull(),
  date: text("date").notNull(), // YYYY-MM-DD
  plage: text("plage").notNull(), // jour | nuit
  userId1: integer("user_id_1"), // nullable — plage vide possible
  userId2: integer("user_id_2"), // nullable — plage vide possible
});

export const insertAssignationSchema = createInsertSchema(assignations).omit({ id: true });
export type InsertAssignation = z.infer<typeof insertAssignationSchema>;
export type Assignation = typeof assignations.$inferSelect;

// ─── Templates de courriels ───────────────────────────────────────────────────
export const emailTemplates = pgTable("email_templates", {
  id: serial("id").primaryKey(),
  type: text("type").notNull().unique(), // saisie | rappel
  contenu: text("contenu").notNull(),
});

export const insertEmailTemplateSchema = createInsertSchema(emailTemplates).omit({ id: true });
export type InsertEmailTemplate = z.infer<typeof insertEmailTemplateSchema>;
export type EmailTemplate = typeof emailTemplates.$inferSelect;

// ─── Config SMTP ─────────────────────────────────────────────────────────────
export const smtpConfig = pgTable("smtp_config", {
  id: serial("id").primaryKey(),
  host: text("host").notNull().default(""),
  port: integer("port").notNull().default(587),
  secure: boolean("secure").notNull().default(false),
  user: text("user").notNull().default(""),
  password: text("password").notNull().default(""),
  fromName: text("from_name").notNull().default("Caserne 300"),
  fromEmail: text("from_email").notNull().default(""),
});

export const insertSmtpConfigSchema = createInsertSchema(smtpConfig).omit({ id: true });
export type InsertSmtpConfig = z.infer<typeof insertSmtpConfigSchema>;
export type SmtpConfig = typeof smtpConfig.$inferSelect;
