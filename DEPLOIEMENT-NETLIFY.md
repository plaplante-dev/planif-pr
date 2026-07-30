# Déploiement sur Netlify + Neon PostgreSQL

## Étape 1 — Créer la base de données Neon

1. Aller sur [neon.tech](https://neon.tech) et créer un compte gratuit
2. Créer un nouveau projet (ex: `planif-pr`)
3. Copier la **Connection string** (format: `postgresql://user:pass@host.neon.tech/dbname?sslmode=require`)

## Étape 2 — Créer les tables (migration)

Dans votre terminal local, depuis le dossier du projet :

```bash
# Copier le fichier d'environnement
cp .env.example .env

# Remplir DATABASE_URL dans .env avec votre connection string Neon

# Créer les tables sur PostgreSQL
npm run db:push

# Insérer les données initiales (admin + PR de test)
npm run db:seed
```

## Étape 3 — Déployer sur Netlify

### Option A — Interface web Netlify (recommandé)

1. Aller sur [netlify.com](https://netlify.com) et créer un compte
2. "Add new site" → "Import an existing project" → connecter GitHub/GitLab/Bitbucket
3. Pousser votre code sur GitHub d'abord :
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git remote add origin https://github.com/votre-user/planif-pr.git
   git push -u origin main
   ```
4. Dans Netlify, sélectionner votre repo
5. Les paramètres de build sont déjà dans `netlify.toml` :
   - Build command: `npm run build:netlify`
   - Publish directory: `dist/public`

### Étape 4 — Variables d'environnement Netlify

Dans Netlify → Site settings → Environment variables, ajouter :

| Variable | Valeur |
|---|---|
| `DATABASE_URL` | Votre connection string Neon |
| `NODE_VERSION` | `20` |

(Les variables SMTP sont optionnelles — sans elles, les emails sont simulés dans les logs)

## Résultat

- **Frontend** : servi statiquement par Netlify CDN
- **API** : `/.netlify/functions/api` (serverless, auto-scalable)
- **Base de données** : Neon PostgreSQL (persistant, gratuit jusqu'à 0.5 GB)

## Notes importantes

- Le premier appel API après une période d'inactivité peut prendre ~1-2s (cold start Lambda)
- Les données sont persistantes — aucune perte entre les déploiements
- La DB Neon free tier : 0.5 GB stockage, suffisant pour des années d'utilisation
