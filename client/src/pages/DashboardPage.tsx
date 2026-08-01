import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle, XCircle, Users, Calendar, TrendingUp, Send, Loader2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import EmailSendModal, { EmailType } from "@/components/EmailSendModal";

export default function DashboardPage() {
  const { isAdmin } = useAuth();
  const { toast } = useToast();
  const [emailModal, setEmailModal] = useState<{ periodeId: number; type: EmailType; title: string; targetUserIds?: number[] } | null>(null);

  const { data: periodes = [] } = useQuery<any[]>({ queryKey: ["/api/periodes"] });
  const [selectedPeriodeId, setSelectedPeriodeId] = useState<string>("");

  // Auto-select latest
  const sortedPeriodes = [...periodes].sort((a, b) => b.dateDebut.localeCompare(a.dateDebut));
  const activePeriodeId = selectedPeriodeId || (sortedPeriodes[0]?.id?.toString() ?? "");

  const { data: stats, isLoading } = useQuery<any>({
    queryKey: [`/api/periodes/${activePeriodeId}/stats`],
    enabled: !!activePeriodeId,
  });

  const activePeriode = periodes.find(p => p.id.toString() === activePeriodeId);

  const handleRappel = () => {
    if (!activePeriodeId) return;
    // Envoyer seulement aux PR sans disponibilités
    const targetIds = stats?.usersSans?.map((u: any) => Number(u.id)) ?? [];
    setEmailModal({
      periodeId: Number(activePeriodeId),
      type: "rappel",
      title: "Envoi des rappels de disponibilité",
      targetUserIds: targetIds.length > 0 ? targetIds : undefined,
    });
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Tableau de bord</h1>
          <p className="text-muted-foreground text-sm mt-1">Suivi des disponibilités par période</p>
        </div>
        <div className="flex items-center gap-3">
          {periodes.length > 0 && (
            <Select value={activePeriodeId} onValueChange={setSelectedPeriodeId}>
              <SelectTrigger className="w-56 bg-secondary border-border" data-testid="select-periode">
                <SelectValue placeholder="Choisir une période" />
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
        </div>
      </div>

      {!activePeriodeId && (
        <div className="bg-card border border-border rounded-xl p-12 text-center">
          <Calendar className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">Aucune période disponible. Créez une période d'abord.</p>
        </div>
      )}

      {activePeriode && (
        <div className="bg-card border border-border rounded-xl px-5 py-4 flex items-center gap-4 flex-wrap">
          <div>
            <div className="text-xs text-muted-foreground uppercase tracking-wide">Période active</div>
            <div className="font-semibold text-white">
              {formatDate(activePeriode.dateDebut)} — {formatDate(activePeriode.dateFin)}
            </div>
          </div>
          <Badge
            variant="outline"
            className={activePeriode.statut === "publié"
              ? "border-green-600 text-green-400"
              : "border-amber-600 text-amber-400"}
          >
            {activePeriode.statut === "publié" ? "Publié" : "Brouillon"}
          </Badge>
        </div>
      )}

      {isLoading && activePeriodeId && (
        <div className="flex justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      )}

      {stats && (
        <>
          {/* KPI cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-9 h-9 rounded-lg bg-primary/15 flex items-center justify-center">
                  <Users className="w-5 h-5 text-primary" />
                </div>
                <span className="text-sm text-muted-foreground">PR actifs</span>
              </div>
              <div className="text-3xl font-black text-white">{stats.total}</div>
            </div>

            <div className="bg-card border border-green-900/40 rounded-xl p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-9 h-9 rounded-lg bg-green-900/30 flex items-center justify-center">
                  <CheckCircle className="w-5 h-5 text-green-400" />
                </div>
                <span className="text-sm text-muted-foreground">Ont saisi</span>
              </div>
              <div className="text-3xl font-black text-green-400">{stats.avecDisponibilites}</div>
            </div>

            <div className="bg-card border border-amber-900/40 rounded-xl p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-9 h-9 rounded-lg bg-amber-900/30 flex items-center justify-center">
                  <XCircle className="w-5 h-5 text-amber-400" />
                </div>
                <span className="text-sm text-muted-foreground">N'ont pas saisi</span>
              </div>
              <div className="text-3xl font-black text-amber-400">{stats.sansDisponibilites}</div>
            </div>
          </div>

          {/* Progress */}
          <div className="bg-card border border-border rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" />
                <span className="font-semibold text-sm">Taux de saisie</span>
              </div>
              <span className="text-2xl font-black text-primary">{stats.pourcentage}%</span>
            </div>
            <div className="h-3 bg-secondary rounded-full overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-700"
                style={{ width: `${stats.pourcentage}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              {stats.avecDisponibilites} sur {stats.total} PR ont saisi leurs disponibilités
            </p>
          </div>

          {/* User lists */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-card border border-border rounded-xl p-5">
              <h3 className="font-semibold text-sm text-green-400 mb-3 flex items-center gap-2">
                <CheckCircle className="w-4 h-4" />
                Ont saisi leurs disponibilités
              </h3>
              {stats.usersAvec.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">Aucun pour l'instant</p>
              ) : (
                <div className="space-y-2">
                  {stats.usersAvec.map((u: any) => (
                    <div key={u.id} className="flex items-center gap-2 text-sm" data-testid={`user-avec-${u.id}`}>
                      <div className="w-6 h-6 rounded-full bg-green-900/30 flex items-center justify-center text-green-400 text-xs font-bold flex-shrink-0">
                        {u.nom.charAt(0)}
                      </div>
                      <span>{u.nom}</span>
                      <span className="text-muted-foreground text-xs ml-auto">{u.matricule}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-sm text-amber-400 flex items-center gap-2">
                  <XCircle className="w-4 h-4" />
                  N'ont pas encore saisi
                </h3>
                {isAdmin && stats.sansDisponibilites > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-amber-700 text-amber-400 hover:bg-amber-900/20 text-xs h-7"
                    onClick={handleRappel}
                    data-testid="button-rappel"
                  >
                    <Send className="w-3 h-3 mr-1" />
                    Envoyer rappel
                  </Button>
                )}
              </div>
              {stats.usersSans.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">Tous les PR ont saisi ✓</p>
              ) : (
                <div className="space-y-2">
                  {stats.usersSans.map((u: any) => (
                    <div key={u.id} className="flex items-center gap-2 text-sm" data-testid={`user-sans-${u.id}`}>
                      <div className="w-6 h-6 rounded-full bg-amber-900/30 flex items-center justify-center text-amber-400 text-xs font-bold flex-shrink-0">
                        {u.nom.charAt(0)}
                      </div>
                      <span>{u.nom}</span>
                      <span className="text-muted-foreground text-xs ml-auto">{u.matricule}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
      {emailModal && (
        <EmailSendModal
          open={!!emailModal}
          onClose={() => setEmailModal(null)}
          periodeId={emailModal.periodeId}
          type={emailModal.type}
          title={emailModal.title}
          targetUserIds={emailModal.targetUserIds}
          onDone={(sent, errors) => {
            if (errors === 0) toast({ title: "Rappels envoyés", description: `${sent} courriel(s) envoyé(s) avec succès` });
            else toast({ title: "Envoi terminé avec erreurs", description: `${sent} envoyé(s), ${errors} erreur(s)`, variant: "destructive" });
          }}
        />
      )}
    </div>
  );
}
