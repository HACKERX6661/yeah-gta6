import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {build, defineConfig, type Plugin} from 'vite';

function createStandaloneGameHtml(distDir: string): string | null {
  const indexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexPath)) return null;

  let html = fs.readFileSync(indexPath, 'utf-8');

  // Inline built stylesheets cleanly (function replacer prevents $&/$' expansion)
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi, (match, href: string) => {
    const cleanRel = href.replace(/^\.\//, '').replace(/^\//, '');
    const cssPath = path.join(distDir, cleanRel);
    if (!fs.existsSync(cssPath)) return match;
    const css = fs.readFileSync(cssPath, 'utf-8').replace(/<\/style/gi, () => '<\\/style');
    return `<style>\n${css}\n</style>`;
  });

  // Inline built module scripts cleanly (function replacer prevents $&/$' expansion)
  const closeScript = '</' + 'script';
  const closeScriptRegex = new RegExp(closeScript, 'gi');
  html = html.replace(
    /<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*><\/script>/gi,
    (match, src: string) => {
      const cleanRel = src.replace(/^\.\//, '').replace(/^\//, '');
      const jsPath = path.join(distDir, cleanRel);
      if (!fs.existsSync(jsPath)) return match;
      const js = fs.readFileSync(jsPath, 'utf-8').replace(closeScriptRegex, () => '<\\/script');
      return `<script type="module">\n${js}\n</script>`;
    },
  );

  // Build-Marker, damit man am heruntergeladenen HTML erkennen kann, wie aktuell es ist.
  const buildStamp = new Date().toISOString();
  html = html.replace('</head>', () => `<meta name="vice-coast-build" content="${buildStamp}" />\n</head>`);

  const outPath = path.join(distDir, 'vice-coast-1zu1.html');
  fs.writeFileSync(outPath, html, 'utf-8');
  return outPath;
}

/** Jüngster Änderungszeitpunkt (ms) aller Dateien unterhalb der angegebenen Pfade. */
function newestMtimeMs(targets: string[]): number {
  let newest = 0;
  const visit = (p: string): void => {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(p);
    } catch {
      return;
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(p)) visit(path.join(p, entry));
    } else if (stat.mtimeMs > newest) {
      newest = stat.mtimeMs;
    }
  };
  for (const t of targets) visit(t);
  return newest;
}

function standaloneDownloadPlugin(): Plugin {
  let building = false;
  return {
    name: 'standalone-1to1-html',
    closeBundle(error?: Error): void {
      if (error) return;
      const distDir = path.resolve(__dirname, 'dist');
      const srcAssets = path.resolve(__dirname, 'src/assets');
      const distAssets = path.resolve(distDir, 'src/assets');
      if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
        fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
      }
      createStandaloneGameHtml(distDir);
    },
    configureServer(server) {
      let buildInFlight: Promise<void> | null = null;

      // Download ist aktuell, wenn die Standalone-Datei neuer ist als alle Quellen.
      const isFresh = (standalonePath: string): boolean => {
        if (!fs.existsSync(standalonePath)) return false;
        const outMtime = fs.statSync(standalonePath).mtimeMs;
        const srcMtime = newestMtimeMs([
          path.resolve(__dirname, 'src'),
          path.resolve(__dirname, 'index.html'),
          path.resolve(__dirname, 'vite.config.ts'),
          path.resolve(__dirname, 'package.json'),
        ]);
        return outMtime >= srcMtime;
      };

      server.middlewares.use('/vice-coast-1zu1.html', async (_req, res, next) => {
        try {
          const distDir = path.resolve(__dirname, 'dist');
          const standalonePath = path.join(distDir, 'vice-coast-1zu1.html');
          if (!isFresh(standalonePath)) {
            if (!buildInFlight) {
              building = true;
              buildInFlight = build({configFile: path.resolve(__dirname, 'vite.config.ts'), logLevel: 'silent'})
                .then(() => undefined)
                .finally(() => {
                  building = false;
                  buildInFlight = null;
                });
            }
            await buildInFlight;
          }
          if (!fs.existsSync(standalonePath)) {
            res.statusCode = 503;
            res.end('Standalone build is preparing, please retry in a moment.');
            return;
          }
          const content = fs.readFileSync(standalonePath);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Content-Disposition', 'attachment; filename="vice-coast-1zu1.html"');
          res.setHeader('Cache-Control', 'no-store');
          res.end(content);
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      standaloneDownloadPlugin(),
    ],
    define: {
      // Build-Stempel für Titelbildschirm & HUD (zeigt, ob die neue Version online ist)
      __VICE_COAST_BUILD__: JSON.stringify(new Date().toISOString()),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
