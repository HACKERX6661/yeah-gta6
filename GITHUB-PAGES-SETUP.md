# Vice Coast – GitHub Pages Update (wichtig nach dem ZIP-Upload)

Wenn nach dem Hochladen noch die **alte** Version zu sehen ist, liegt das fast immer an einem
der drei Punkte unten. Der Grund Nr. 1: **ZIP-Downloads lassen versteckte Ordner wie `.github` weg.**
Dann fehlt der Workflow, GitHub Pages baut nie neu – und die alte Seite bleibt online.

---

## 1. Prüfen, ob der Workflow im Repo ist

GitHub → dein Repo → Reiter **Actions**.

- **Es gibt keinen Eintrag „Deploy Vice Coast to GitHub Pages“** → der Ordner `.github` fehlt
  (vom ZIP verschluckt). Weiter mit Schritt 2.
- **Es gibt einen roten (fehlgeschlagenen) Lauf** → Lauf öffnen und die Fehlermeldung ansehen.
- **Es gibt einen grünen Lauf von „vor X Tagen“** → es wurde nichts Neues gebaut: Der letzte
  Upload ist nicht im Branch `main` (oder `master`) gelandet, siehe Schritt 4.

## 2. Workflow-Datei direkt auf GitHub anlegen

1. Im Repo: **Add file → Create new file**
2. Als Dateinamen exakt eingeben: `.github/workflows/deploy.yml`
   (die Schrägstriche erzeugen die Ordner automatisch)
3. Den kompletten Inhalt von unten einfügen.
4. **Commit changes** – danach startet der erste Build automatisch.

```yaml
name: Deploy Vice Coast to GitHub Pages

on:
  push:
    branches: ['main', 'master']
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4
      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: '22'
      - name: Install dependencies
        run: npm install --legacy-peer-deps --no-audit --no-fund
      - name: Build production bundle
        run: npm run build
      - name: Prepare Pages artifact
        run: touch dist/.nojekyll
      - name: Configure Pages
        uses: actions/configure-pages@v5
      - name: Upload Pages artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: ./dist

  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

> Tipp: Dieselbe Datei liegt im Projekt auch als `deploy-workflow.yml` im Hauptordner
> (nicht versteckt), damit du sie nach einem ZIP-Download immer zur Hand hast.

## 3. Pages-Quelle auf „GitHub Actions“ stellen

Repo → **Settings → Pages → Build and deployment → Source**.

- Richtig: **GitHub Actions**
- Falsch: „Deploy from a branch“ – damit wird der Quellcode (nicht der Build) veröffentlicht
  und du siehst entweder eine alte Version oder die Meldung „Build Setup Required“.

Nach dem Umstellen einmal **Run workflow** im Actions-Tab starten (Button „Run workflow“).

## 4. Prüfen, ob die Dateien im richtigen Branch liegen

- Der Workflow läuft nur bei Push auf **`main`** oder **`master`**.
- Heißt dein Branch anders (z. B. `master-alt`), pushe auf `main` oder ergänze den Branch-Namen
  in `on.push.branches`.
- Wichtig: Die Dateien müssen **direkt im Repo-Hauptordner** liegen, also
  `index.html`, `package.json`, `vite.config.ts`, `src/`, `server.ts`.
  Wenn nach dem Entpacken ein Unterordner wie `vice-coast/` hochgeladen wurde, findet der Build
  nichts – dann die Inhalte dieses Ordners eine Ebene höher verschieben.

## 5. Erkennen, ob die neue Version live ist

Der Titelbildschirm zeigt unten links eine Zeile wie:

```
● Build 17.12. 15:43
```

- Zahl aktualisiert sich nach jedem erfolgreichen Deploy → neue Version ist live.
- Bleibt die Zahl alt oder fehlt die Zeile → es läuft noch die alte Veröffentlichung.

Zusätzlich hilft ein harter Reload: **Strg + Shift + R** (Mac: **Cmd + Shift + R**), weil der
Browser `index.html` gern aus dem Cache nimmt.

## 6. Multiplayer (Server) ist nicht GitHub Pages

GitHub Pages liefert nur die Webseite (statische Dateien). Räume, Serverliste ohne Code,
Kicks und Banns brauchen den Node-Server:

```bash
npm install
npm run build
NODE_ENV=production PORT=3000 npx tsx server.ts
```

Danach die Seite mit `?server=https://dein-server.example.com` öffnen, damit die Webseite
die Serverliste und die Räume dort sucht.
