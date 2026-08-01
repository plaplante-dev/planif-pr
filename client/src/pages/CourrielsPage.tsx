import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Save, Loader2, Mail, Server, TestTube, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

export default function CourrielsPage() {
  const { toast } = useToast();

  // Email templates
  const { data: templateSaisie } = useQuery<any>({ queryKey: ["/api/email-templates/saisie"] });
  const { data: templateRappel } = useQuery<any>({ queryKey: ["/api/email-templates/rappel"] });

  const [saisieContent, setSaisieContent] = useState("");
  const [rappelContent, setRappelContent] = useState("");
  const [savingTemplate, setSavingTemplate] = useState<string | null>(null);

  useEffect(() => { if (templateSaisie) setSaisieContent(templateSaisie.contenu); }, [templateSaisie]);
  useEffect(() => { if (templateRappel) setRappelContent(templateRappel.contenu); }, [templateRappel]);

  const saveTemplate = async (type: string, contenu: string) => {
    setSavingTemplate(type);
    try {
      const res = await apiRequest("PUT", `/api/email-templates/${type}`, { contenu });
      if (!res.ok) throw new Error("Erreur de sauvegarde");
      queryClient.invalidateQueries({ queryKey: [`/api/email-templates/${type}`] });
      toast({ title: "Template sauvegardé" });
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setSavingTemplate(null);
    }
  };

  // SMTP Config
  const { data: smtpData } = useQuery<any>({ queryKey: ["/api/smtp-config"] });
  const [smtp, setSmtp] = useState({
    host: "", port: 587, secure: false, user: "", password: "", fromName: "Caserne 300", fromEmail: "",
  });
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (smtpData) {
      setSmtp({
        host: smtpData.host || "",
        port: smtpData.port || 587,
        secure: smtpData.secure === 1 || smtpData.secure === true,
        user: smtpData.user || "",
        password: smtpData.password || "",
        fromName: smtpData.fromName || "Caserne 300",
        fromEmail: smtpData.fromEmail || "",
      });
    }
  }, [smtpData]);

  const saveSmtp = async () => {
    setSavingSmtp(true);
    try {
      const res = await apiRequest("PUT", "/api/smtp-config", {
        ...smtp,
        secure: smtp.secure ? 1 : 0,
      });
      if (!res.ok) throw new Error("Erreur de sauvegarde");
      queryClient.invalidateQueries({ queryKey: ["/api/smtp-config"] });
      toast({ title: "Configuration SMTP sauvegardée" });
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setSavingSmtp(false);
    }
  };

  const testSmtp = async () => {
    setTestingSmtp(true);
    try {
      const res = await apiRequest("POST", "/api/smtp-config/test");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast({ title: "Connexion réussie", description: data.message });
    } catch (e: any) {
      toast({ title: "Échec de connexion SMTP", description: e.message, variant: "destructive" });
    } finally {
      setTestingSmtp(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div>
        <h1 className="text-2xl font-black text-white">Courriels & SMTP</h1>
        <p className="text-muted-foreground text-sm mt-1">Configurez les modèles de courriels et le serveur d'envoi</p>
      </div>

      <Tabs defaultValue="templates">
        <TabsList className="bg-secondary border border-border">
          <TabsTrigger value="templates" className="data-[state=active]:bg-primary data-[state=active]:text-white">
            <Mail className="w-4 h-4 mr-2" />
            Modèles de courriels
          </TabsTrigger>
          <TabsTrigger value="smtp" className="data-[state=active]:bg-primary data-[state=active]:text-white">
            <Server className="w-4 h-4 mr-2" />
            Configuration SMTP
          </TabsTrigger>
        </TabsList>

        <TabsContent value="templates" className="space-y-6 mt-4">
          {/* Saisie template */}
          <div className="bg-card border border-border rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-semibold text-white flex items-center gap-2">
                <Mail className="w-4 h-4 text-primary" />
                Courriel de saisie des disponibilités
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Envoyé lors de la création d'une période. Sujet automatique: <code className="bg-secondary px-1 rounded text-xs">Disponibilités PR période &lt;dateDebut&gt; - &lt;dateFin&gt;</code>
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>Contenu du courriel</Label>
              <p className="text-xs text-muted-foreground">Variables disponibles: <code className="bg-secondary px-1 rounded">{"{dateDebut}"}</code>, <code className="bg-secondary px-1 rounded">{"{dateFin}"}</code> et <code className="bg-secondary px-1 rounded">{"{DateLimiteDispo}"}</code> <span className="italic">(ex: Vendredi 3 juillet)</span></p>
              <Textarea
                value={saisieContent}
                onChange={e => setSaisieContent(e.target.value)}
                rows={8}
                className="bg-secondary border-border font-mono text-sm resize-y"
                placeholder="Contenu du courriel de saisie..."
                data-testid="textarea-saisie"
              />
            </div>
            <Button
              onClick={() => saveTemplate("saisie", saisieContent)}
              disabled={savingTemplate === "saisie"}
              className="bg-primary hover:bg-primary/90 gap-2"
              data-testid="button-save-saisie"
            >
              {savingTemplate === "saisie" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Sauvegarder
            </Button>
          </div>

          {/* Rappel template */}
          <div className="bg-card border border-border rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-semibold text-white flex items-center gap-2">
                <Mail className="w-4 h-4 text-amber-400" />
                Courriel de rappel
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Envoyé uniquement aux PR qui n'ont pas encore saisi leurs disponibilités. Sujet automatique: <code className="bg-secondary px-1 rounded text-xs">Rappel: Disponibilités PR période &lt;dateDebut&gt; - &lt;dateFin&gt;</code>
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>Contenu du courriel</Label>
              <p className="text-xs text-muted-foreground">Variables disponibles: <code className="bg-secondary px-1 rounded">{"{dateDebut}"}</code>, <code className="bg-secondary px-1 rounded">{"{dateFin}"}</code> et <code className="bg-secondary px-1 rounded">{"{DateLimiteDispo}"}</code> <span className="italic">(ex: Vendredi 3 juillet)</span></p>
              <Textarea
                value={rappelContent}
                onChange={e => setRappelContent(e.target.value)}
                rows={8}
                className="bg-secondary border-border font-mono text-sm resize-y"
                placeholder="Contenu du courriel de rappel..."
                data-testid="textarea-rappel"
              />
            </div>
            <Button
              onClick={() => saveTemplate("rappel", rappelContent)}
              disabled={savingTemplate === "rappel"}
              className="bg-primary hover:bg-primary/90 gap-2"
              data-testid="button-save-rappel"
            >
              {savingTemplate === "rappel" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Sauvegarder
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="smtp" className="mt-4">
          <div className="bg-card border border-border rounded-xl p-5 space-y-5">
            <div>
              <h3 className="font-semibold text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-primary" />
                Serveur SMTP sortant
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Configurez votre serveur d'envoi de courriels (Gmail, Outlook, SendGrid, etc.)
                Si non configuré, les courriels seront simulés dans les logs serveur.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2 space-y-1.5">
                <Label>Hôte SMTP</Label>
                <Input
                  value={smtp.host}
                  onChange={e => setSmtp(s => ({ ...s, host: e.target.value }))}
                  className="bg-secondary border-border"
                  placeholder="smtp.gmail.com"
                  data-testid="input-smtp-host"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Port</Label>
                <Input
                  type="number"
                  value={smtp.port}
                  onChange={e => setSmtp(s => ({ ...s, port: parseInt(e.target.value) || 587 }))}
                  className="bg-secondary border-border"
                  data-testid="input-smtp-port"
                />
              </div>
              <div className="flex items-center gap-3 mt-6">
                <Switch
                  checked={smtp.secure}
                  onCheckedChange={v => setSmtp(s => ({ ...s, secure: v }))}
                  data-testid="switch-smtp-secure"
                />
                <Label>SSL/TLS (port 465)</Label>
              </div>
              <div className="space-y-1.5">
                <Label>Utilisateur (courriel)</Label>
                <Input
                  type="email"
                  value={smtp.user}
                  onChange={e => setSmtp(s => ({ ...s, user: e.target.value }))}
                  className="bg-secondary border-border"
                  placeholder="expediteur@gmail.com"
                  data-testid="input-smtp-user"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Mot de passe</Label>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={smtp.password}
                    onChange={e => setSmtp(s => ({ ...s, password: e.target.value }))}
                    className="bg-secondary border-border pr-10"
                    placeholder="Mot de passe d'application"
                    data-testid="input-smtp-password"
                  />
                  <button
                    type="button"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-white"
                    onClick={() => setShowPassword(v => !v)}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Nom affiché</Label>
                <Input
                  value={smtp.fromName}
                  onChange={e => setSmtp(s => ({ ...s, fromName: e.target.value }))}
                  className="bg-secondary border-border"
                  placeholder="Caserne 300"
                  data-testid="input-smtp-from-name"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Courriel expéditeur</Label>
                <Input
                  type="email"
                  value={smtp.fromEmail}
                  onChange={e => setSmtp(s => ({ ...s, fromEmail: e.target.value }))}
                  className="bg-secondary border-border"
                  placeholder="Optionnel, utilise l'utilisateur si vide"
                  data-testid="input-smtp-from-email"
                />
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <Button
                variant="outline"
                onClick={testSmtp}
                disabled={testingSmtp}
                className="border-blue-700/50 text-blue-400 hover:bg-blue-900/20 gap-2"
                data-testid="button-test-smtp"
              >
                {testingSmtp ? <Loader2 className="w-4 h-4 animate-spin" /> : <TestTube className="w-4 h-4" />}
                Tester la connexion
              </Button>
              <Button
                onClick={saveSmtp}
                disabled={savingSmtp}
                className="bg-primary hover:bg-primary/90 gap-2"
                data-testid="button-save-smtp"
              >
                {savingSmtp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Sauvegarder
              </Button>
            </div>

            <div className="border border-border rounded-lg p-4 bg-secondary/30">
              <p className="text-xs text-muted-foreground font-semibold mb-2">💡 Conseils de configuration</p>
              <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
                <li><strong>Gmail:</strong> smtp.gmail.com, port 587, utiliser un "mot de passe d'application" Google</li>
                <li><strong>Outlook:</strong> smtp-mail.outlook.com, port 587</li>
                <li><strong>SendGrid:</strong> smtp.sendgrid.net, port 587, user=apikey, password=votre_clé_API</li>
                <li><strong>Si non configuré:</strong> les courriels sont loggués dans la console serveur (mode développement)</li>
              </ul>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
