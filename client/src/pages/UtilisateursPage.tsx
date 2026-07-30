import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Plus, Edit2, Trash2, Search, Loader2, UserPlus, X, Save, AlertCircle
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { formatPhone, cn } from "@/lib/utils";
import type { User } from "@shared/schema";

type SafeUser = Omit<User, "motDePasse">;

const EMPTY_FORM = {
  email: "", nom: "", matricule: "", telephone: "", motDePasse: "",
  niveauConfiance: "moyen", plagesMinimum: 0, statut: "actif", role: "pr", direction: false,
};

export default function UtilisateursPage() {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editUser, setEditUser] = useState<SafeUser | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);

  const { data: users = [], isLoading } = useQuery<SafeUser[]>({ queryKey: ["/api/users"] });

  const prUsers = users.filter(u => u.role === "pr");
  const filtered = prUsers.filter(u =>
    u.nom.toLowerCase().includes(search.toLowerCase()) ||
    u.matricule.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase())
  );

  const openAdd = () => {
    setEditUser(null);
    setForm({ ...EMPTY_FORM });
    setDialogOpen(true);
  };

  const openEdit = (u: SafeUser) => {
    setEditUser(u);
    setForm({
      email: u.email,
      nom: u.nom,
      matricule: u.matricule,
      telephone: u.telephone,
      motDePasse: "",
      niveauConfiance: u.niveauConfiance,
      plagesMinimum: u.plagesMinimum,
      statut: u.statut,
      role: u.role,
      direction: (u as any).direction ?? false,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.email || !form.nom || !form.matricule) {
      toast({ title: "Erreur", description: "Courriel, nom et matricule sont requis", variant: "destructive" });
      return;
    }
    if (!editUser && !form.motDePasse) {
      toast({ title: "Erreur", description: "Le mot de passe est requis pour un nouveau PR", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const payload: any = { ...form };
      if (editUser && !form.motDePasse) delete payload.motDePasse;

      let res;
      if (editUser) {
        res = await apiRequest("PUT", `/api/users/${editUser.id}`, payload);
      } else {
        res = await apiRequest("POST", "/api/users", payload);
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: editUser ? "PR modifié" : "PR ajouté", description: `${form.nom} enregistré avec succès` });
      setDialogOpen(false);
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest("DELETE", `/api/users/${id}`);
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: "PR supprimé" });
      setDeleteConfirm(null);
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    }
  };

  const niveauBadge = (n: string) => {
    if (n === "élevé") return <Badge className="badge-eleve text-xs">Élevé</Badge>;
    if (n === "moyen") return <Badge className="badge-moyen text-xs">Moyen</Badge>;
    return <Badge className="badge-bas text-xs">Bas</Badge>;
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Premiers Répondants</h1>
          <p className="text-muted-foreground text-sm mt-1">{prUsers.length} PR enregistrés</p>
        </div>
        <Button onClick={openAdd} className="bg-primary hover:bg-primary/90 gap-2" data-testid="button-add-user">
          <UserPlus className="w-4 h-4" /> Nouveau PR
        </Button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Rechercher par nom, matricule ou courriel..."
          className="pl-9 bg-secondary border-border"
          data-testid="input-search"
        />
      </div>

      {isLoading && <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>}

      {/* Table */}
      {!isLoading && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/50">
                <th className="text-left px-4 py-3 font-semibold text-muted-foreground">Nom</th>
                <th className="text-left px-4 py-3 font-semibold text-muted-foreground hidden sm:table-cell">Matricule</th>
                <th className="text-left px-4 py-3 font-semibold text-muted-foreground hidden md:table-cell">Téléphone</th>
                <th className="text-left px-4 py-3 font-semibold text-muted-foreground hidden sm:table-cell">Confiance</th>
                <th className="text-left px-4 py-3 font-semibold text-muted-foreground hidden md:table-cell">Min plages</th>
                <th className="text-left px-4 py-3 font-semibold text-muted-foreground hidden md:table-cell">Direction</th>
                <th className="text-left px-4 py-3 font-semibold text-muted-foreground">Statut</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    Aucun PR trouvé
                  </td>
                </tr>
              )}
              {filtered.map(u => (
                <tr key={u.id} className="border-b border-border/50 hover:bg-secondary/30 transition-colors" data-testid={`row-user-${u.id}`}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-white">{u.nom}</div>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell font-mono text-muted-foreground">{u.matricule}</td>
                  <td className="px-4 py-3 hidden md:table-cell text-muted-foreground">{u.telephone}</td>
                  <td className="px-4 py-3 hidden sm:table-cell">{niveauBadge(u.niveauConfiance)}</td>
                  <td className="px-4 py-3 hidden md:table-cell text-center text-muted-foreground">{u.plagesMinimum}</td>
                  <td className="px-4 py-3 hidden md:table-cell text-center">
                    {(u as any).direction ? (
                      <Badge className="bg-indigo-900/40 border-indigo-600/50 text-indigo-300 text-xs border">Direction</Badge>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant="outline"
                      className={u.statut === "actif"
                        ? "border-green-700 text-green-400 text-xs"
                        : "border-red-900 text-red-400 text-xs"}
                    >
                      {u.statut === "actif" ? "Actif" : "Inactif"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 justify-end">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-white"
                        onClick={() => openEdit(u)}
                        data-testid={`button-edit-${u.id}`}
                      >
                        <Edit2 className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleteConfirm(u.id)}
                        data-testid={`button-delete-${u.id}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-card border-border max-w-lg max-h-screen overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editUser ? "Modifier le PR" : "Nouveau Premier Répondant"}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-2">
            <div className="col-span-2 space-y-1.5">
              <Label>Nom complet *</Label>
              <Input value={form.nom} onChange={e => setForm(f => ({ ...f, nom: e.target.value }))} className="bg-secondary border-border" placeholder="Jean Tremblay" data-testid="input-nom" />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>Adresse courriel *</Label>
              <Input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} className="bg-secondary border-border" placeholder="jean@caserne.ca" data-testid="input-email" />
            </div>
            <div className="space-y-1.5">
              <Label>Matricule * (max 8 car.)</Label>
              <Input
                value={form.matricule}
                onChange={e => setForm(f => ({ ...f, matricule: e.target.value.slice(0, 8).toUpperCase() }))}
                className="bg-secondary border-border font-mono"
                placeholder="PR001"
                data-testid="input-matricule"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Téléphone</Label>
              <Input
                value={form.telephone}
                onChange={e => setForm(f => ({ ...f, telephone: formatPhone(e.target.value) }))}
                className="bg-secondary border-border"
                placeholder="514 555-1234"
                data-testid="input-telephone"
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>Mot de passe {editUser ? "(laisser vide pour ne pas modifier)" : "*"} (max 20 car.)</Label>
              <Input
                type="password"
                value={form.motDePasse}
                onChange={e => setForm(f => ({ ...f, motDePasse: e.target.value.slice(0, 20) }))}
                className="bg-secondary border-border"
                placeholder={editUser ? "••••••••" : "Mot de passe"}
                data-testid="input-password"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Niveau de confiance</Label>
              <Select value={form.niveauConfiance} onValueChange={v => setForm(f => ({ ...f, niveauConfiance: v }))}>
                <SelectTrigger className="bg-secondary border-border" data-testid="select-confiance">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bas">Bas</SelectItem>
                  <SelectItem value="moyen">Moyen</SelectItem>
                  <SelectItem value="élevé">Élevé</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Plages minimum</Label>
              <Input
                type="number"
                min={0}
                value={form.plagesMinimum}
                onChange={e => setForm(f => ({ ...f, plagesMinimum: parseInt(e.target.value) || 0 }))}
                className="bg-secondary border-border"
                data-testid="input-plages-min"
              />
            </div>
            <div className="col-span-2 flex items-center gap-3">
              <Switch
                checked={form.statut === "actif"}
                onCheckedChange={v => setForm(f => ({ ...f, statut: v ? "actif" : "inactif" }))}
                data-testid="switch-statut"
              />
              <Label>Statut: {form.statut === "actif" ? "Actif" : "Inactif"}</Label>
            </div>
            <div className="col-span-2 flex items-center gap-3">
              <Switch
                checked={(form as any).direction ?? false}
                onCheckedChange={v => setForm(f => ({ ...f, direction: v }))}
                data-testid="switch-direction"
              />
              <Label>Direction (membre de la direction)</Label>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} className="border-border">
              <X className="w-4 h-4 mr-1" />Annuler
            </Button>
            <Button onClick={handleSave} disabled={saving} className="bg-primary hover:bg-primary/90" data-testid="button-save-user">
              {saving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />}
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm dialog */}
      <Dialog open={deleteConfirm !== null} onOpenChange={() => setDeleteConfirm(null)}>
        <DialogContent className="bg-card border-border max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertCircle className="w-5 h-5" />
              Confirmer la suppression
            </DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm">Cette action est irréversible. Le PR sera définitivement supprimé.</p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteConfirm(null)} className="border-border">Annuler</Button>
            <Button variant="destructive" onClick={() => deleteConfirm && handleDelete(deleteConfirm)} data-testid="button-confirm-delete">
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
