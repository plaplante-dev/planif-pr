import nodemailer from "nodemailer";
import { storage } from "./storage";

// Adresses de test à ignorer (pas d'envoi réel)
const isFakeEmail = (email: string) => email.toLowerCase().endsWith("@fake.com");

export type EmailRecipient = {
  userId: number;
  nom: string;
  email: string;
  isFake: boolean;
};

export type SendOneResult = {
  userId: number;
  status: "sent" | "error" | "skipped";
  detail?: string;
};

// Retourne la liste des PR destinataires pour une période + type d'envoi
export async function getEmailRecipients(
  periodeId: number,
  type: "disponibilite" | "rappel" | "horaire",
  targetUserIds?: number[]
): Promise<EmailRecipient[]> {
  let users = (await storage.getAllUsers()).filter(u => u.statut === "actif" && u.role === "pr");
  if (targetUserIds && targetUserIds.length > 0) {
    users = users.filter(u => targetUserIds.includes(u.id));
  }
  return users.map(u => ({ userId: u.id, nom: u.nom, email: u.email, isFake: isFakeEmail(u.email) }));
}

// Envoie un seul courriel à un PR pour une période + type d'envoi
export async function sendOneEmail(
  periodeId: number,
  userId: number,
  type: "disponibilite" | "rappel" | "horaire"
): Promise<SendOneResult> {
  const user = (await storage.getAllUsers()).find(u => u.id === userId);
  if (!user) return { userId, status: "error", detail: "Utilisateur introuvable" };

  if (isFakeEmail(user.email)) {
    return { userId, status: "skipped", detail: "Adresse courriel fictive (@fake.com) — ignoré" };
  }

  const periode = await storage.getPeriodeById(periodeId);
  if (!periode) return { userId, status: "error", detail: "Période introuvable" };

  const smtpCfg = await storage.getSmtpConfig();
  const transporter = await createTransporter();
  const allUsers = await storage.getAllUsers();

  let subject = "";
  let html = "";
  let text: string | undefined;
  let attachments: any[] = [];

  try {
    const dateLimite = formatDateLong(periode.dateLimiteDispo || "");
    if (type === "disponibilite") {
      const template = await storage.getEmailTemplate("saisie");
      if (!template) return { userId, status: "error", detail: "Template courriel introuvable" };
      const dateDebut = formatDate(periode.dateDebut);
      const dateFin = formatDate(periode.dateFin);
      subject = `Disponibilités PR période ${dateDebut} - ${dateFin}`;
      text = template.contenu
        .replace(/{dateDebut}/g, dateDebut)
        .replace(/{dateFin}/g, dateFin)
        .replace(/{DateLimiteDispo}/g, dateLimite);
      html = `<pre style="font-family: sans-serif; white-space: pre-wrap;">${text}</pre>`;
    } else if (type === "rappel") {
      const template = await storage.getEmailTemplate("rappel");
      if (!template) return { userId, status: "error", detail: "Template rappel introuvable" };
      const dateDebut = formatDate(periode.dateDebut);
      const dateFin = formatDate(periode.dateFin);
      subject = `Rappel disponibilités PR période ${dateDebut} - ${dateFin}`;
      text = template.contenu
        .replace(/{dateDebut}/g, dateDebut)
        .replace(/{dateFin}/g, dateFin)
        .replace(/{DateLimiteDispo}/g, dateLimite);
      html = `<pre style="font-family: sans-serif; white-space: pre-wrap;">${text}</pre>`;
    } else if (type === "horaire") {
      const assignationsList = await storage.getAssignationsByPeriode(periodeId);
      const dateDebut = formatDate(periode.dateDebut);
      const dateFin = formatDate(periode.dateFin);
      subject = `Horaire PR période ${dateDebut} - ${dateFin}`;
      html = buildHoraireHtml(periode, assignationsList, allUsers, userId);
      const htmlAttachment = buildHoraireHtmlPrint(periode, assignationsList, allUsers, userId);
      attachments = [{ filename: `horaire-pr-${periode.dateDebut}-${periode.dateFin}.html`, content: htmlAttachment, contentType: "text/html; charset=utf-8" }];
    }

    if (!transporter) {
      console.log(`[EMAIL SIMULÉ] À: ${user.email} | Sujet: ${subject}`);
      return { userId, status: "sent", detail: "Simulé (SMTP non configuré)" };
    }

    const fromAddr = `"${smtpCfg?.fromName || "Caserne 300"}" <${smtpCfg?.fromEmail || smtpCfg?.user}>`;
    await transporter.sendMail({ from: fromAddr, to: user.email, subject, html, text, attachments });
    return { userId, status: "sent" };
  } catch (err: any) {
    return { userId, status: "error", detail: err.message };
  }
}

export async function createTransporter() {
  const config = await storage.getSmtpConfig();
  if (!config || !config.host || !config.user) return null;
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure === true,
    auth: { user: config.user, pass: config.password },
  });
}

export function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-");
  return `${day}/${month}/${year}`;
}

// Formate une date en "Vendredi 3 juillet" (pour le token DateLimiteDispo)
export function formatDateLong(dateStr: string): string {
  if (!dateStr) return "";
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const jours = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
  const mois = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  return `${jours[date.getDay()]} ${date.getDate()} ${mois[date.getMonth()]}`;
}

export async function sendDisponibiliteEmail(periodeId: number): Promise<{ sent: number; failed: number; errors: string[] }> {
  const periode = await storage.getPeriodeById(periodeId);
  if (!periode) throw new Error("Période introuvable");

  const template = await storage.getEmailTemplate("saisie");
  if (!template) throw new Error("Template courriel de saisie introuvable");

  const smtpCfg = await storage.getSmtpConfig();
  const transporter = await createTransporter();
  const activeUsers = (await storage.getAllUsers()).filter(u => u.statut === "actif" && u.role === "pr");

  const dateDebut = formatDate(periode.dateDebut);
  const dateFin = formatDate(periode.dateFin);
  const subject = `Disponibilités PR période ${dateDebut} - ${dateFin}`;
  const body = template.contenu.replace(/{dateDebut}/g, dateDebut).replace(/{dateFin}/g, dateFin);

  let sent = 0, failed = 0;
  const errors: string[] = [];

  for (const user of activeUsers) {
    if (isFakeEmail(user.email)) { console.log(`[FAKE EMAIL IGNORÉ] ${user.email}`); continue; }
    if (!transporter) {
      console.log(`[EMAIL SIMULÉ] À: ${user.email} | Sujet: ${subject}`);
      sent++;
      continue;
    }
    try {
      await transporter.sendMail({
        from: `"${smtpCfg?.fromName || "Caserne 300"}" <${smtpCfg?.fromEmail || smtpCfg?.user}>`,
        to: user.email, subject, text: body,
        html: `<pre style="font-family: sans-serif; white-space: pre-wrap;">${body}</pre>`,
      });
      sent++;
    } catch (err: any) { failed++; errors.push(`${user.email}: ${err.message}`); }
  }
  return { sent, failed, errors };
}

export async function sendRappelEmail(periodeId: number, targetUserIds?: number[]): Promise<{ sent: number; failed: number; errors: string[] }> {
  const periode = await storage.getPeriodeById(periodeId);
  if (!periode) throw new Error("Période introuvable");

  const template = await storage.getEmailTemplate("rappel");
  if (!template) throw new Error("Template courriel de rappel introuvable");

  const smtpCfg = await storage.getSmtpConfig();
  const transporter = await createTransporter();
  const allActive = (await storage.getAllUsers()).filter(u => u.statut === "actif" && u.role === "pr");

  // Si targetUserIds fourni, envoyer seulement à ceux-là; sinon comportement original (sans dispo)
  let activeUsers;
  if (targetUserIds && targetUserIds.length > 0) {
    activeUsers = allActive.filter(u => targetUserIds.includes(u.id));
  } else {
    const usersWithDispo = await storage.getUsersWithDisponibilites(periodeId);
    activeUsers = allActive.filter(u => !usersWithDispo.includes(u.id));
  }

  const dateDebut = formatDate(periode.dateDebut);
  const dateFin = formatDate(periode.dateFin);
  const subject = `Rappel: Disponibilités PR période ${dateDebut} - ${dateFin}`;
  const body = template.contenu.replace(/{dateDebut}/g, dateDebut).replace(/{dateFin}/g, dateFin);

  let sent = 0, failed = 0;
  const errors: string[] = [];

  for (const user of activeUsers) {
    if (isFakeEmail(user.email)) { console.log(`[FAKE EMAIL IGNORÉ] ${user.email}`); continue; }
    if (!transporter) {
      console.log(`[EMAIL SIMULÉ - RAPPEL] À: ${user.email} | Sujet: ${subject}`);
      sent++;
      continue;
    }
    try {
      await transporter.sendMail({
        from: `"${smtpCfg?.fromName || "Caserne 300"}" <${smtpCfg?.fromEmail || smtpCfg?.user}>`,
        to: user.email, subject, text: body,
        html: `<pre style="font-family: sans-serif; white-space: pre-wrap;">${body}</pre>`,
      });
      sent++;
    } catch (err: any) { failed++; errors.push(`${user.email}: ${err.message}`); }
  }
  return { sent, failed, errors };
}

export async function sendHoraireEmailToUsers(periodeId: number, targetUserIds: number[]): Promise<{ sent: number; failed: number; errors: string[] }> {
  const periode = await storage.getPeriodeById(periodeId);
  if (!periode) throw new Error("Période introuvable");
  const smtpCfg = await storage.getSmtpConfig();
  const transporter = await createTransporter();
  const allUsers = await storage.getAllUsers();
  const activeUsers = allUsers.filter(u => u.statut === "actif" && u.role === "pr" && targetUserIds.includes(u.id));
  const assignationsList = await storage.getAssignationsByPeriode(periodeId);
  const dateDebut = formatDate(periode.dateDebut);
  const dateFin = formatDate(periode.dateFin);
  const subject = `Ré-envoi horaire PR période ${dateDebut} - ${dateFin}`;
  let sent = 0, failed = 0;
  const errors: string[] = [];
  for (const user of activeUsers) {
    if (isFakeEmail(user.email)) { console.log(`[FAKE EMAIL IGNORÉ] ${user.email}`); continue; }
    const htmlTable = buildHoraireHtml(periode, assignationsList, allUsers, user.id);
    const htmlAttachment = buildHoraireHtmlPrint(periode, assignationsList, allUsers, user.id);
    if (!transporter) {
      console.log(`[EMAIL SIMULÉ - RÉ-ENVOI HORAIRE] À: ${user.email} | Sujet: ${subject}`);
      sent++; continue;
    }
    try {
      await transporter.sendMail({
        from: `"${smtpCfg?.fromName || "Caserne 300"}" <${smtpCfg?.fromEmail || smtpCfg?.user}>`,
        to: user.email, subject, html: htmlTable,
        attachments: [{ filename: `horaire-pr-${periode.dateDebut}-${periode.dateFin}.html`, content: htmlAttachment, contentType: "text/html; charset=utf-8" }],
      });
      sent++;
    } catch (err: any) { failed++; errors.push(`${user.email}: ${err.message}`); }
  }
  return { sent, failed, errors };
}

export async function sendHoraireEmail(periodeId: number): Promise<{ sent: number; failed: number; errors: string[] }> {
  const periode = await storage.getPeriodeById(periodeId);
  if (!periode) throw new Error("Période introuvable");

  const smtpCfg = await storage.getSmtpConfig();
  const transporter = await createTransporter();
  const allUsers = await storage.getAllUsers();
  const activeUsers = allUsers.filter(u => u.statut === "actif" && u.role === "pr");
  const assignationsList = await storage.getAssignationsByPeriode(periodeId);

  const dateDebut = formatDate(periode.dateDebut);
  const dateFin = formatDate(periode.dateFin);
  const subject = `Horaire PR période ${dateDebut} - ${dateFin}`;
  let sent = 0, failed = 0;
  const errors: string[] = [];

  for (const user of activeUsers) {
    if (isFakeEmail(user.email)) { console.log(`[FAKE EMAIL IGNORÉ] ${user.email}`); continue; }
    const htmlTable = buildHoraireHtml(periode, assignationsList, allUsers, user.id);
    const htmlAttachment = buildHoraireHtmlPrint(periode, assignationsList, allUsers, user.id);
    if (!transporter) {
      console.log(`[EMAIL SIMULÉ - HORAIRE] À: ${user.email} | Sujet: ${subject}`);
      sent++;
      continue;
    }
    try {
      await transporter.sendMail({
        from: `"${smtpCfg?.fromName || "Caserne 300"}" <${smtpCfg?.fromEmail || smtpCfg?.user}>`,
        to: user.email, subject, html: htmlTable,
        attachments: [
          {
            filename: `horaire-pr-${periode.dateDebut}-${periode.dateFin}.html`,
            content: htmlAttachment,
            contentType: "text/html; charset=utf-8",
          },
        ],
      });
      sent++;
    } catch (err: any) { failed++; errors.push(`${user.email}: ${err.message}`); }
  }
  return { sent, failed, errors };
}

// Évite le bug UTC : parse la date en local sans conversion timezone
function parseDateLocal(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// Construit la liste de dates et les semaines Dim→Sam sans bug UTC
function buildDatesAndWeeks(dateDebut: string, dateFin: string): { dates: string[]; weeks: string[][] } {
  const dates: string[] = [];
  const start = parseDateLocal(dateDebut);
  const end = parseDateLocal(dateFin);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    dates.push(`${y}-${m}-${dd}`);
  }
  const weeks: string[][] = [];
  let week: string[] = [];
  for (const date of dates) {
    const dow = parseDateLocal(date).getDay(); // 0=Dim..6=Sam
    if (dow === 0 && week.length > 0) { weeks.push(week); week = []; }
    week.push(date);
    if (date === dates[dates.length - 1]) weeks.push(week);
  }
  return { dates, weeks };
}

function buildHoraireHtml(periode: any, assignationsList: any[], allUsers: any[], highlightUserId?: number): string {
  const userMap = new Map(allUsers.map(u => [u.id, u]));
  const { weeks } = buildDatesAndWeeks(periode.dateDebut, periode.dateFin);
  const assignMap = new Map<string, any>();
  for (const a of assignationsList) assignMap.set(`${a.date}_${a.plage}`, a);

  const days = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

  let html = `<html><head><style>
    body{font-family:Arial,sans-serif;}h1{color:#b91c1c;}h2{color:#374151;margin-top:24px;}
    table{border-collapse:collapse;width:100%;margin-bottom:24px;}
    th{background:#1f2937;color:white;padding:8px 12px;text-align:center;}
    td{border:1px solid #d1d5db;padding:8px 10px;vertical-align:top;}
    .pr-name{font-size:13px;}
    .highlight{background:#fef08a;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  </style></head><body>
  <h1>🚒 Caserne 300 — Horaire des Premiers Répondants</h1>
  <p style="font-size:15px;font-weight:600;"><strong>Période:</strong> ${formatDate(periode.dateDebut)} au ${formatDate(periode.dateFin)}</p>`;

  for (let wi = 0; wi < weeks.length; wi++) {
    const w = weeks[wi];
    html += `<h2>Semaine ${wi + 1}</h2><table><thead><tr><th>Plage</th>`;
    for (const date of w) {
      const dayIdx = parseDateLocal(date).getDay();
      html += `<th><span style="font-size:15px;font-weight:700">${days[dayIdx]}</span><br/><span style="font-weight:600;font-size:13px">${date.substring(5)}</span></th>`;
    }
    html += `</tr></thead><tbody>`;
    for (const plage of ["jour", "nuit"]) {
      html += `<tr><td>${plage === "jour" ? "☀️ Jour 06h-18h" : "🌙 Nuit 18h-06h"}</td>`;
      for (const date of w) {
        const a = assignMap.get(`${date}_${plage}`);
        if (a) {
          const u1 = userMap.get(a.userId1);
          const u2 = userMap.get(a.userId2);
          const n1 = u1?.nom || "?";
          const n2 = u2?.nom || "?";
          const hlStyle = "background:#fef08a;font-weight:700;";
          const s1 = highlightUserId && Number(a.userId1) === highlightUserId ? ` style="${hlStyle}"` : "";
          const s2 = highlightUserId && Number(a.userId2) === highlightUserId ? ` style="${hlStyle}"` : "";
          html += `<td><div class="pr-name"${s1}>${n1}</div><div class="pr-name"${s2}>${n2}</div></td>`;
        } else { html += `<td style="color:#9ca3af;">—</td>`; }
      }
      html += `</tr>`;
    }
    html += `</tbody></table>`;
  }
  html += `</body></html>`;
  return html;
}

function buildHoraireHtmlPrint(periode: any, assignationsList: any[], allUsers: any[], highlightUserId?: number): string {
  const userMap = new Map(allUsers.map(u => [u.id, u]));
  const { weeks } = buildDatesAndWeeks(periode.dateDebut, periode.dateFin);
  const assignMap = new Map<string, any>();
  for (const a of assignationsList) assignMap.set(`${a.date}_${a.plage}`, a);
  const days = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

  const fmtD = (s: string) => { const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };

  let html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Horaire PR — ${fmtD(periode.dateDebut)} au ${fmtD(periode.dateFin)}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:10pt;color:#111;background:white;}
  h1{font-size:13pt;color:#b91c1c;text-align:center;margin-bottom:4px;}
  h2{font-size:11pt;color:#374151;margin-top:20px;margin-bottom:6px;}
  table{border-collapse:collapse;width:100%;margin-bottom:20px;}
  th{background:#1f2937;color:white;padding:6px 8px;text-align:center;font-size:9pt;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  td{border:1px solid #d1d5db;padding:6px 8px;vertical-align:top;font-size:9pt;}
  .jour{background:#fef3c7;color:#78350f;font-weight:600;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .nuit{background:#ede9fe;color:#3730a3;font-weight:600;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .pr-name{font-size:9pt;margin-bottom:2px;}
  .highlight{background:#fef08a;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  @page{size:landscape;margin:10mm;}
</style>
</head><body>
<h1>🚒 Caserne 300 — Horaire des Premiers Répondants</h1>
<p style="text-align:center;color:#374151;font-size:11pt;font-weight:600;margin-bottom:16px;">Période : ${fmtD(periode.dateDebut)} au ${fmtD(periode.dateFin)}</p>`;

  for (let wi = 0; wi < weeks.length; wi++) {
    const w = weeks[wi];
    html += `<h2>Semaine ${wi + 1}</h2><table><thead><tr><th style="width:90px">Plage</th>`;
    for (const date of w) {
      const dayIdx = parseDateLocal(date).getDay();
      html += `<th><span style="font-size:12pt;font-weight:700">${days[dayIdx]}</span><br/><span style="font-weight:600;font-size:10pt">${date.substring(5)}</span></th>`;
    }
    html += `</tr></thead><tbody>`;
    for (const plage of ["jour", "nuit"]) {
      const isJour = plage === "jour";
      html += `<tr><td class="${isJour ? "jour" : "nuit"}">${isJour ? "☀️ Jour 06h–18h" : "🌙 Nuit 18h–06h"}</td>`;
      for (const date of w) {
        const a = assignMap.get(`${date}_${plage}`);
        if (a) {
          const u1 = userMap.get(a.userId1);
          const u2 = userMap.get(a.userId2);
          const n1 = u1?.nom || "?";
          const n2 = u2?.nom || "?";
          const hlStyle = "background:#fef08a;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact;";
          const s1 = highlightUserId && Number(a.userId1) === highlightUserId ? ` style="${hlStyle}"` : "";
          const s2 = highlightUserId && Number(a.userId2) === highlightUserId ? ` style="${hlStyle}"` : "";
          html += `<td><div class="pr-name"${s1}>${n1}</div><div class="pr-name"${s2}>${n2}</div></td>`;
        } else { html += `<td style="color:#9ca3af;text-align:center">—</td>`; }
      }
      html += `</tr>`;
    }
    html += `</tbody></table>`;
  }
  html += `<p style="font-size:8pt;color:#9ca3af;text-align:right;margin-top:8px;">Document généré le ${new Date().toLocaleDateString("fr-CA")}</p></body></html>`;
  return html;
}
