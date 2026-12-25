/**
 * ESRD — Service Worker: ทำให้เปิดแอปได้เมื่อไม่มีอินเทอร์เน็ต
 * - ไฟล์แอปทั้งหมดถูกเก็บไว้ในเครื่องตอนติดตั้ง (precache)
 * - เปิดจากแคชทันที แล้วอัปเดตเบื้องหลัง (stale-while-revalidate)
 * - js/config.js ดึงจากเครือข่ายก่อน (เพื่อให้การแก้ API_URL มีผลทันที) ถ้าออฟไลน์ใช้แคช
 * - แผนที่ OpenStreetMap: เก็บเฉพาะแผ่นที่ผู้ใช้เคยเปิดดู สูงสุด 600 แผ่น (ไม่ดาวน์โหลดล่วงหน้า ตามนโยบาย OSM)
 * - คำขอไปยัง Google Apps Script ไม่ถูกแคชเด็ดขาด
 *
 * เมื่อแก้ไขไฟล์แอป ให้เปลี่ยนค่า VERSION ด้านล่าง เพื่อให้ทุกเครื่องได้รับเวอร์ชันใหม่
 */
const VERSION = 'esrd-37ef3f2b27';
const SHELL_CACHE = VERSION + '-shell';
const TILE_CACHE = 'esrd-tiles-v1';
const MAX_TILES = 600;
const ASSETS = [
  './',
  'css/app.css',
  'fonts/ibm-plex-sans-thai-latin-400-normal.woff2',
  'fonts/ibm-plex-sans-thai-latin-500-normal.woff2',
  'fonts/ibm-plex-sans-thai-latin-600-normal.woff2',
  'fonts/ibm-plex-sans-thai-latin-700-normal.woff2',
  'fonts/ibm-plex-sans-thai-thai-400-normal.woff2',
  'fonts/ibm-plex-sans-thai-thai-500-normal.woff2',
  'fonts/ibm-plex-sans-thai-thai-600-normal.woff2',
  'fonts/ibm-plex-sans-thai-thai-700-normal.woff2',
  'icons/apple-touch-icon.png',
  'icons/favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'index.html',
  'js/api.js',
  'js/app.js',
  'js/auth.js',
  'js/config.js',
  'js/core.js',
  'js/data.js',
  'js/db.js',
  'js/demo-server.js',
  'js/form-render.js',
  'js/icons.js',
  'js/layout-gen.js',
  'js/memory-store.js',
  'js/sync.js',
  'js/templates.js',
  'js/ui.js',
  'js/util.js',
  'js/views/dashboard.js',
  'js/views/forms.js',
  'js/views/history.js',
  'js/views/layout.js',
  'js/views/map.js',
  'js/views/plots.js',
  'js/views/projects.js',
  'js/views/record.js',
  'js/views/reports.js',
  'js/views/settings.js',
  'js/views/users.js',
  'manifest.webmanifest',
  'vendor/chart.umd.min.js',
  'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-shadow.png',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/leaflet.js',
  'vendor/xlsx.mini.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.endsWith('-shell') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isTile(url) { return /(^|\.)tile\.openstreetmap\.org$/.test(url.hostname); }

async function trimTiles() {
  const c = await caches.open(TILE_CACHE);
  const keys = await c.keys();
  if (keys.length > MAX_TILES) await Promise.all(keys.slice(0, keys.length - MAX_TILES).map((k) => c.delete(k)));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (isTile(url)) {
    event.respondWith(caches.open(TILE_CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') { c.put(req, res.clone()); trimTiles(); }
        return res;
      } catch (e) {
        return new Response('', { status: 504, statusText: 'offline' });
      }
    }));
    return;
  }

  if (url.origin !== self.location.origin) return; // Apps Script และโดเมนอื่น: ส่งผ่านตรง ไม่แคช

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).then((res) => {
      if (res.ok) caches.open(SHELL_CACHE).then((c) => c.put('index.html', res.clone()));
      return res;
    }).catch(() => caches.match('index.html', { ignoreSearch: true }).then((r) => r || caches.match('./'))));
    return;
  }

  if (url.pathname.endsWith('/js/config.js')) {
    event.respondWith(Promise.race([
      fetch(req).then((res) => { if (res.ok) caches.open(SHELL_CACHE).then((c) => c.put(req, res.clone())); return res; }),
      new Promise((resolve) => setTimeout(resolve, 3500))
    ]).then((res) => res || caches.match(req, { ignoreSearch: true })).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }

  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    const net = fetch(req).then((res) => {
      if (res.ok) caches.open(SHELL_CACHE).then((c) => c.put(req, res.clone()));
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
