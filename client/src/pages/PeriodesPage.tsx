import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Plus, Edit2, Trash2, Loader2, Calendar, Mail, AlertCircle, X, Save, Printer, Send, RefreshCw
} from "lucide-react";
import EmailSendModal, { type EmailType } from "@/components/EmailSendModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { formatDate, getDatesInRange, getWeeks, getDayOfWeek } from "@/lib/utils";
import type { Periode } from "@shared/schema";

const EMPTY_FORM = { dateDebut: "", dateFin: "", dateLimiteDispo: "" };

export default function PeriodesPage() {
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editPeriode, setEditPeriode] = useState<Periode | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [printingSignatures, setPrintingSignatures] = useState<Record<number, boolean>>({});
  const [publishConfirmId, setPublishConfirmId] = useState<number | null>(null);

  // Modal d'envoi courriel universel
  const [emailModal, setEmailModal] = useState<{
    periodeId: number;
    type: EmailType;
    title: string;
    targetUserIds?: number[];
  } | null>(null);

  // Ré-envoi : sélection des PR
  const [reenvoyerPeriode, setReenvoyerPeriode] = useState<Periode | null>(null);
  const [reenvoyerUsers, setReenvoyerUsers] = useState<number[]>([]);

  const { data: periodes = [], isLoading } = useQuery<Periode[]>({ queryKey: ["/api/periodes"] });
  const { data: users = [] } = useQuery<any[]>({ queryKey: ["/api/users"] });
  const activePRs = users.filter((u: any) => u.role === "pr" && u.statut === "actif");
  const sorted = [...periodes].sort((a, b) => b.dateDebut.localeCompare(a.dateDebut));

  const openAdd = () => { setEditPeriode(null); setForm(EMPTY_FORM); setDialogOpen(true); };
  const openEdit = (p: Periode) => { setEditPeriode(p); setForm({ dateDebut: p.dateDebut, dateFin: p.dateFin, dateLimiteDispo: p.dateLimiteDispo || "" }); setDialogOpen(true); };

  const handlePublish = async (periodeId: number) => {
    setPublishConfirmId(null);
    try {
      const res = await apiRequest("POST", `/api/periodes/${periodeId}/publier`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      queryClient.invalidateQueries({ queryKey: ["/api/periodes"] });
      // Ouvrir le modal d'envoi courriel après publication
      setEmailModal({
        periodeId,
        type: "horaire",
        title: "Envoi de l'horaire aux PR",
      });
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    }
  };

  const openReeenvoi = (p: Periode) => {
    setReenvoyerPeriode(p);
    setReenvoyerUsers(activePRs.map((u: any) => u.id));
  };
  const toggleUser = (id: number) => {
    setReenvoyerUsers(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };
  const handleConfirmReeenvoi = () => {
    if (!reenvoyerPeriode || reenvoyerUsers.length === 0) return;
    const periode = reenvoyerPeriode;
    const userIds = [...reenvoyerUsers];
    setReenvoyerPeriode(null);
    setEmailModal({
      periodeId: periode.id,
      type: periode.statut === "publié" ? "horaire" : "rappel",
      title: "Ré-envoi de l'horaire",
      targetUserIds: userIds,
    });
  };

  const handleSave = async () => {
    if (!form.dateDebut || !form.dateFin) {
      toast({ title: "Erreur", description: "Les deux dates sont requises", variant: "destructive" }); return;
    }
    if (form.dateDebut > form.dateFin) {
      toast({ title: "Erreur", description: "La date de début doit être avant la date de fin", variant: "destructive" }); return;
    }
    setSaving(true);
    try {
      const res = editPeriode
        ? await apiRequest("PUT", `/api/periodes/${editPeriode.id}`, form)
        : await apiRequest("POST", "/api/periodes", form);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      queryClient.invalidateQueries({ queryKey: ["/api/periodes"] });
      toast({ title: editPeriode ? "Période modifiée" : "Période créée" });
      setDialogOpen(false);
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally { setSaving(false); }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await apiRequest("DELETE", `/api/periodes/${id}`);
      if (!res.ok) throw new Error("Erreur lors de la suppression");
      queryClient.invalidateQueries({ queryKey: ["/api/periodes"] });
      toast({ title: "Période supprimée" });
      setDeleteConfirm(null);
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    }
  };

  const handleSendEmail = (id: number) => {
    setEmailModal({ periodeId: id, type: "disponibilite", title: "Envoi des courriels de disponibilité" });
  };

  const handlePrintSignatures = async (p: Periode) => {
    setPrintingSignatures(s => ({ ...s, [p.id]: true }));
    try {
      const parseJson = async (res: Response) => {
        const text = await res.text();
        if (!text || (!text.trim().startsWith("[") && !text.trim().startsWith("{"))) {
          throw new Error("Réponse invalide du serveur. Assurez-vous d'utiliser l'application sur Netlify.");
        }
        return JSON.parse(text);
      };
      const [assignRes, usersRes] = await Promise.all([
        apiRequest("GET", `/api/periodes/${p.id}/assignations`).then(parseJson),
        apiRequest("GET", `/api/users`).then(parseJson),
      ]);
      const assignations: any[] = Array.isArray(assignRes) ? assignRes : [];
      const allUsers: any[] = Array.isArray(usersRes) ? usersRes : [];
      const userMap = new Map(allUsers.map((u: any) => [u.id, u]));

      const dates = getDatesInRange(p.dateDebut, p.dateFin);
      const weeks = getWeeks(p.dateDebut, p.dateFin);

      const assignMap = new Map<string, any>();
      for (const a of assignations) assignMap.set(`${a.date}_${a.plage}`, a);

      const DAY_FR: Record<number, string> = { 0: 'Dim', 1: 'Lun', 2: 'Mar', 3: 'Mer', 4: 'Jeu', 5: 'Ven', 6: 'Sam' };
      const fmtDate = (s: string) => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
      const dateDebutFmt = fmtDate(p.dateDebut);
      const dateFinFmt = fmtDate(p.dateFin);

      // Paysage 8.5×11, marges 6mm → zone utile ≈ 267×203mm
      // Budget vertical : en-tête 18mm + th 7mm + 14 rangées × 12mm = 168mm + pied 8mm = 201mm ✓
      // Colonnes : date(17)+de(12)+à(12)+nb(10) = 51mm ; 2×(sig(46)+nom(28)+matr(15)) = 178mm → 229mm < 267mm ✓
      let html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Feuillet de signatures — ${dateDebutFmt} au ${dateFinFmt}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; background: white; }
  .header { text-align: center; margin-bottom: 3mm; padding-bottom: 3mm; border-bottom: 1.5pt solid #b91c1c; }
  .header h1 { font-size: 12pt; font-weight: bold; margin-bottom: 1mm; }
  .header h2 { font-size: 10.5pt; font-weight: bold; letter-spacing: 0.5px; margin-bottom: 1mm; }
  .header h3 { font-size: 9.5pt; font-weight: bold; margin-bottom: 1mm; }
  .header .sub { font-size: 9pt; color: #444; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  col.c-date { width: 17mm; }
  col.c-de   { width: 12mm; }
  col.c-a    { width: 12mm; }
  col.c-nb   { width: 10mm; }
  col.c-sig  { width: 46mm; }
  col.c-nom  { width: 28mm; }
  col.c-matr { width: 15mm; }
  th {
    background: #1f2937;
    color: white;
    padding: 2pt 3pt;
    font-size: 8.5pt;
    text-align: center;
    border: 0.5pt solid #374151;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    line-height: 1.3;
  }
  th.left { text-align: left; }
  td {
    border: 0.5pt solid #9ca3af;
    padding: 1pt 2pt;
    vertical-align: middle;
    height: 12mm;
    font-size: 9pt;
  }
  td.date-cell { text-align: center; font-weight: 700; line-height: 1.3; }
  td.time-cell { text-align: center; font-weight: 600; }
  td.nb-cell   { text-align: center; font-weight: 600; }
  td.sig-cell  { padding: 0; }
  td.nom-cell  { padding: 1pt 4pt; word-break: break-word; }
  td.matr-cell { text-align: center; }
  td.jour { background: #ffffff; }
  td.nuit { background: #ede9fe; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .footer {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    margin-top: 4mm;
    font-size: 9pt;
  }
  .sig-line { display: inline-block; border-bottom: 0.5pt solid #333; min-width: 55mm; margin-left: 2mm; }
  .week-page { page-break-after: always; }
  .week-page:last-child { page-break-after: auto; }
  @page { size: landscape; margin: 6mm; }
</style>
</head><body>`;

      for (let wi = 0; wi < weeks.length; wi++) {
        const w = weeks[wi];
        const weekStart = fmtDate(w[0]);
        const weekEnd = fmtDate(w[w.length - 1]);

        html += `<div class="week-page">
<div class="header">
  <h1>Planification des horaires PR &mdash; Caserne 300</h1>
  <h2>FEUILLE DE TEMPS</h2>
  <h3>GARDE PREMIER R&Eacute;PONDANT</h3>
  <div class="sub">P&eacute;riode&nbsp;: ${dateDebutFmt} au ${dateFinFmt}&nbsp;&nbsp;|&nbsp;&nbsp;Semaine&nbsp;${wi + 1}&nbsp;: ${weekStart} au ${weekEnd}</div>
</div>
<table>
  <colgroup>
    <col class="c-date"><col class="c-de"><col class="c-a"><col class="c-nb">
    <col class="c-sig"><col class="c-nom"><col class="c-matr">
    <col class="c-sig"><col class="c-nom"><col class="c-matr">
  </colgroup>
  <thead>
    <tr>
      <th class="left" rowspan="2">Date</th>
      <th rowspan="2">De</th>
      <th rowspan="2">&Agrave;</th>
      <th rowspan="2">Nb<br/>h.</th>
      <th colspan="3" style="border-bottom:0.5pt solid #374151">PR 1</th>
      <th colspan="3" style="border-bottom:0.5pt solid #374151">PR 2</th>
    </tr>
    <tr>
      <th>Signature</th><th>Nom</th><th>Matricule</th>
      <th>Signature</th><th>Nom</th><th>Matricule</th>
    </tr>
  </thead>
  <tbody>`;

        for (const date of w) {
          const dow = getDayOfWeek(date);
          const dayName = DAY_FR[dow];
          const dateShort = fmtDate(date);
          const aJour = assignMap.get(`${date}_jour`);
          const aNuit = assignMap.get(`${date}_nuit`);
          const u1j = aJour ? userMap.get(aJour.userId1) : null;
          const u2j = aJour ? userMap.get(aJour.userId2) : null;
          const u1n = aNuit ? userMap.get(aNuit.userId1) : null;
          const u2n = aNuit ? userMap.get(aNuit.userId2) : null;

          html += `
    <tr>
      <td class="date-cell" rowspan="2" style="background:#f9fafb;-webkit-print-color-adjust:exact;print-color-adjust:exact">${dayName}<br/>${dateShort}</td>
      <td class="time-cell jour">06h00</td>
      <td class="time-cell jour">18h00</td>
      <td class="nb-cell jour">12</td>
      <td class="sig-cell jour"></td>
      <td class="nom-cell jour">${u1j ? u1j.nom : ''}</td>
      <td class="matr-cell jour">${u1j ? (u1j.matricule || '') : ''}</td>
      <td class="sig-cell jour"></td>
      <td class="nom-cell jour">${u2j ? u2j.nom : ''}</td>
      <td class="matr-cell jour">${u2j ? (u2j.matricule || '') : ''}</td>
    </tr>
    <tr>
      <td class="time-cell nuit">18h00</td>
      <td class="time-cell nuit">06h00</td>
      <td class="nb-cell nuit">12</td>
      <td class="sig-cell nuit"></td>
      <td class="nom-cell nuit">${u1n ? u1n.nom : ''}</td>
      <td class="matr-cell nuit">${u1n ? (u1n.matricule || '') : ''}</td>
      <td class="sig-cell nuit"></td>
      <td class="nom-cell nuit">${u2n ? u2n.nom : ''}</td>
      <td class="matr-cell nuit">${u2n ? (u2n.matricule || '') : ''}</td>
    </tr>`;
        }

        html += `
  </tbody>
</table>
<div class="footer">
  <div>Officier&nbsp;:<span class="sig-line">&nbsp;</span></div>
  <div style="display:flex;gap:20mm;align-items:center">
    <span>Date&nbsp;:&nbsp;___ / ___ / ______</span>
    <strong>Semaine ${wi + 1}</strong>
  </div>
</div>
</div>`;
      }

      html += `</body></html>`;

      const win = window.open("", "_blank");
      if (win) {
        win.document.write(html);
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 600);
      }
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setPrintingSignatures(s => ({ ...s, [p.id]: false }));
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Gestion des périodes</h1>
          <p className="text-muted-foreground text-sm mt-1">Créez et gérez les périodes de disponibilité</p>
        </div>
        <Button onClick={openAdd} className="bg-primary hover:bg-primary/90 gap-2" data-testid="button-add-periode">
          <Plus className="w-4 h-4" /> Nouvelle période
        </Button>
      </div>

      {isLoading && <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>}

      {!isLoading && sorted.length === 0 && (
        <div className="bg-card border border-border rounded-xl p-12 text-center">
          <Calendar className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">Aucune période créée. Commencez par en créer une.</p>
        </div>
      )}

      <div className="space-y-3">
        {sorted.map(p => (
          <div key={p.id} className="bg-card border border-border rounded-xl p-4 flex items-center gap-4 flex-wrap" data-testid={`card-periode-${p.id}`}>
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-primary/15 flex items-center justify-center flex-shrink-0">
                <Calendar className="w-5 h-5 text-primary" />
              </div>
              <div>
                <div className="font-semibold text-white">{formatDate(p.dateDebut)} — {formatDate(p.dateFin)}</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {(() => {
                    const s = new Date(p.dateDebut), e = new Date(p.dateFin);
                    const days = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
                    return `${days} jour${days > 1 ? "s" : ""} — ${days * 2} plages`;
                  })()}
                </div>
              </div>
            </div>

            <Badge variant="outline" className={p.statut === "publié" ? "border-green-700 text-green-400" : "border-amber-700 text-amber-400"}>
              {p.statut === "publié" ? "Publié" : "Brouillon"}
            </Badge>

            <div className="flex items-center gap-2 flex-wrap">
              {p.statut === "publié" && (
                <>
                  <Button
                    variant="outline" size="sm"
                    className="border-orange-700/50 text-orange-400 hover:bg-orange-900/20 gap-1.5 text-xs"
                    onClick={() => openReeenvoi(p)}
                    data-testid={`button-reenvoyer-${p.id}`}
                  >
                    <RefreshCw className="w-3 h-3" /> Ré-envoi horaire
                  </Button>
                  <Button
                    variant="outline" size="sm"
                    className="border-purple-700/50 text-purple-400 hover:bg-purple-900/20 gap-1.5 text-xs"
                    onClick={() => handlePrintSignatures(p)}
                    disabled={printingSignatures[p.id]}
                    data-testid={`button-signatures-${p.id}`}
                  >
                    {printingSignatures[p.id] ? <Loader2 className="w-3 h-3 animate-spin" /> : <Printer className="w-3 h-3" />}
                    Feuillet signatures
                  </Button>
                </>
              )}
              {p.statut !== "publié" && (
                <>
                  <Button
                    variant="outline" size="sm"
                    className="border-blue-700/50 text-blue-400 hover:bg-blue-900/20 gap-1.5 text-xs"
                    onClick={() => handleSendEmail(p.id)}
                    data-testid={`button-send-email-${p.id}`}
                  >
                    <Mail className="w-3 h-3" />
                    Envoyer invitation
                  </Button>
                  <Button
                    size="sm"
                    className="bg-green-700 hover:bg-green-600 text-white gap-1.5 text-xs"
                    onClick={() => setPublishConfirmId(p.id)}
                    data-testid={`button-publish-${p.id}`}
                  >
                    <Send className="w-3 h-3" />
                    Publier & Envoyer
                  </Button>
                </>
              )}
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-white"
                onClick={() => openEdit(p)} disabled={p.statut === "publié"} data-testid={`button-edit-periode-${p.id}`}>
                <Edit2 className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive"
                onClick={() => setDeleteConfirm(p.id)} data-testid={`button-delete-periode-${p.id}`}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-card border-border max-w-md">
          <DialogHeader><DialogTitle>{editPeriode ? "Modifier la période" : "Nouvelle période"}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-2">
            <div className="space-y-1.5">
              <Label>Date de début *</Label>
              <Input type="date" value={form.dateDebut} onChange={e => setForm(f => ({ ...f, dateDebut: e.target.value }))}
                className="bg-secondary border-border" data-testid="input-date-debut" />
            </div>
            <div className="space-y-1.5">
              <Label>Date de fin *</Label>
              <Input type="date" value={form.dateFin} onChange={e => setForm(f => ({ ...f, dateFin: e.target.value }))}
                className="bg-secondary border-border" data-testid="input-date-fin" />
            </div>
          </div>
          <div className="py-1">
            <div className="space-y-1.5">
              <Label className="text-muted-foreground text-xs">Date limite pour saisie des disponibilités <span className="italic">(optionnel)</span></Label>
              <Input type="date" value={form.dateLimiteDispo} onChange={e => setForm(f => ({ ...f, dateLimiteDispo: e.target.value }))}
                className="bg-secondary border-border" data-testid="input-date-limite-dispo" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} className="border-border"><X className="w-4 h-4 mr-1" /> Annuler</Button>
            <Button onClick={handleSave} disabled={saving} className="bg-primary hover:bg-primary/90" data-testid="button-save-periode">
              {saving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />} Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ré-envoi horaire Dialog */}
      <Dialog open={!!reenvoyerPeriode} onOpenChange={() => setReenvoyerPeriode(null)}>
        <DialogContent className="bg-card border-border max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="w-4 h-4 text-orange-400" /> Ré-envoi de l'horaire
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 space-y-3">
            <p className="text-sm text-muted-foreground">
              Sélectionnez les PR à qui ré-envoyer l'horaire publié.
            </p>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {activePRs.length === 0 && (
                <p className="text-xs text-muted-foreground italic">Aucun PR actif trouvé.</p>
              )}
              {activePRs.map((u: any) => (
                <label key={u.id} className="flex items-center gap-3 py-1.5 px-2 rounded-lg hover:bg-secondary cursor-pointer">
                  <Checkbox
                    checked={reenvoyerUsers.includes(u.id)}
                    onCheckedChange={() => toggleUser(u.id)}
                    data-testid={`checkbox-pr-${u.id}`}
                  />
                  <div>
                    <div className="text-sm font-medium text-white">{u.nom}</div>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                  </div>
                </label>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <button className="text-xs text-primary hover:underline" onClick={() => setReenvoyerUsers(activePRs.map((u: any) => u.id))}>
                Tout sélectionner
              </button>
              <span className="text-xs text-muted-foreground">·</span>
              <button className="text-xs text-muted-foreground hover:underline" onClick={() => setReenvoyerUsers([])}>
                Tout désélectionner
              </button>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setReenvoyerPeriode(null)} className="border-border">
              <X className="w-4 h-4 mr-1" /> Annuler
            </Button>
            <Button
              onClick={handleConfirmReeenvoi}
              disabled={reenvoyerUsers.length === 0}
              className="bg-orange-700 hover:bg-orange-600 text-white gap-2"
              data-testid="button-confirm-reenvoyer"
            >
              <Send className="w-4 h-4" />
              Envoyer à {reenvoyerUsers.length} PR
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <Dialog open={deleteConfirm !== null} onOpenChange={() => setDeleteConfirm(null)}>
        <DialogContent className="bg-card border-border max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertCircle className="w-5 h-5" /> Confirmer la suppression
            </DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm">Supprimer cette période supprimera aussi toutes les disponibilités et assignations associées.</p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteConfirm(null)} className="border-border">Annuler</Button>
            <Button variant="destructive" onClick={() => deleteConfirm && handleDelete(deleteConfirm)} data-testid="button-confirm-delete-periode">Supprimer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Publish confirm */}
      <Dialog open={publishConfirmId !== null} onOpenChange={() => setPublishConfirmId(null)}>
        <DialogContent className="bg-card border-border max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="w-5 h-5 text-green-400" /> Publier & Envoyer
            </DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm">
            Cette action est irréversible. L'horaire sera envoyé par courriel à tous les PR actifs
            et la période passera en statut "Publié".
            Toutes les plages doivent avoir 2 PR assignés.
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPublishConfirmId(null)} className="border-border">Annuler</Button>
            <Button
              className="bg-green-700 hover:bg-green-600 text-white gap-2"
              onClick={() => publishConfirmId && handlePublish(publishConfirmId)}
              data-testid="button-confirm-publish"
            >
              <Send className="w-4 h-4" /> Publier & Envoyer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal d'envoi courriel universel */}
      {emailModal && (
        <EmailSendModal
          open={!!emailModal}
          onClose={() => setEmailModal(null)}
          periodeId={emailModal.periodeId}
          type={emailModal.type}
          title={emailModal.title}
          targetUserIds={emailModal.targetUserIds}
          onDone={(sent, errors) => {
            if (errors === 0) toast({ title: "Envoi terminé", description: `${sent} courriel(s) envoyé(s) avec succès` });
            else toast({ title: "Envoi terminé avec erreurs", description: `${sent} envoyé(s), ${errors} erreur(s)`, variant: "destructive" });
          }}
        />
      )}
    </div>
  );
}
