// Service worker: precaches the app shell for offline use. It never caches or sees user data
// (user data lives in IndexedDB, not in HTTP responses). Bump CACHE_VERSION on every release.
const CACHE_VERSION = 'pbjw-v2.37.0';
const ASSETS = [
  './',
  'css/app.css',
  'datenschutz.html',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/icon-maskable.svg',
  'icons/icon.svg',
  'index.html',
  'js/app.js',
  'js/core/aiReport.js',
  'js/core/analytics/adaptation.js',
  'js/core/analytics/body.js',
  'js/core/analytics/coach.js',
  'js/core/analytics/diagnostics.js',
  'js/core/analytics/energy.js',
  'js/core/analytics/goalProgress.js',
  'js/core/analytics/insights.js',
  'js/core/analytics/lifestyle.js',
  'js/core/analytics/load.js',
  'js/core/analytics/nutrition.js',
  'js/core/analytics/patterns.js',
  'js/core/analytics/periodTargets.js',
  'js/core/analytics/race.js',
  'js/core/analytics/raceDb.js',
  'js/core/analytics/readiness.js',
  'js/core/analytics/reports.js',
  'js/core/analytics/starts.js',
  'js/core/analytics/strength.js',
  'js/core/analytics/swimPace.js',
  'js/core/analytics/training.js',
  'js/core/analytics/vbt.js',
  'js/core/analytics/zonePlan.js',
  'js/core/analytics/zones.js',
  'js/core/backup.js',
  'js/core/catalog.js',
  'js/core/dataPoints.js',
  'js/core/dataSync.js',
  'js/core/dates.js',
  'js/core/goalsUpdate.js',
  'js/core/import/csv.js',
  'js/core/import/health.js',
  'js/core/import/hevy.js',
  'js/core/import/providers.js',
  'js/core/import/text.js',
  'js/core/import/swimText.js',
  'js/core/import/pdfText.js',
  'js/core/import/whoop.js',
  'js/core/live.js',
  'js/core/model.js',
  'js/core/planAI.js',
  'js/core/routineAI.js',
  'js/core/sample.js',
  'js/core/supplements/analysis.js',
  'js/core/supplements/catalog.js',
  'js/core/supplements/kinetics.js',
  'js/core/supplements/search.js',
  'js/core/supplements/sources.js',
  'js/core/supplements/substances.js',
  'js/core/util.js',
  'js/core/weekRhythm.js',
  'js/data/db.js',
  'js/data/githubSync.js',
  'js/data/healthInbox.js',
  'js/data/hevy.js',
  'js/data/repo.js',
  'js/data/whoop.js',
  'js/ui/charts.js',
  'js/ui/dismiss.js',
  'js/ui/dom.js',
  'js/ui/forms.js',
  'js/ui/motion.js',
  'js/ui/pages/activity.js',
  'js/ui/pages/adaptationView.js',
  'js/ui/pages/aiReport.js',
  'js/ui/pages/analysis.js',
  'js/ui/pages/analysisTabs.js',
  'js/ui/pages/body.js',
  'js/ui/pages/bodyTab.js',
  'js/ui/pages/coach.js',
  'js/ui/pages/diagnostics.js',
  'js/ui/pages/energyTab.js',
  'js/ui/pages/github.js',
  'js/ui/pages/glossary.js',
  'js/ui/pages/health.js',
  'js/ui/pages/hevy.js',
  'js/ui/pages/home.js',
  'js/ui/pages/live.js',
  'js/ui/pages/measurements.js',
  'js/ui/pages/nutrition.js',
  'js/ui/pages/patternsView.js',
  'js/ui/pages/planAI.js',
  'js/ui/pages/planRhythm.js',
  'js/ui/pages/plans.js',
  'js/ui/pages/profile.js',
  'js/ui/pages/races.js',
  'js/ui/pages/recovery.js',
  'js/ui/pages/routineAI.js',
  'js/ui/pages/routines.js',
  'js/ui/pages/shared.js',
  'js/ui/pages/strengthEditor.js',
  'js/ui/pages/strengthImport.js',
  'js/ui/pages/supplements.js',
  'js/ui/pages/supplementsHub.js',
  'js/ui/pages/swimEditor.js',
  'js/ui/pages/swimImport.js',
  'js/ui/pages/training.js',
  'js/ui/pages/whoop.js',
  'js/ui/periodView.js',
  'js/ui/recoveryView.js',
  'js/ui/routes.js',
  'js/ui/startsView.js',
  'js/ui/zonesView.js',
  'manifest.webmanifest',
  'whoop/worker.js'
];

self.addEventListener('install', (event) => {
  // cache: 'reload' bypasses the browser's HTTP cache, so a new version never precaches stale files.
  event.waitUntil(caches.open(CACHE_VERSION).then((cache) => cache.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pbjw-') && k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache-first for the app shell; network fallback; navigation requests fall back to index.html when offline.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error()));
    })
  );
});
