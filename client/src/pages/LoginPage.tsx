import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Shield, Eye, EyeOff } from "lucide-react";

export default function LoginPage() {
  const { login } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/auth/login", { email, motDePasse });
      const text = await res.text();
      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("Impossible de joindre le serveur. Vérifiez que l'application est déployée sur Netlify.");
      }
      if (!res.ok) {
        toast({ title: "Erreur de connexion", description: data.error || "Identifiants invalides", variant: "destructive" });
        return;
      }
      login(data.user);
    } catch (err: any) {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-bg flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo / Header */}
        <div className="flex flex-col items-center mb-8">
          <div className="relative mb-4">
            <img
              src="/logo-caserne.jpg"
              alt="Caserne 300"
              className="w-32 h-32 rounded-full object-cover border-4 border-red-700 shadow-2xl shadow-red-900/50"
            />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white leading-tight text-center">Planification des horaires PR</h1>
          <p className="text-muted-foreground text-sm mt-1">Caserne 300 — Agglomération de Ste-Marguerite / Estérel</p>
        </div>

        {/* Card */}
        <div className="bg-card border border-border rounded-xl p-8 shadow-2xl">
          <div className="flex items-center gap-2 mb-6">
            <Shield className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-semibold">Connexion</h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">Adresse courriel</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="votre@courriel.ca"
                required
                data-testid="input-email"
                className="bg-secondary border-border"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="motDePasse">Mot de passe</Label>
              <div className="relative">
                <Input
                  id="motDePasse"
                  type={showPassword ? "text" : "password"}
                  value={motDePasse}
                  onChange={e => setMotDePasse(e.target.value)}
                  placeholder="••••••••"
                  required
                  data-testid="input-password"
                  className="bg-secondary border-border pr-10"
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  onClick={() => setShowPassword(v => !v)}
                  tabIndex={-1}
                  data-testid="button-toggle-password"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <Button
              type="submit"
              className="w-full bg-primary hover:bg-primary/90 text-white font-semibold"
              disabled={loading}
              data-testid="button-login"
            >
              {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              Se connecter
            </Button>
          </form>

          <p className="text-xs text-muted-foreground mt-6 text-center">
            Accès réservé aux membres autorisés — Planification des horaires PR
          </p>
        </div>

        {/* Caserne image */}
        <div className="mt-6 rounded-xl overflow-hidden border border-border opacity-60">
          <img src="/caserne.jpg" alt="Caserne 300" className="w-full h-32 object-cover" />
        </div>
      </div>
    </div>
  );
}
