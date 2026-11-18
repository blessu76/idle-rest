// idle() service worker — installable PWA + offline fallback
const CACHE = 'idle-v82';
// 사이트 언어 폴더(12개). 오프라인 HTML 폴백이 요청 경로의 첫 세그먼트로 언어를 가린다.
const LANGS = ['ar', 'de', 'en', 'es', 'fr', 'hi', 'id', 'ja', 'ko', 'pt', 'ru', 'zh'];
const CORE = [
  '/', '/index.html',
  '/manifest.webmanifest',
  '/icon-192.png', '/icon-512.png', '/icon-180.png',
  '/idle-app-icon.png',
  '/og-image.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 오프라인 HTML 폴백 순서: 요청 자체 → 언어 홈 → 루트 index.html.
// 언어 홈은 CORE 에 넣지 않는다(설치 용량). 방문한 언어 홈은 런타임 캐시(network-first)에 남는다.
// 런타임 캐시 키는 요청 URL 그대로라 `/ko/` 와 `/ko/index.html` 을 둘 다 본다.
function offlineFallback(req) {
  const lang = new URL(req.url).pathname.split('/')[1];
  const keys = [req];
  if (LANGS.includes(lang)) keys.push(`/${lang}/index.html`, `/${lang}/`);
  keys.push('/index.html');
  return keys.reduce((p, k) => p.then((r) => r || caches.match(k)), Promise.resolve(undefined));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // 외부 출처(GA gtag.js 등)는 브라우저 기본 처리 — 캐시하지 않는다
  if (new URL(req.url).origin !== self.location.origin) return;

  const isHTML = req.mode === 'navigate' ||
    (req.headers.get('accept') || '').includes('text/html');

  if (isHTML) {
    // network-first: 항상 최신 페이지, 오프라인이면 캐시
    e.respondWith(
      fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => offlineFallback(req))
    );
  } else {
    // 정적 자산: cache-first
    e.respondWith(
      caches.match(req).then((cached) => cached || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => undefined))
    );
  }
});
