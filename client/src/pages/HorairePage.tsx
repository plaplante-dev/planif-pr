import { useState } from "react";
import type React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  RefreshCw, Loader2, Calendar, Edit2, Save, X, Check, Printer, BarChart2
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { formatDate, getWeeks, DAY_NAMES_FR, getDayOfWeek } from "@/lib/utils";
import type { Periode } from "@shared/schema";

export default function HorairePage() {
  const { isAdmin, user: currentUser } = useAuth();
  const { toast } = useToast();
  const [selectedPeriodeId, setSelectedPeriodeId] = useState<string>("");
  const [generating, setGenerating] = useState(false);
  const [editAssignation, setEditAssignation] = useState<any | null>(null);
  const [editForm, setEditForm] = useState<{ userId1: string; userId2: string }>({ userId1: "", userId2: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [showAllPR, setShowAllPR] = useState(false);
  const [highlightUserId, setHighlightUserId] = useState<string>(""); // PR mis en évidence

  const { data: periodes = [] } = useQuery<Periode[]>({ queryKey: ["/api/periodes"] });
  // PR only sees published periods
  const sortedPeriodes = [...periodes]
    .filter(p => isAdmin || p.statut === "publié")
    .sort((a, b) => b.dateDebut.localeCompare(a.dateDebut));

  const today = new Date().toISOString().split("T")[0];
  const todayPeriode = sortedPeriodes.find(p => p.dateDebut <= today && p.dateFin >= today);
  const activePeriodeId = selectedPeriodeId || (todayPeriode?.id?.toString() ?? sortedPeriodes[0]?.id?.toString() ?? "");
  const activePeriode = periodes.find(p => p.id.toString() === activePeriodeId);

  const { data: assignations = [], isLoading: loadingAssig } = useQuery<any[]>({
    queryKey: [`/api/periodes/${activePeriodeId}/assignations`],
    enabled: !!activePeriodeId,
  });

  const { data: users = [] } = useQuery<any[]>({ queryKey: ["/api/users"] });
  const prUsers = users.filter((u: any) => u.role === "pr" && u.statut === "actif");
  const userMap = new Map(users.map((u: any) => [u.id, u]));

  // Available dispos for the assignation being edited + mise en évidence
  const { data: allDispos = [] } = useQuery<any[]>({
    queryKey: [`/api/periodes/${activePeriodeId}/disponibilites`],
    enabled: !!activePeriodeId && isAdmin,
  });

  // Set des clés de plages où le PR mis en évidence est disponible
  const highlightDispoKeys = highlightUserId
    ? new Set(allDispos.filter((d: any) => d.userId === Number(highlightUserId)).map((d: any) => `${d.date}_${d.plage}`))
    : new Set<string>();

  const assignMap = new Map<string, any>();
  for (const a of assignations) {
    assignMap.set(`${a.date}_${a.plage}`, a);
  }

  const weeks = activePeriode ? getWeeks(activePeriode.dateDebut, activePeriode.dateFin) : [];

  // PRs available for a given date+plage
  const getAvailablePRs = (date: string, plage: string): Set<number> => {
    const key = `${date}_${plage}`;
    return new Set(allDispos.filter((d: any) => `${d.date}_${d.plage}` === key).map((d: any) => Number(d.userId)));
  };

  const handleGenerate = async () => {
    if (!activePeriodeId) return;
    setGenerating(true);
    try {
      const res = await apiRequest("POST", `/api/periodes/${activePeriodeId}/generer-horaire`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      queryClient.invalidateQueries({ queryKey: [`/api/periodes/${activePeriodeId}/assignations`] });
      const count = Array.isArray(data.assignations) ? data.assignations.length : 0;
      const warnings: string[] = data.warnings || [];
      toast({
        title: "Horaire généré",
        description: warnings.length > 0
          ? `${count} plage(s) créées. ⚠️ ${warnings[0]}`
          : `${count} plage(s) créées avec succès.`,
      });
    } catch (e: any) {
      toast({ title: "Impossible de générer l'horaire", description: e.message, variant: "destructive" });
    } finally {
      setGenerating(false);
    }
  };

  const openEdit = (a: any) => {
    setShowAllPR(false);
    setEditAssignation(a);
    setEditForm({
      userId1: a.userId1 != null ? a.userId1.toString() : "",
      userId2: a.userId2 != null ? a.userId2.toString() : "",
    });
  };

  const handleSaveEdit = async () => {
    if (!editAssignation) return;
    setSavingEdit(true);
    try {
      const payload: any = {
        userId1: editForm.userId1 !== "" ? Number(editForm.userId1) : null,
        userId2: editForm.userId2 !== "" ? Number(editForm.userId2) : null,
      };
      const res = await apiRequest("PUT", `/api/assignations/${editAssignation.id}`, payload);
      if (!res.ok) throw new Error("Erreur de sauvegarde");
      queryClient.invalidateQueries({ queryKey: [`/api/periodes/${activePeriodeId}/assignations`] });
      toast({ title: "Assignation modifiée" });
      setEditAssignation(null);
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSommaire = async () => {
    if (!activePeriodeId || !activePeriode) return;
    try {
      const res = await apiRequest("GET", `/api/periodes/${activePeriodeId}/stats/sommaire`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      const fmtDate = (s: string) => { const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };
      const rows = data.map((pr: any) => `
        <tr>
          <td>${pr.nom}</td>
          <td>${pr.matricule}</td>
          <td style="text-align:center">${pr.plagesMinimum}</td>
          <td style="text-align:center">${pr.nbDisposJour}</td>
          <td style="text-align:center">${pr.nbDisposNuit}</td>
          <td style="text-align:center">${pr.nbAssignJour}</td>
          <td style="text-align:center">${pr.nbAssignNuit}</td>
          <td style="text-align:center;font-weight:bold">${pr.nbAssignTotal}</td>
        </tr>`).join("");

      const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Sommaire PR — ${fmtDate(activePeriode.dateDebut)} au ${fmtDate(activePeriode.dateFin)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #111; padding: 20px; }
  h1 { font-size: 14pt; margin-bottom: 4px; }
  h2 { font-size: 11pt; color: #555; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 10pt; }
  th { background: #1f2937; color: white; padding: 6px 8px; text-align: left;
       -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  th.center { text-align: center; }
  td { border: 0.5pt solid #ccc; padding: 5px 8px; }
  tr:nth-child(even) td { background: #f5f5f5; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @media print { body { padding: 0; } }
  @page { margin: 15mm; }
</style>
</head><body>
<h1>🚒 Caserne 300 — Sommaire des assignations PR</h1>
<h2>Période : ${fmtDate(activePeriode.dateDebut)} au ${fmtDate(activePeriode.dateFin)}</h2>
<table>
<thead>
  <tr>
    <th>Nom</th>
    <th>Matricule</th>
    <th class="center">Min plages</th>
    <th class="center">Dispos Jour</th>
    <th class="center">Dispos Nuit</th>
    <th class="center">Assign. Jour</th>
    <th class="center">Assign. Nuit</th>
    <th class="center">Total</th>
  </tr>
</thead>
<tbody>${rows}</tbody>
</table>
</body></html>`;

      const win = window.open("", "_blank");
      if (win) {
        win.document.write(html);
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 600);
      }
    } catch (e: any) {
      toast({ title: "Erreur sommaire", description: e.message, variant: "destructive" });
    }
  };

  const handlePrint = () => {
    // Si admin a sélectionné un PR en évidence, injecter un style print temporaire
    // pour que ce PR apparaisse en surbrillance jaune à l'impression
    const prevStyle = document.getElementById("__print-highlight-override__");
    if (prevStyle) prevStyle.remove();
    if (highlightUserId) {
      const style = document.createElement("style");
      style.id = "__print-highlight-override__";
      style.innerHTML = `@media print { .highlight-admin-pr { background: #fef08a !important; font-weight: 700 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`;
      document.head.appendChild(style);
    }
    window.print();
  };

  const getUserName = (id: number | null) => {
    if (id == null) return null;
    return userMap.get(id)?.nom ?? `PR#${id}`;
  };

  const getUserBadge = (id: number | null) => {
    if (id == null) return null;
    const u = userMap.get(id);
    if (!u) return null;
    const classes: Record<string, string> = {
      "élevé": "text-green-400 bg-green-900/30 border-green-700/50",
      "moyen": "text-blue-400 bg-blue-900/30 border-blue-700/50",
      "bas": "text-amber-400 bg-amber-900/30 border-amber-700/50",
    };
    return (
      <span className={`text-xs px-1.5 py-0.5 rounded border ${classes[u.niveauConfiance] || ""}`}>
        {u.niveauConfiance}
      </span>
    );
  };

  // For print: highlight current user's name
  // cellIsHighlight : true si la cellule courante a le PR en évidence assigné
  // cellHasBlue : true si la cellule a un fond bleu (dispo ou assigné en évidence)
  const renderPRName = (id: number | null, cellHasBlue = false) => {
    const name = getUserName(id);
    if (name == null) return <span className="text-muted-foreground text-xs italic">–</span>;
    const isCurrent = !highlightUserId && currentUser && id === currentUser.id;
    const isHighlighted = !!highlightUserId && id === Number(highlightUserId);

    if (isCurrent) {
      return <span className="highlight-current-pr">{name}</span>;
    }
    if (isHighlighted) {
      // PR en évidence : rouge bold à l'écran, jaune à l'impression via classe
      return <span className="highlight-admin-pr" style={{ color: "#dc2626", fontWeight: 700, fontSize: 12 }}>{name}</span>;
    }
    if (cellHasBlue) {
      // Fond bleu (dispo ou assigné) — tous les autres noms en noir pour lisibilité
      return <span style={{ color: "#111827", fontSize: 12, fontWeight: 500 }}>{name}</span>;
    }
    return <span className="text-xs font-medium text-white">{name}</span>;
  };

  // PRs to show in edit dialog
  const editAvailable = editAssignation
    ? getAvailablePRs(editAssignation.date, editAssignation.plage)
    : new Set<number>();

  // Les PR actuellement assignés doivent toujours apparaître dans la liste (même sans dispo)
  const assignedIdsInEdit = new Set([
    editForm.userId1 !== "" ? Number(editForm.userId1) : null,
    editForm.userId2 !== "" ? Number(editForm.userId2) : null,
  ].filter(Boolean) as number[]);

  const filteredPRsForEdit = prUsers.filter((u: any) =>
    showAllPR || editAvailable.has(u.id) || assignedIdsInEdit.has(u.id)
  );

  return (
    <div className="space-y-6 max-w-6xl mx-auto print-area" id="print-area">

      {/* Ligne 1 : Titre + bouton Imprimer à droite */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">
            Horaire PR
            {activePeriode && (
              <span className="text-lg font-normal text-muted-foreground ml-3">
                {formatDate(activePeriode.dateDebut)} — {formatDate(activePeriode.dateFin)}
              </span>
            )}
          </h1>
          <p className="text-muted-foreground text-sm mt-1 no-print">Consultation et gestion des assignations</p>
        </div>
        {assignations.length > 0 && (
          <Button
            variant="outline"
            onClick={handlePrint}
            className="border-border text-muted-foreground hover:text-white gap-2 no-print flex-shrink-0"
            data-testid="button-print-horaire"
          >
            <Printer className="w-4 h-4" />
            Imprimer
          </Button>
        )}
      </div>

      {/* Ligne 2 : Contrôles — sélecteur période | sélecteur PR (centré) | Sommaire + Générer */}
      <div className="flex items-center gap-3 flex-wrap no-print">
        {sortedPeriodes.length > 1 && (
          <Select value={activePeriodeId} onValueChange={setSelectedPeriodeId}>
            <SelectTrigger className="w-52 bg-secondary border-border" data-testid="select-periode-horaire">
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

        {/* Sélecteur PR en évidence — centré avec bordure rouge */}
        {isAdmin && assignations.length > 0 && (
          <Select value={highlightUserId} onValueChange={setHighlightUserId}>
            <SelectTrigger
              className="w-52 bg-secondary"
              style={{ border: "2px solid #ef4444" }}
              data-testid="select-highlight-pr"
            >
              <SelectValue placeholder="Mettre en évidence…" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">Aucun PR en évidence</SelectItem>
              {prUsers.map((u: any) => (
                <SelectItem key={u.id} value={u.id.toString()}>
                  {u.nom}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <div className="flex-1" />

        {isAdmin && assignations.length > 0 && (
          <Button
            variant="outline"
            onClick={handleSommaire}
            className="border-cyan-700/50 text-cyan-400 hover:bg-cyan-900/20 gap-2"
            data-testid="button-sommaire"
          >
            <BarChart2 className="w-4 h-4" />
            Sommaire
          </Button>
        )}
        {isAdmin && activePeriode?.statut !== "publié" && (
          <Button
            variant="outline"
            onClick={handleGenerate}
            disabled={generating}
            className="border-blue-700/50 text-blue-400 hover:bg-blue-900/20 gap-2"
            data-testid="button-generate"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            {assignations.length > 0 ? "Regénérer" : "Générer"} l'horaire
          </Button>
        )}
      </div>

      {activePeriode && (
        <div className="bg-card border border-border rounded-xl px-5 py-4 flex items-center gap-4 flex-wrap no-print">
          <div>
            <div className="text-xs text-muted-foreground uppercase tracking-wide">Période</div>
            <div className="font-semibold text-white">
              {formatDate(activePeriode.dateDebut)} — {formatDate(activePeriode.dateFin)}
            </div>
          </div>
          <Badge
            variant="outline"
            className={activePeriode.statut === "publié"
              ? "border-green-700 text-green-400"
              : "border-amber-700 text-amber-400"}
          >
            {activePeriode.statut === "publié" ? "✓ Publié" : "Brouillon"}
          </Badge>
          <div className="ml-auto text-sm text-muted-foreground">
            {assignations.length} plage{assignations.length !== 1 ? "s" : ""} créée{assignations.length !== 1 ? "s" : ""}
          </div>
        </div>
      )}

      {!activePeriodeId && (
        <div className="bg-card border border-border rounded-xl p-12 text-center">
          <Calendar className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">Aucune période disponible.</p>
        </div>
      )}

      {activePeriodeId && assignations.length === 0 && !loadingAssig && (
        <div className="bg-card border border-border rounded-xl p-12 text-center">
          <Calendar className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">Aucun horaire généré pour cette période.</p>
          {isAdmin && (
            <Button
              onClick={handleGenerate}
              disabled={generating}
              className="bg-primary hover:bg-primary/90 gap-2"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              Générer l'horaire
            </Button>
          )}
        </div>
      )}

      {loadingAssig && <div className="flex justify-center py-8"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>}

      {/* Schedule weeks */}
      {!loadingAssig && assignations.length > 0 && weeks.map((week, wi) => (
        <div key={wi} className="bg-card border border-border rounded-xl overflow-hidden print-schedule-week">
          <div className="px-4 py-3 bg-secondary/50 border-b border-border">
            <h3 className="font-semibold text-sm text-white">Semaine {wi + 1}</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="schedule-table w-full">
              <thead>
                <tr>
                  <th className="text-left">Plage</th>
                  {week.map(date => {
                    const dow = getDayOfWeek(date);
                    return (
                      <th key={date}>
                        <div className="th-day" style={{ fontSize: 14, fontWeight: 700 }}>{DAY_NAMES_FR[dow]}</div>
                        <div style={{ fontSize: 13, fontWeight: 600, opacity: 0.9 }}>{date.substring(5)}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {[
                  { plage: "jour", label: "☀️ Jour 06h-18h", rowClass: "plage-jour" },
                  { plage: "nuit", label: "🌙 Nuit 18h-06h", rowClass: "plage-nuit" },
                ].map(({ plage, label, rowClass }) => (
                  <tr key={plage} className={rowClass}>
                    <td className="font-semibold text-xs whitespace-nowrap">{label}</td>
                    {week.map(date => {
                      const a = assignMap.get(`${date}_${plage}`);
                      const isEditable = isAdmin && activePeriode?.statut !== "publié";
                      const hasAssignation = !!a;
                      const cellKey = `${date}_${plage}`;
                      const isHighlightDispo = !!highlightUserId && highlightDispoKeys.has(cellKey);
                      const isHighlightAssigned = !!highlightUserId && a &&
                        (a.userId1 === Number(highlightUserId) || a.userId2 === Number(highlightUserId));

                      // Fond bleu pâle si disponible non assigné, fond bleu léger si assigné
                      const cellStyle: React.CSSProperties = isHighlightAssigned
                        ? { background: "#dbeafe" }  // bleu pâle assigné
                        : isHighlightDispo
                        ? { background: "#eff6ff" }  // bleu très pâle disponible
                        : {};

                      if (!a) return (
                        <td key={date} className="text-center" style={{ color: "#6b7280", fontSize: 12, ...cellStyle }}>—</td>
                      );

                      const isEmpty = a.userId1 == null && a.userId2 == null;
                      return (
                        <td key={date} className="relative group" style={cellStyle}>
                          {/* cellHasBlue = vrai dès qu'il y a un fond bleu (dispo ou assigné) */}
                          {(() => {
                            const cellHasBlue = !!(isHighlightAssigned || isHighlightDispo);
                            return (
                              <div className="space-y-1">
                                {a.userId1 != null ? (
                                  <div className="flex items-center gap-1">
                                    {renderPRName(a.userId1, cellHasBlue)}
                                    {isAdmin && getUserBadge(a.userId1)}
                                  </div>
                                ) : isEmpty ? (
                                  <div className="text-xs text-red-400 italic">Vide</div>
                                ) : null}
                                {a.userId2 != null ? (
                                  <div className="flex items-center gap-1">
                                    {renderPRName(a.userId2, cellHasBlue)}
                                    {isAdmin && getUserBadge(a.userId2)}
                                  </div>
                                ) : !isEmpty && a.userId1 != null ? (
                                  <div className="text-xs text-amber-400 italic">1 PR seulement</div>
                                ) : null}
                              </div>
                            );
                          })()}
                          {isEditable && hasAssignation && (
                            <button
                              onClick={() => openEdit(a)}
                              className="absolute top-1 right-1 w-5 h-5 rounded bg-secondary/80 hidden group-hover:flex items-center justify-center text-muted-foreground hover:text-white transition-all"
                              data-testid={`button-edit-assignation-${a.id}`}
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {/* Edit assignation dialog */}
      <Dialog open={!!editAssignation} onOpenChange={(open) => { if (!open) setEditAssignation(null); }}>
        <DialogContent
          className="bg-card border-border max-w-sm"
          onInteractOutside={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>Modifier l'assignation</DialogTitle>
          </DialogHeader>
          {editAssignation && (
            <div className="space-y-4 py-2">
              <div className="text-sm text-muted-foreground">
                {editAssignation.date} — {editAssignation.plage === "jour" ? "☀️ Jour" : "🌙 Nuit"}
              </div>
              {!showAllPR && editAvailable.size === 0 && (
                <p className="text-xs text-amber-400">Aucun PR disponible pour cette plage.</p>
              )}
              {!showAllPR && (
                <p className="text-xs text-muted-foreground">
                  Affichage des {editAvailable.size} PR disponibles pour cette plage.
                  {assignedIdsInEdit.size > 0 && [...assignedIdsInEdit].some(id => !editAvailable.has(id)) && (
                    <span className="text-amber-400"> Les PR marqués ⚠️ ne sont pas disponibles.</span>
                  )}
                </p>
              )}
              <div className="space-y-1.5">
                <label className="text-sm font-medium">PR 1</label>
                <Select value={editForm.userId1} onValueChange={v => setEditForm(f => ({ ...f, userId1: v }))}>
                  <SelectTrigger className="bg-secondary border-border" data-testid="select-pr1">
                    <SelectValue placeholder="— Aucun —" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">— Aucun —</SelectItem>
                    {(showAllPR ? prUsers : filteredPRsForEdit).map((u: any) => (
                      <SelectItem key={u.id} value={u.id.toString()}>
                        {u.nom} ({u.niveauConfiance}){!editAvailable.has(u.id) ? " ⚠️" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">PR 2</label>
                <Select value={editForm.userId2} onValueChange={v => setEditForm(f => ({ ...f, userId2: v }))}>
                  <SelectTrigger className="bg-secondary border-border" data-testid="select-pr2">
                    <SelectValue placeholder="— Aucun —" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">— Aucun —</SelectItem>
                    {(showAllPR ? prUsers : filteredPRsForEdit).map((u: any) => (
                      <SelectItem key={u.id} value={u.id.toString()}>
                        {u.nom} ({u.niveauConfiance}){!editAvailable.has(u.id) ? " ⚠️" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {!showAllPR && (
                <button
                  className="text-xs text-primary hover:underline"
                  onClick={() => setShowAllPR(true)}
                  data-testid="button-show-all-pr"
                >
                  Afficher tous les PR (assignation exceptionnelle)
                </button>
              )}
              {showAllPR && (
                <p className="text-xs text-amber-400">⚠️ Les PR marqués ⚠️ ne sont pas disponibles pour cette plage.</p>
              )}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEditAssignation(null)} className="border-border">
              <X className="w-4 h-4 mr-1" /> Annuler
            </Button>
            <Button onClick={handleSaveEdit} disabled={savingEdit} className="bg-primary hover:bg-primary/90" data-testid="button-save-edit">
              {savingEdit ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />}
              Sauvegarder
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
