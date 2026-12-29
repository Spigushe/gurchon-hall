---
name: ci-cd-deploiement
description: Pipeline monorepo : lint + tests + build pour back et front, HTTPS requis par la PWA, validation d'installabilité (par les critères réels, la catégorie Lighthouse PWA ayant été retirée), déploiement par le playbook Ansible de `ops/`. À utiliser pour tout ce qui touche build, intégration continue et déploiement.
---

# CI/CD & déploiement

## Pipeline (à chaque changement)
`.github/workflows/ci.yml`, sur push vers `main` et sur toute PR, quatre jobs
en parallèle :
1. **docs** : `node scripts/check-docs-links.mjs` (liens relatifs et chemins
   `docs/…`).
2. **backend** : `uv sync --extra dev`, `uv run ruff check .`,
   `uv run coverage run -m pytest`, le score CRAP (`coverage json` puis
   `scripts/crap_report.py`), puis `uv run python scripts/export_openapi.py --check`.
3. **frontend** (Node 22) : `npm ci`, `npm run lint`, `npm run typecheck:tests`,
   build (`tsc -b && vite build`), `scripts/check-pwa-installability.mjs`,
   `npm run test:coverage`, `npm run crap`, puis `npm run test:e2e` (Playwright,
   projets `chromium`, `real-backend`, `desktop` et `desktop-real-backend`).
4. **style** (« Style et débordement », v2.5.1, D38) : `npm run lint:css`
   (Stylelint, `frontend/stylelint.config.mjs`), `npm run format:css:check`
   (Prettier sur le CSS seul), `npm run test:overflow` (projets `overflow` et
   `desktop-overflow`, à 390, 320 et 1440 px). Sur une PR dont une feuille
   `frontend/src/**/*.css` diffère de la base commune, `npm run test:visual`
   compare les captures du CSS de la base à celles de la tête : tableau dans le
   résumé du job, avertissement et artefact `comparaison-css`, sans bloquer
   (`VB_BLOCKING`). Le job échoue si un build ou le parcours casse.
Le score CRAP (`docs/reference/qa-crap.md`, propriétaire `qa-tests`) échoue sur une
fonction nouvelle au-dessus de 30 ou sur un score en hausse par rapport aux
références `docs/qa-baselines/crap/` ; ne jamais réécrire une référence pour
débloquer un pipeline.
Coûts Argon2 abaissés au niveau du workflow (`ARGON2_MEMORY_COST_KIB=8192`,
`ARGON2_TIME_COST=1`), jamais en production. Gate de merge : les quatre jobs
verts.
En local, le même enchaînement passe par `scripts/run.ps1 test` / `run.sh test`
et `build`.

## Contraintes PWA
- **HTTPS obligatoire** en dehors de `localhost` : sans lui, pas de service
  worker ni d'installation.
- **Validation d'installabilité** : vérifier les critères réels : manifest valide
  (icônes requises, start_url, display), service worker enregistré, HTTPS. La
  catégorie **PWA de Lighthouse a été retirée en v12.0.0** ; ne pas s'appuyer sur
  un « score PWA ». Utiliser le panneau Application de Chrome DevTools et/ou un
  contrôle scripté des critères ci-dessus.

## Reproductibilité
- **Lockfiles** committés : `backend/uv.lock`, `frontend/package-lock.json`.
  Dependabot suit `uv`, `npm` et `github-actions`.
- Versions figées ; variables d'environnement documentées dans
  `backend/.env.example` (le backend ne charge aucun `.env` tout seul).

## Déploiement
- Ordre de mise en service (Lot 6) et variables de production :
  `docs/reference/deploiement.md`. Migrer, réclamer le compte historique par CLI, puis
  seulement ouvrir l'application.
- Le cookie de session `__Host-` exige HTTPS hors `localhost`, comme la PWA.
- Hébergement : Lot 11, playbook Ansible `ops/gurchon_hall.yml`, autonome depuis
  le 2026-11-17 (rôles, inventaire et modèle du jeton GitHub dans `ops/`), sur le
  VPS que gurchon partage avec barrins-project. Les rôles copiés de Barrin ne
  suivent plus ses évolutions.
- Une release par version (v1.1 à la fin du Lot 12, etc., `docs/roadmap.md`), notée dans `docs/CHANGELOG.md` : la
  production déploie la dernière release GitHub, jamais une pré-release.

## Ne pas faire
Concevoir la logique métier, les endpoints ou le service worker (tu builds et
déploies ; la conception revient aux agents de couche).
