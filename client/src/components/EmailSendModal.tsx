import { useState, useRef, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, XCircle, Loader2, SkipForward, StopCircle, Send, AlertTriangle } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

export type EmailType = "disponibilite" | "rappel" | "horaire";

type Recipient = {
  userId: number;
  nom: string;
  email: string;
  isFake: boolean;
};

type RecipientStatus = "pending" | "sending" | "sent" | "error" | "skipped";

type RecipientRow = Recipient & {
  status: RecipientStatus;
  detail?: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  periodeId: number;
  type: EmailType;
  targetUserIds?: number[]; // si undefined, tous les PR actifs
  title?: string;
  onDone?: (sent: number, errors: number) => void;
};

export default function EmailSendModal({ open, onClose, periodeId, type, targetUserIds, title, onDone }: Props) {
  const [rows, setRows] = useState<RecipientRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(false);
  const [stopped, setStopped] = useState(false);
  const stopRef = useRef(false);

  // Charger les destinataires à l'ouverture
  useEffect(() => {
    if (!open) return;
    setRows([]);
    setStarted(false);
    setDone(false);
    setStopped(false);
    stopRef.current = false;
    setLoading(true);

    const qs = targetUserIds && targetUserIds.length > 0
      ? `?type=${type}&userIds=${targetUserIds.join(",")}`
      : `?type=${type}`;

    apiRequest("GET", `/api/periodes/${periodeId}/email-recipients${qs}`)
      .then(r => r.json())
      .then((recipients: Recipient[]) => {
        setRows(recipients.map(r => ({
          ...r,
          status: r.isFake ? "skipped" : "pending",
          detail: r.isFake ? "Adresse courriel fictive (@fake.com) — ignoré" : undefined,
        })));
      })
      .catch(e => {
        setRows([{ userId: 0, nom: "Erreur", email: "", isFake: false, status: "error", detail: e.message }]);
      })
      .finally(() => setLoading(false));
  }, [open, periodeId, type]);

  const handleStart = async () => {
    setStarted(true);
    stopRef.current = false;
    setStopped(false);

    let sentCount = 0;
    let errorCount = 0;

    for (let i = 0; i < rows.length; i++) {
      if (stopRef.current) { setStopped(true); break; }
      const row = rows[i];
      if (row.status === "skipped") continue; // fake emails déjà marqués
      if (row.status !== "pending") continue;

      // Marquer comme "en cours"
      setRows(prev => prev.map((r, idx) => idx === i ? { ...r, status: "sending" } : r));

      try {
        const res = await apiRequest("POST", `/api/periodes/${periodeId}/email-send-one`, {
          userId: row.userId,
          type,
        });
        const result = await res.json();

        if (result.status === "sent") {
          sentCount++;
          setRows(prev => prev.map((r, idx) => idx === i ? { ...r, status: "sent", detail: result.detail } : r));
        } else if (result.status === "skipped") {
          setRows(prev => prev.map((r, idx) => idx === i ? { ...r, status: "skipped", detail: result.detail } : r));
        } else {
          errorCount++;
          setRows(prev => prev.map((r, idx) => idx === i ? { ...r, status: "error", detail: result.detail || "Erreur inconnue" } : r));
        }
      } catch (err: any) {
        errorCount++;
        setRows(prev => prev.map((r, idx) => idx === i ? { ...r, status: "error", detail: err.message } : r));
      }
    }

    setDone(true);
    onDone?.(sentCount, errorCount);
  };

  const handleStop = () => {
    stopRef.current = true;
  };

  const handleClose = () => {
    if (started && !done && !stopped) return; // empêche fermeture pendant envoi
    onClose();
  };

  const sentCount = rows.filter(r => r.status === "sent").length;
  const errorCount = rows.filter(r => r.status === "error").length;
  const skippedCount = rows.filter(r => r.status === "skipped").length;
  const pendingCount = rows.filter(r => r.status === "pending" || r.status === "sending").length;
  const isRunning = started && !done && !stopped;

  const statusIcon = (status: RecipientStatus) => {
    switch (status) {
      case "sending": return <Loader2 className="w-4 h-4 animate-spin text-blue-400" />;
      case "sent": return <CheckCircle className="w-4 h-4 text-green-500" />;
      case "error": return <XCircle className="w-4 h-4 text-red-500" />;
      case "skipped": return <SkipForward className="w-4 h-4 text-muted-foreground" />;
      default: return <div className="w-4 h-4 rounded-full border border-border" />;
    }
  };

  const statusBadge = (status: RecipientStatus) => {
    switch (status) {
      case "sending": return <Badge className="bg-blue-900 text-blue-200 text-xs">Envoi...</Badge>;
      case "sent": return <Badge className="bg-green-900 text-green-200 text-xs">Envoyé</Badge>;
      case "error": return <Badge className="bg-red-900 text-red-200 text-xs">Erreur</Badge>;
      case "skipped": return <Badge className="bg-secondary text-muted-foreground text-xs">Ignoré</Badge>;
      default: return <Badge className="bg-secondary text-muted-foreground text-xs">En attente</Badge>;
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        className="bg-card border-border max-w-2xl"
        onInteractOutside={e => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{title || "Envoi des courriels"}</DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
            Chargement des destinataires...
          </div>
        ) : (
          <>
            {/* Tableau des destinataires */}
            <div className="max-h-80 overflow-y-auto rounded border border-border">
              <table className="w-full text-sm">
                <thead className="bg-secondary sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2 text-muted-foreground font-medium w-6"></th>
                    <th className="text-left px-3 py-2 text-muted-foreground font-medium">Nom</th>
                    <th className="text-left px-3 py-2 text-muted-foreground font-medium">Courriel</th>
                    <th className="text-left px-3 py-2 text-muted-foreground font-medium w-24">Statut</th>
                    <th className="text-left px-3 py-2 text-muted-foreground font-medium">Détails</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={row.userId || i} className="border-t border-border">
                      <td className="px-3 py-2">{statusIcon(row.status)}</td>
                      <td className="px-3 py-2 font-medium text-white">{row.nom}</td>
                      <td className="px-3 py-2 text-muted-foreground">{row.email}</td>
                      <td className="px-3 py-2">{statusBadge(row.status)}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground max-w-xs">
                        {row.detail && (
                          <span className={row.status === "error" ? "text-red-400" : ""}>
                            {row.detail}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Résumé */}
            {started && (
              <div className="flex items-center gap-4 text-sm pt-1">
                {sentCount > 0 && <span className="text-green-400 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" />{sentCount} envoyé{sentCount > 1 ? "s" : ""}</span>}
                {errorCount > 0 && <span className="text-red-400 flex items-center gap-1"><XCircle className="w-3.5 h-3.5" />{errorCount} erreur{errorCount > 1 ? "s" : ""}</span>}
                {skippedCount > 0 && <span className="text-muted-foreground flex items-center gap-1"><SkipForward className="w-3.5 h-3.5" />{skippedCount} ignoré{skippedCount > 1 ? "s" : ""}</span>}
                {isRunning && pendingCount > 0 && <span className="text-muted-foreground">{pendingCount} restant{pendingCount > 1 ? "s" : ""}...</span>}
                {stopped && <span className="text-amber-400 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" />Envoi arrêté</span>}
                {done && !stopped && <span className="text-green-400 font-medium">Terminé</span>}
              </div>
            )}

            {/* Boutons */}
            <div className="flex justify-end gap-2 pt-2">
              {!started && (
                <>
                  <Button variant="outline" onClick={handleClose} className="border-border">
                    Annuler
                  </Button>
                  <Button
                    onClick={handleStart}
                    disabled={rows.length === 0 || rows.every(r => r.status === "skipped")}
                    className="bg-primary hover:bg-primary/90 gap-2"
                  >
                    <Send className="w-4 h-4" />
                    Envoyer à {rows.filter(r => r.status === "pending").length} PR
                  </Button>
                </>
              )}
              {isRunning && (
                <Button variant="outline" onClick={handleStop} className="border-red-800 text-red-400 hover:bg-red-900/20 gap-2">
                  <StopCircle className="w-4 h-4" />
                  Arrêter l'envoi
                </Button>
              )}
              {(done || stopped) && (
                <Button onClick={handleClose} className="bg-primary hover:bg-primary/90">
                  Fermer
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
