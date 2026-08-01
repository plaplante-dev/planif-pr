import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { Save, Loader2, Sun, Moon, Calendar, CheckCircle, Printer, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { formatDate, getWeeks, DAY_NAMES_FR, getDayOfWeek } from "@/lib/utils";
import type { Periode } from "@shared/schema";

export default function DisponibilitesPage() {
  const { user, isAdmin } = useAuth();
  const { toast } = useToast();
  // Lire le paramètre ?periode=ID dans le hash (ex: /#/disponibilites?periode=123)
  const periodeFromUrl = (() => {
    const hash = window.location.hash; // ex: "#/disponibilites?periode=123"
    const qIndex = hash.indexOf("?");
    if (qIndex === -1) return "";
    return new URLSearchParams(hash.slice(qIndex)).get("periode") ?? "";
  })();
  const [selectedPeriodeId, setSelectedPeriodeId] = useState<string>(periodeFromUrl);
  // Admin: selected PR to view
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const { data: periodes = [] } = useQuery<Periode[]>({ queryKey: ["/api/periodes"] });
  const sortedPeriodes = [...periodes].sort((a, b) => b.dateDebut.localeCompare(a.dateDebut));
  const activePeriodeId = selectedPeriodeId || (sortedPeriodes[0]?.id?.toString() ?? "");
  const activePeriode = periodes.find(p => p.id.toString() === activePeriodeId);

  const { data: allUsers = [] } = useQuery<any[]>({
    queryKey: ["/api/users"],
    enabled: isAdmin,
  });
  const prUsers = allUsers.filter((u: any) => u.role === "pr" && u.statut === "actif");

  // For admin: the user whose dispos are being viewed/edited
  const viewUserId = isAdmin
    ? (selectedUserId || (prUsers[0]?.id?.toString() ?? ""))
    : user?.id?.toString() ?? "";

  const { data: existingDispos = [], isLoading: loadingDispos } = useQuery<any[]>({
    queryKey: [`/api/periodes/${activePeriodeId}/disponibilites/${viewUserId}`],
    enabled: !!activePeriodeId && !!viewUserId,
  });

  useEffect(() => {
    if (existingDispos.length > 0) {
      setSelected(new Set(existingDispos.map((d: any) => `${d.date}_${d.plage}`)));
    } else {
      setSelected(new Set());
    }
  }, [existingDispos, activePeriodeId, viewUserId]);

  const toggle = (key: string) => {
    if (isPeriodePubliee && !isAdmin) return;
    setSelected(s => {
      const n = new Set(s);
      n.has(key) ? n.delete(key) : n.add(key);
      return n;
    });
  };

  const selectAllDay = (dates: string[], plage: string) => {
    if (isPeriodePubliee && !isAdmin) return;
    setSelected(s => {
      const n = new Set(s);
      const keys = dates.map(d => `${d}_${plage}`);
      const allOn = keys.every(k => n.has(k));
      keys.forEach(k => allOn ? n.delete(k) : n.add(k));
      return n;
    });
  };

  const handleSave = async () => {
    if (!activePeriodeId || !viewUserId) return;
    setSaving(true);
    try {
      const disponibilites = Array.from(selected).map(key => {
        const [date, plage] = key.split("_");
        return { date, plage };
      });
      const res = await apiRequest(
        "POST",
        `/api/periodes/${activePeriodeId}/disponibilites/${viewUserId}`,
        { disponibilites }
      );
      if (!res.ok) {
        let msg = "Erreur lors de la sauvegarde";
        try { const d = await res.json(); if (d.error) msg = d.error; } catch {}
        throw new Error(msg);
      }
      queryClient.invalidateQueries({
        queryKey: [`/api/periodes/${activePeriodeId}/disponibilites/${viewUserId}`]
      });
      queryClient.invalidateQueries({ queryKey: [`/api/periodes/${activePeriodeId}/stats`] });
      toast({ title: "Disponibilités sauvegardées", description: `${disponibilites.length} plage(s) sélectionnée(s)` });
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handlePrintDispos = () => {
    if (!activePeriode) return;
    const viewUser = isAdmin ? prUsers.find((u: any) => u.id.toString() === viewUserId) : user;
    if (!viewUser) return;

    const fmtDate = (s: string) => { const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };
    const DAY_FR: Record<number, string> = { 0: "Dim", 1: "Lun", 2: "Mar", 3: "Mer", 4: "Jeu", 5: "Ven", 6: "Sam" };
    const weeks = getWeeks(activePeriode.dateDebut, activePeriode.dateFin);

    let html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Disponibilités — ${viewUser.nom}</title>
<style>
  body { font-family: Arial, sans-serif; color: #111; padding: 20px; }
  h1 { font-size: 14pt; margin-bottom: 2px; }
  h2 { font-size: 11pt; color: #555; margin-bottom: 4px; }
  h3 { font-size: 10pt; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 9pt; margin-bottom: 16px; }
  th { background: #1f2937; color: white; padding: 4px 6px; text-align: center;
       -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  th.left { text-align: left; }
  td { border: 0.5pt solid #ccc; padding: 3px 5px; text-align: center; height: 8mm; }
  td.label { text-align: left; font-weight: 600; }
  td.on-jour { background: #fef9c3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  td.on-nuit { background: #ede9fe; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @page { margin: 15mm; }
</style>
</head><body>
<h1>🚒 Caserne 300 — Disponibilités PR</h1>
<h2>${viewUser.nom} (${viewUser.matricule})</h2>
<h3>Période : ${fmtDate(activePeriode.dateDebut)} au ${fmtDate(activePeriode.dateFin)} — Total : ${selected.size} plage(s)</h3>`;

    for (let wi = 0; wi < weeks.length; wi++) {
      const week = weeks[wi];
      html += `<table>
<thead>
  <tr>
    <th class="left">Semaine ${wi + 1}</th>
    ${week.map(date => `<th>${DAY_FR[getDayOfWeek(date)]}<br/>${fmtDate(date)}</th>`).join("")}
  </tr>
</thead>
<tbody>`;
      for (const { plage, label } of [
        { plage: "jour", label: "☀️ Jour 06h-18h" },
        { plage: "nuit", label: "🌙 Nuit 18h-06h" },
      ]) {
        html += `<tr>
  <td class="label">${label}</td>
  ${week.map(date => {
    const key = `${date}_${plage}`;
    const isOn = selected.has(key);
    return `<td class="${isOn ? `on-${plage}` : ""}">${isOn ? "✓" : ""}</td>`;
  }).join("")}
</tr>`;
      }
      html += `</tbody></table>`;
    }
    html += `</body></html>`;

    const win = window.open("", "_blank");
    if (win) {
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 500);
    }
  };

  const isPeriodePubliee = activePeriode?.statut === "publié";
  const isReadOnly = isPeriodePubliee && !isAdmin;

  if (!activePeriode && periodes.length === 0) {
    return (
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl font-black text-white mb-6">{isAdmin ? "Disponibilités PR" : "Mes disponibilités"}</h1>
        <div className="bg-card border border-border rounded-xl p-12 text-center">
          <Calendar className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">Aucune période disponible pour le moment.</p>
        </div>
      </div>
    );
  }

  const weeks = activePeriode ? getWeeks(activePeriode.dateDebut, activePeriode.dateFin) : [];
  const viewUserName = isAdmin
    ? prUsers.find((u: any) => u.id.toString() === viewUserId)?.nom
    : undefined;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Ligne titre + Imprimer */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">{isAdmin ? "Disponibilités PR" : "Mes disponibilités"}</h1>
          <p className="text-muted-foreground text-sm mt-1">
            {isAdmin ? "Consultez et modifiez les disponibilités des PR" : "Sélectionnez les plages où vous êtes disponible"}
          </p>
        </div>
        {activePeriode && viewUserId && (
          <Button
            variant="outline"
            onClick={handlePrintDispos}
            className="border-border text-muted-foreground hover:text-white gap-2 shrink-0"
            data-testid="button-print-dispos"
          >
            <Printer className="w-4 h-4" />
            Imprimer
          </Button>
        )}
      </div>

      {/* Ligne sélecteurs + Sauvegarder */}
      <div className="flex items-center gap-3 flex-wrap">
        {periodes.length > 1 && (
          <Select value={activePeriodeId} onValueChange={v => setSelectedPeriodeId(v)}>
            <SelectTrigger className="w-52 bg-secondary border-border" data-testid="select-periode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortedPeriodes.map(p => (
                <SelectItem key={p.id} value={p.id.toString()}>
                  {formatDate(p.dateDebut)} – {formatDate(p.dateFin)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {isAdmin && prUsers.length > 0 && (
          <Select value={viewUserId} onValueChange={v => setSelectedUserId(v)}>
            <SelectTrigger className="w-52 bg-secondary border-border" data-testid="select-pr-admin">
              <SelectValue placeholder="Sélectionner un PR" />
            </SelectTrigger>
            <SelectContent>
              {prUsers.map((u: any) => (
                <SelectItem key={u.id} value={u.id.toString()}>
                  {u.nom}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <div className="ml-auto">
          <Button
            onClick={handleSave}
            disabled={saving || isReadOnly}
            className="bg-primary hover:bg-primary/90 gap-2 disabled:opacity-40"
            data-testid="button-save-dispos"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Sauvegarder ({selected.size} plage{selected.size !== 1 ? "s" : ""})
          </Button>
        </div>
      </div>

      {isAdmin && viewUserName && (
        <div className="bg-card border border-indigo-800/40 rounded-xl px-5 py-3 flex items-center gap-3">
          <User className="w-4 h-4 text-indigo-400" />
          <span className="text-indigo-300 font-medium text-sm">Affichage des disponibilités de : <strong>{viewUserName}</strong></span>
          {isPeriodePubliee && (
            <Badge variant="outline" className="border-green-700 text-green-400 text-xs ml-2">Période publiée — lecture/écriture admin</Badge>
          )}
        </div>
      )}

      {isReadOnly && (
        <div className="bg-card border border-green-800/50 rounded-xl px-5 py-3 flex items-center gap-3">
          <span className="text-green-400 text-lg">🔒</span>
          <div>
            <p className="text-green-400 font-semibold text-sm">Période publiée — saisie verrouillée</p>
            <p className="text-muted-foreground text-xs">L'horaire a été publié. Vous ne pouvez plus modifier vos disponibilités pour cette période.</p>
          </div>
        </div>
      )}

      {activePeriode && (
        <div className="bg-card border border-border rounded-xl px-5 py-4 flex items-center gap-4 flex-wrap">
          <div>
            <div className="text-xs text-muted-foreground uppercase tracking-wide">Période</div>
            <div className="font-semibold text-white">
              {formatDate(activePeriode.dateDebut)} — {formatDate(activePeriode.dateFin)}
            </div>
          </div>
          <div className="flex items-center gap-2 ml-auto flex-wrap">
            <div className="flex items-center gap-2 text-sm">
              <div className="w-4 h-4 rounded bg-amber-900/50 border border-amber-600/50 flex-shrink-0" />
              <span className="text-muted-foreground text-xs">☀️ Jour (06h–18h)</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <div className="w-4 h-4 rounded bg-blue-900/50 border border-blue-600/50 flex-shrink-0" />
              <span className="text-muted-foreground text-xs">🌙 Nuit (18h–06h)</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <div className="w-4 h-4 rounded bg-primary/30 border border-primary/60 flex-shrink-0" />
              <span className="text-muted-foreground text-xs">Sélectionné</span>
            </div>
          </div>
        </div>
      )}

      {loadingDispos && <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>}

      {isAdmin && prUsers.length === 0 && (
        <div className="bg-card border border-border rounded-xl p-12 text-center">
          <User className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">Aucun PR actif trouvé.</p>
        </div>
      )}

      {!loadingDispos && weeks.map((week, wi) => {
        const allDates = week;
        const joursKeys = allDates.map(d => `${d}_jour`);
        const nuitsKeys = allDates.map(d => `${d}_nuit`);
        const allJoursOn = joursKeys.every(k => selected.has(k));
        const allNuitsOn = nuitsKeys.every(k => selected.has(k));

        return (
          <div key={wi} className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-secondary/50 border-b border-border flex items-center justify-between">
              <h3 className="font-semibold text-sm text-white">Semaine {wi + 1}</h3>
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isReadOnly}
                  className={`text-xs h-7 gap-1 ${allJoursOn ? "text-amber-400 bg-amber-900/20" : "text-muted-foreground"}`}
                  onClick={() => selectAllDay(allDates, "jour")}
                  data-testid={`button-select-all-jour-${wi}`}
                >
                  <Sun className="w-3 h-3" />
                  {allJoursOn ? "Désél. jours" : "Sél. jours"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isReadOnly}
                  className={`text-xs h-7 gap-1 ${allNuitsOn ? "text-blue-400 bg-blue-900/20" : "text-muted-foreground"}`}
                  onClick={() => selectAllDay(allDates, "nuit")}
                  data-testid={`button-select-all-nuit-${wi}`}
                >
                  <Moon className="w-3 h-3" />
                  {allNuitsOn ? "Désél. nuits" : "Sél. nuits"}
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border/50">
                    <th className="px-3 py-2.5 text-left text-xs text-muted-foreground font-medium w-28">Plage</th>
                    {week.map(date => {
                      const dow = getDayOfWeek(date);
                      return (
                        <th key={date} className="px-2 py-2.5 text-center text-xs text-muted-foreground font-medium min-w-[90px]">
                          <div>{DAY_NAMES_FR[dow]}</div>
                          <div className="text-white font-semibold">{date.substring(8)}</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {[
                    { plage: "jour", label: "☀️ Jour", color: "amber" },
                    { plage: "nuit", label: "🌙 Nuit", color: "blue" },
                  ].map(({ plage, label, color }) => (
                    <tr key={plage} className="border-b border-border/30">
                      <td className={`px-3 py-2 text-xs font-semibold ${color === "amber" ? "text-amber-400" : "text-blue-400"}`}>
                        {label}
                        <div className="text-muted-foreground font-normal text-xs leading-tight">
                          {plage === "jour" ? "06h–18h" : "18h–06h"}
                        </div>
                      </td>
                      {week.map(date => {
                        const key = `${date}_${plage}`;
                        const isOn = selected.has(key);
                        const locked = isReadOnly;
                        return (
                          <td key={date} className="px-2 py-2 text-center">
                            <button
                              onClick={() => toggle(key)}
                              disabled={locked}
                              className={`w-full h-10 rounded-lg border transition-all text-xs font-medium ${locked ? "opacity-50 cursor-not-allowed" : "cursor-pointer"} ${isOn
                                ? color === "amber"
                                  ? "bg-amber-900/60 border-amber-600/70 text-amber-300"
                                  : "bg-blue-900/60 border-blue-600/70 text-blue-300"
                                : "bg-secondary/50 border-border hover:border-muted-foreground text-muted-foreground hover:text-foreground"
                              }`}
                              data-testid={`cell-${key}`}
                            >
                              {isOn ? <CheckCircle className="w-4 h-4 mx-auto" /> : <span className="opacity-40">+</span>}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
