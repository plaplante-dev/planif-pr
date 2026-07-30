/**
 * Script de seed initial — à exécuter UNE SEULE FOIS après npm run db:push
 * Usage: npx tsx scripts/seed.ts
 */
import "dotenv/config";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq } from "drizzle-orm";
import {
  users, emailTemplates, smtpConfig,
} from "../shared/schema";

const url = process.env.DATABASE_URL;
if (!url) { console.error("❌  DATABASE_URL manquant dans .env"); process.exit(1); }

const db = drizzle(neon(url));

async function seed() {
  console.log("🌱  Démarrage du seed...\n");

  // ─── Administrateur ────────────────────────────────────────────────────────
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
    console.log("✅  Admin créé       admin@caserne300.ca / admin123");
  } else {
    console.log("⏭️   Admin déjà présent — ignoré");
  }

  // ─── PR de test ────────────────────────────────────────────────────────────
  const testPRs = [
    { email: "jean.tremblay@caserne300.ca", nom: "Jean Tremblay",   matricule: "PR001", niveauConfiance: "élevé" },
    { email: "marie.cote@caserne300.ca",    nom: "Marie Côté",      matricule: "PR002", niveauConfiance: "élevé" },
    { email: "paul.gagnon@caserne300.ca",   nom: "Paul Gagnon",     matricule: "PR003", niveauConfiance: "moyen" },
    { email: "lucie.beaulieu@caserne300.ca",nom: "Lucie Beaulieu",  matricule: "PR004", niveauConfiance: "moyen" },
    { email: "marc.lavoie@caserne300.ca",   nom: "Marc Lavoie",     matricule: "PR005", niveauConfiance: "bas"   },
    { email: "sophie.roy@caserne300.ca",    nom: "Sophie Roy",      matricule: "PR006", niveauConfiance: "bas"   },
  ];

  for (const pr of testPRs) {
    const exists = await db.select().from(users).where(eq(users.matricule, pr.matricule)).limit(1);
    if (exists.length === 0) {
      await db.insert(users).values({
        ...pr,
        telephone: "514 555-0000",
        motDePasse: "pr123",
        plagesMinimum: 0,
        statut: "actif",
        role: "pr",
      });
      console.log(`✅  PR créé          ${pr.email} / pr123  (${pr.niveauConfiance})`);
    } else {
      console.log(`⏭️   PR déjà présent — ${pr.matricule} ignoré`);
    }
  }

  // ─── Templates de courriels ────────────────────────────────────────────────
  const templates = [
    {
      type: "saisie",
      contenu: "Bonjour,\n\nVeuillez saisir vos disponibilités pour la période du {dateDebut} au {dateFin}.\n\nConnectez-vous à l'application Planification des horaires PR pour entrer vos disponibilités.\n\nMerci de votre collaboration,\nL'équipe de la Caserne 300",
    },
    {
      type: "rappel",
      contenu: "Bonjour,\n\nCeci est un rappel pour saisir vos disponibilités pour la période du {dateDebut} au {dateFin}.\n\nVous n'avez pas encore saisi vos disponibilités. Veuillez vous connecter à l'application dès que possible.\n\nMerci,\nL'équipe de la Caserne 300",
    },
  ];

  for (const t of templates) {
    const exists = await db.select().from(emailTemplates).where(eq(emailTemplates.type, t.type)).limit(1);
    if (exists.length === 0) {
      await db.insert(emailTemplates).values(t);
      console.log(`✅  Template courriel créé — ${t.type}`);
    } else {
      console.log(`⏭️   Template courriel '${t.type}' déjà présent — ignoré`);
    }
  }

  // ─── Config SMTP (vide par défaut) ─────────────────────────────────────────
  const smtpExists = await db.select().from(smtpConfig).limit(1);
  if (smtpExists.length === 0) {
    await db.insert(smtpConfig).values({
      host: "", port: 587, secure: false,
      user: "", password: "",
      fromName: "Caserne 300", fromEmail: "",
    });
    console.log("✅  Config SMTP créée (vide — à configurer dans l'app)");
  } else {
    console.log("⏭️   Config SMTP déjà présente — ignorée");
  }

  console.log("\n🎉  Seed terminé avec succès!");
  console.log("\n📋  Identifiants de connexion:");
  console.log("     Admin : admin@caserne300.ca  /  admin123");
  console.log("     PR    : jean.tremblay@caserne300.ca  /  pr123  (et les 5 autres PR)");
}

seed().catch(err => {
  console.error("❌  Erreur lors du seed:", err);
  process.exit(1);
});
