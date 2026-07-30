import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(dateStr: string): string {
  if (!dateStr) return "";
  const [year, month, day] = dateStr.split("-");
  return `${day}/${month}/${year}`;
}

export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").substring(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

// Parse une date YYYY-MM-DD en heure locale (évite le décalage UTC)
export function parseDateLocal(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function getDayOfWeek(dateStr: string): number {
  return parseDateLocal(dateStr).getDay(); // 0=Dim, 1=Lun ... 6=Sam — heure locale
}

export function getDatesInRange(start: string, end: string): string[] {
  const dates: string[] = [];
  const s = parseDateLocal(start);
  const e = parseDateLocal(end);
  for (const d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    dates.push(`${y}-${m}-${day}`);
  }
  return dates;
}

// Semaines Dim→Sam (dow=0 = dimanche = début de semaine)
export function getWeeks(start: string, end: string): string[][] {
  const dates = getDatesInRange(start, end);
  const weeks: string[][] = [];
  let week: string[] = [];

  for (const date of dates) {
    const dow = getDayOfWeek(date); // 0=Dim
    // Nouvelle semaine quand on arrive un dimanche (et qu'on a déjà des jours)
    if (dow === 0 && week.length > 0) {
      weeks.push(week);
      week = [];
    }
    week.push(date);
  }
  if (week.length > 0) weeks.push(week);
  return weeks;
}

export const DAY_NAMES_FR = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
export const DAY_NAMES_FULL = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

export function niveauConfLabel(n: string): string {
  if (n === "élevé") return "Élevé";
  if (n === "moyen") return "Moyen";
  return "Bas";
}
