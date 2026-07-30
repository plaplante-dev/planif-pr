import { Switch, Route, Router, useLocation } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { AuthProvider, useAuth } from "@/lib/auth";
import { useEffect, useState } from "react";

import LoginPage from "@/pages/LoginPage";
import Layout from "@/components/Layout";
import DashboardPage from "@/pages/DashboardPage";
import UtilisateursPage from "@/pages/UtilisateursPage";
import PeriodesPage from "@/pages/PeriodesPage";
import DisponibilitesPage from "@/pages/DisponibilitesPage";
import HorairePage from "@/pages/HorairePage";
import CourrielsPage from "@/pages/CourrielsPage";
import type { Periode } from "@shared/schema";

function NotFound() {
  return (
    <div className="flex items-center justify-center h-64">
      <div className="text-center">
        <div className="text-4xl font-black text-muted-foreground mb-2">404</div>
        <p className="text-muted-foreground">Page introuvable</p>
      </div>
    </div>
  );
}

function AppRoutes() {
  const { user, isAdmin } = useAuth();
  const [location, setLocation] = useLocation();
  const [redirectChecked, setRedirectChecked] = useState(false);

  // Pour les PR : charger les périodes pour décider de la route par défaut
  const { data: periodes = [], isSuccess: periodesLoaded } = useQuery<Periode[]>({
    queryKey: ["/api/periodes"],
    enabled: !!user && !isAdmin,
  });

  useEffect(() => {
    if (!user) return;
    // Rediriger uniquement si on est sur la racine (évite le 404)
    if (location !== "/" && location !== "") return;
    if (redirectChecked) return;

    if (isAdmin) {
      setRedirectChecked(true);
      setLocation("/dashboard");
      return;
    }

    // Attendre que les périodes soient chargées
    if (!periodesLoaded) return;

    const today = new Date().toISOString().slice(0, 10);

    // Périodes brouillon dont la date de fin est aujourd'hui ou dans le futur,
    // triées du plus ancien au plus récent
    const brouillons = periodes
      .filter(p => p.statut === "brouillon" && p.dateFin >= today)
      .sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));

    if (brouillons.length === 0) {
      // Aucun brouillon actif : aller sur Horaire
      setRedirectChecked(true);
      setLocation("/horaire");
      return;
    }

    // Vérifier pour chaque période brouillon si le PR a des disponibilités
    const userId = user.id;
    Promise.all(
      brouillons.map(p =>
        apiRequest("GET", `/api/periodes/${p.id}/disponibilites/${userId}`)
          .then(r => r.json())
          .then((dispos: any[]) => ({ periode: p, hasDispos: Array.isArray(dispos) && dispos.length > 0 }))
          .catch(() => ({ periode: p, hasDispos: true })) // En cas d'erreur, ne pas forcer Disponibilités
      )
    ).then(results => {
      const sansDispos = results.find(r => !r.hasDispos);
      setRedirectChecked(true);
      if (sansDispos) {
        // Aller sur Disponibilités avec la période la plus ancienne sans dispos
        setLocation(`/disponibilites?periode=${sansDispos.periode.id}`);
      } else {
        // Toutes les périodes brouillon ont des dispos : aller sur Horaire
        setLocation("/horaire");
      }
    });
  }, [user, isAdmin, location, periodes, periodesLoaded, redirectChecked]);

  if (!user) {
    return <LoginPage />;
  }

  return (
    <Layout>
      <Switch>
        <Route path="/" component={() => null} />
        {isAdmin && <Route path="/dashboard" component={DashboardPage} />}
        <Route path="/disponibilites" component={DisponibilitesPage} />
        <Route path="/horaire" component={HorairePage} />
        {isAdmin && <Route path="/utilisateurs" component={UtilisateursPage} />}
        {isAdmin && <Route path="/periodes" component={PeriodesPage} />}
        {isAdmin && <Route path="/courriels" component={CourrielsPage} />}
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Router hook={useHashLocation}>
          <AppRoutes />
        </Router>
        <Toaster />
      </AuthProvider>
    </QueryClientProvider>
  );
}
