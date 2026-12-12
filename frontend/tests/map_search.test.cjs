const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');

function loadTs(relativePath) {
  const file = path.resolve(root, relativePath);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  const fn = new Function('require', 'module', 'exports', code);
  fn(
    (id) => {
      if (/\.(jpg|png)$/.test(id)) return path.basename(id);
      if (id.startsWith('.')) {
        const base = path.resolve(path.dirname(file), id);
        const resolved = [base + '.ts', base + '.tsx', path.join(base, 'index.ts')].find(
          fs.existsSync,
        );
        if (resolved) return loadTs(path.relative(root, resolved));
      }
      return require(id);
    },
    module,
    module.exports,
  );
  return module.exports;
}

const { demoPlaces } = loadTs('src/features/explore/data/demoPlaces.ts');
const {
  createLocalHeritageProvider,
  createProxyGeocodingProvider,
  createGeocodingService,
  createLocalThenProxyGeocodingService,
  getDefaultGeocodingService,
  resolveGeocodingEndpoint,
  detectPotentialPiiQuery,
  parseRetryAfterSeconds,
  mapGeocodingHttpStatus,
  isOsmAttribution,
} = loadTs('src/services/api/geocodingService.ts');
const {
  buildGoogleMapsDirectionsUrl,
  parseAndValidateMapMessage,
  isValidLatLng,
  isValidZoom,
  sanitizeMapCenter,
  isAllowedMapNavigationUrl,
  isAllowedAttributionExternalUrl,
  classifyWebViewHttpError,
} = loadTs('src/features/explore/utils/mapHelpers.ts');

test('all 5 heritage places have valid Da Nang coordinates and preserved IDs', () => {
  const expectedIds = ['cham', 'son-tra', 'cau-rong', 'ngu-hanh-son', 'bao-tang-dn'];
  assert.deepEqual(
    demoPlaces.map((p) => p.id),
    expectedIds,
  );
  for (const place of demoPlaces) {
    assert.equal(isValidLatLng(place.lat, place.lng), true);
    assert.ok(place.lat >= 15.9 && place.lat <= 16.2, `Lat out of Da Nang bounds: ${place.id}`);
    assert.ok(place.lng >= 108.1 && place.lng <= 108.4, `Lng out of Da Nang bounds: ${place.id}`);
  }
});

test('buildGoogleMapsDirectionsUrl encodes valid coordinates and rejects invalid ones', () => {
  const url = buildGoogleMapsDirectionsUrl(16.0599, 108.2226);
  assert.equal(url, 'https://www.google.com/maps/dir/?api=1&destination=16.0599%2C108.2226');
  assert.throws(() => buildGoogleMapsDirectionsUrl(95, 108.2), /Tọa độ không hợp lệ/);
  assert.throws(() => buildGoogleMapsDirectionsUrl(NaN, 108.2), /Tọa độ không hợp lệ/);
});

test('parseAndValidateMapMessage validates handshake, allowed pin IDs, and errors safely', () => {
  const allowed = new Set(['cham', 'son-tra']);
  assert.deepEqual(parseAndValidateMapMessage('{"type":"MAP_READY"}', allowed), {
    type: 'MAP_READY',
  });
  assert.deepEqual(parseAndValidateMapMessage('{"type":"SELECT_PIN","id":"cham"}', allowed), {
    type: 'SELECT_PIN',
    id: 'cham',
  });
  assert.equal(parseAndValidateMapMessage('{"type":"SELECT_PIN","id":"unknown"}', allowed), null);
  assert.equal(parseAndValidateMapMessage('not-json', allowed), null);
  assert.equal(parseAndValidateMapMessage('{"type":"EXEC_JS"}', allowed), null);
  assert.deepEqual(
    parseAndValidateMapMessage('{"type":"TILE_ERROR","message":"Offline"}', allowed),
    { type: 'TILE_ERROR', message: 'Offline' },
  );
});

test('localHeritageProvider finds internal places and marks external search BLOCKED without fabricating results', async () => {
  const provider = createLocalHeritageProvider(() => demoPlaces);
  const hit = await provider.search('Chăm');
  assert.equal(hit.status, 'ok');
  assert.equal(hit.results[0].placeId, 'cham');

  const blocked = await provider.search('Bà Nà Hills');
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.results.length, 0);
  assert.match(blocked.message, /backend proxy/i);
});

test('geocodingService caches results, deduplicates concurrent requests, and supports AbortController cancellation', async () => {
  const originalFetch = global.fetch;
  let fetchCount = 0;

  global.fetch = async (url, options) => {
    fetchCount += 1;
    assert.ok(String(url).includes('q=B%C3%A0%20N%C3%A0'));
    assert.ok(String(url).includes('limit=5'));
    assert.equal(options.credentials, 'omit');
    assert.ok(!('Authorization' in (options.headers || {})));
    await new Promise((r) => setTimeout(r, 20));
    return {
      ok: true,
      status: 200,
      json: async () => [
        {
          displayName: 'Bà Nà Hills, Đà Nẵng',
          lat: 15.9977,
          lng: 107.9881,
          attribution: '© OpenStreetMap contributors',
        },
      ],
    };
  };

  try {
    const service = createGeocodingService(
      createProxyGeocodingProvider('https://api.example.com/places/search'),
    );

    // Concurrent identical requests are deduplicated into 1 fetch
    const [r1, r2] = await Promise.all([service.search('Bà Nà'), service.search('  bà   nà ')]);
    assert.equal(fetchCount, 1);
    assert.equal(r1.status, 'ok');
    assert.equal(r2.results[0].displayName, 'Bà Nà Hills, Đà Nẵng');

    // Subsequent identical query hits cache (still 1 fetch)
    const r3 = await service.search('Bà Nà');
    assert.equal(fetchCount, 1);
    assert.equal(r3.status, 'ok');

    // Aborted request cancels cleanly without caching error
    const controller = new AbortController();
    controller.abort();
    const aborted = await service.search('Hội An', controller.signal);
    assert.equal(aborted.status, 'error');
    assert.equal(aborted.errorKind, 'aborted');
  } finally {
    global.fetch = originalFetch;
  }
});

test('localHeritageProvider handles empty/whitespace queries and Vietnamese with/without diacritics', async () => {
  const provider = createLocalHeritageProvider(() => demoPlaces);

  assert.equal((await provider.search('')).status, 'empty');
  assert.equal((await provider.search('   ')).status, 'empty');

  const withDiacritics = await provider.search('Ngũ Hành Sơn');
  assert.equal(withDiacritics.status, 'ok');
  assert.equal(withDiacritics.results[0].placeId, 'ngu-hanh-son');

  const withoutDiacritics = await provider.search('ngu hanh son');
  assert.equal(withoutDiacritics.status, 'ok');
  assert.equal(withoutDiacritics.results[0].placeId, 'ngu-hanh-son');

  const sonTraNoAccent = await provider.search('son tra');
  assert.equal(sonTraNoAccent.status, 'ok');
  assert.equal(sonTraNoAccent.results[0].placeId, 'son-tra');
});

test('geocodingService cache expires after TTL and never caches HTTP 403/429/500 or invalid payloads', async () => {
  const originalFetch = global.fetch;
  let nowMs = 1000;
  let fetchCalls = 0;
  let mode = 'ok';

  const expectedByStatus = [
    ['400', /Từ khóa tìm kiếm không hợp lệ/],
    ['403', /gặp sự cố/],
    ['429', /Hệ thống đang bận hoặc giới hạn lượt tìm kiếm/],
    ['500', /gặp sự cố/],
    ['502', /Dịch vụ tìm kiếm địa điểm gặp lỗi/],
    ['503', /tạm thời chưa khả dụng/],
    ['504', /Quá thời gian chờ phản hồi/],
  ];

  global.fetch = async () => {
    fetchCalls += 1;
    if (mode === '400') return { ok: false, status: 400, json: async () => ({}) };
    if (mode === '403') return { ok: false, status: 403, json: async () => ({}) };
    if (mode === '429')
      return {
        ok: false,
        status: 429,
        headers: new Headers({ 'Retry-After': '15' }),
        json: async () => ({}),
      };
    if (mode === '500') return { ok: false, status: 500, json: async () => ({}) };
    if (mode === '502') return { ok: false, status: 502, json: async () => ({}) };
    if (mode === '503') return { ok: false, status: 503, json: async () => ({}) };
    if (mode === '504') return { ok: false, status: 504, json: async () => ({}) };
    if (mode === 'bad-json') {
      return {
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('Unexpected token https://internal.secret');
        },
      };
    }
    if (mode === 'non-array') {
      return { ok: true, status: 200, json: async () => ({ results: [] }) };
    }
    if (mode === 'bad-coords') {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { displayName: 'Bad Lat', lat: 95, lng: 108.2 },
          { displayName: 'Bad Lng', lat: 16.0, lng: -185 },
          { displayName: 'Empty String Coord', lat: '', lng: 108.2 },
          { displayName: '', lat: 16.0, lng: 108.2 },
        ],
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => [
        {
          displayName: 'Hội An',
          lat: 15.8801,
          lng: 108.338,
          attribution: '© OpenStreetMap contributors',
        },
      ],
    };
  };

  try {
    const service = createGeocodingService(
      createProxyGeocodingProvider('https://api.example.com/places/search'),
      { ttlMs: 5000, now: () => nowMs },
    );

    // 1. Cache hit before TTL, cache miss after TTL
    await service.search('Hội An');
    assert.equal(fetchCalls, 1);
    nowMs += 4000;
    await service.search('Hội An');
    assert.equal(fetchCalls, 1);
    nowMs += 2000;
    await service.search('Hội An');
    assert.equal(fetchCalls, 2);

    // 2. HTTP 400 / 403 / 429 / 500 / 502 / 503 / 504 fail safely with Vietnamese copy and are never cached

    for (const [statusMode, msgPattern] of expectedByStatus) {
      mode = statusMode;
      const errRes = await service.search(`query-${statusMode}`);
      assert.equal(errRes.status, 'error');
      assert.equal(errRes.httpStatus, Number(statusMode));
      assert.match(errRes.message, msgPattern);
      assert.equal(errRes.message.includes('api.example.com'), false);
    }
    const callsBeforeRetry = fetchCalls;
    mode = '429';
    const retry429 = await service.search('query-429');
    assert.equal(fetchCalls, callsBeforeRetry + 1);
    assert.equal(retry429.retryAfterSeconds, 15);

    // 3. Invalid JSON, non-Array contract error & invalid coordinates
    mode = 'bad-json';
    const jsonErr = await service.search('bad-json');
    assert.equal(jsonErr.status, 'error');
    assert.equal(jsonErr.errorKind, 'contract');
    assert.equal(jsonErr.message.includes('internal.secret'), false);

    mode = 'non-array';
    const contractErr = await service.search('non-array');
    assert.equal(contractErr.status, 'error');
    assert.equal(contractErr.errorKind, 'contract');

    mode = 'bad-coords';
    const coordEmpty = await service.search('bad-coords');
    assert.equal(coordEmpty.status, 'empty');
    assert.equal(coordEmpty.results.length, 0);
  } finally {
    global.fetch = originalFetch;
  }
});

test('InteractiveMap.native.tsx uses textContent (no raw HTML injection), Leaflet 1.9.4 SRI hashes, and 12s watchdog', () => {
  const source = fs.readFileSync(
    path.resolve(root, 'src/features/explore/components/InteractiveMap.native.tsx'),
    'utf8',
  );
  // F12: Tooltip renders untrusted title via textContent, not HTML interpolation
  assert.match(source, /tip\.textContent\s*=\s*String\(m\.title/);
  assert.equal(source.includes('escapeHtml'), false);
  // F01: Official Leaflet 1.9.4 SRI hashes
  assert.ok(source.includes('sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='));
  assert.ok(source.includes('sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='));
  assert.match(source, /<link\b[^>]*leaflet\.css"[^>]*integrity="\$\{LEAFLET_CSS_SRI\}"[^>]*crossorigin="anonymous"/);
  assert.match(source, /<script\b[^>]*leaflet\.js"[^>]*integrity="\$\{LEAFLET_JS_SRI\}"[^>]*crossorigin="anonymous"/);
  // F07: MAP_READY 12s watchdog with cleanup & session guard
  assert.ok(source.includes('MAP_READY_TIMEOUT_MS = 12000'));
  assert.ok(source.includes('clearTimeout(watchdog)'));
  assert.ok(source.includes('sessionIdRef.current'));
});

test('F03: isAllowedMapNavigationUrl blocks spoofed domains, javascript:, data:, and malformed URLs', () => {
  assert.equal(isAllowedMapNavigationUrl('about:blank'), true);
  assert.equal(isAllowedMapNavigationUrl('about:srcdoc'), true);
  assert.equal(isAllowedMapNavigationUrl('https://danangacy.app/'), true);

  assert.equal(isAllowedMapNavigationUrl('https://danangacy.app.evil.com/'), false);
  assert.equal(isAllowedMapNavigationUrl('http://danangacy.app/'), false);
  assert.equal(isAllowedMapNavigationUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedMapNavigationUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isAllowedMapNavigationUrl('not a valid url'), false);

  assert.equal(isAllowedAttributionExternalUrl('https://www.openstreetmap.org/copyright'), true);
  assert.equal(isAllowedAttributionExternalUrl('https://leafletjs.com/'), true);
  assert.equal(isAllowedAttributionExternalUrl('https://evil.example.com/'), false);
});

test('F02: classifyWebViewHttpError isolates tile errors from fatal HTML and Leaflet errors', () => {
  const tile429 = classifyWebViewHttpError('https://tile.openstreetmap.org/14/13118/7463.png', 429);
  assert.equal(tile429.kind, 'tile');
  assert.match(tile429.message, /429/);

  const leaflet503 = classifyWebViewHttpError(
    'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
    503,
  );
  assert.equal(leaflet503.kind, 'leaflet');

  const html500 = classifyWebViewHttpError('https://danangacy.app/', 500);
  assert.equal(html500.kind, 'html');
});

test('F11: isValidZoom and sanitizeMapCenter reject invalid coordinates and zoom values', () => {
  assert.equal(isValidZoom(12), true);
  assert.equal(isValidZoom(0), false);
  assert.equal(isValidZoom(25), false);
  assert.equal(isValidZoom(NaN), false);

  assert.deepEqual(sanitizeMapCenter(95, 108.2, 30), { lat: 16.06, lng: 108.225, zoom: 12 });
  assert.deepEqual(sanitizeMapCenter(16.0599, 108.2226, 15), {
    lat: 16.0599,
    lng: 108.2226,
    zoom: 15,
  });
});

test('F04: concurrent callers with independent AbortSignals do not cancel each other', async () => {
  const originalFetch = global.fetch;
  let upstreamAborted = false;
  let fetchCalls = 0;

  global.fetch = (_url, options) => {
    fetchCalls += 1;
    return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        upstreamAborted = true;
        reject(new Error('Aborted'));
      });
      setTimeout(() => {
        if (!options.signal.aborted) {
          resolve({
            ok: true,
            status: 200,
            json: async () => [{ display_name: 'Hội An', lat: '15.8801', lon: '108.3380' }],
          });
        }
      }, 30);
    });
  };

  try {
    const service = createGeocodingService(
      createProxyGeocodingProvider('https://api.example.com/places/search'),
    );
    const controllerA = new AbortController();
    const controllerB = new AbortController();

    const promiseA = service.search('Hội An', controllerA.signal);
    const promiseB = service.search('Hội An', controllerB.signal);
    controllerA.abort();

    const [resA, resB] = await Promise.all([promiseA, promiseB]);
    assert.equal(fetchCalls, 1);
    assert.equal(upstreamAborted, false);
    assert.equal(resA.status, 'error');
    assert.equal(resA.errorKind, 'aborted');
    assert.equal(resB.status, 'ok');
    assert.equal(resB.results[0].displayName, 'Hội An');

    // When all callers abort while fetch is in-flight, upstream MUST abort
    const controllerC = new AbortController();
    const promiseC = service.search('Mỹ Sơn', controllerC.signal);
    await new Promise((r) => setTimeout(r, 5));
    controllerC.abort();
    const resC = await promiseC;
    assert.equal(resC.status, 'error');
    assert.equal(resC.errorKind, 'aborted');
    assert.equal(upstreamAborted, true);
  } finally {
    global.fetch = originalFetch;
  }
});

test('F05: getDefaultGeocodingService persists across calls and cache evicts oldest when exceeding maxEntries', async () => {
  const s1 = getDefaultGeocodingService(() => demoPlaces);
  const s2 = getDefaultGeocodingService(() => demoPlaces);
  assert.equal(s1, s2);

  const bounded = createGeocodingService(
    createLocalHeritageProvider(() => demoPlaces),
    {
      maxEntries: 2,
    },
  );
  await bounded.search('Chăm');
  await bounded.search('Cầu Rồng');
  await bounded.search('Sơn Trà');
  assert.equal(bounded.getCacheSize(), 2);
});

test('geocodingService handles custom provider sync throw and async rejection safely and recovers on retry', async () => {
  let mode = 'reject';
  let calls = 0;

  const flakyProvider = {
    id: 'flaky-custom',
    async search(query) {
      calls += 1;
      if (mode === 'sync-throw') {
        throw new Error('Sync provider crash');
      }
      if (mode === 'reject') {
        return Promise.reject(new Error('Async provider rejection'));
      }
      return {
        status: 'ok',
        results: [{ displayName: `OK: ${query}`, lat: 16.06, lng: 108.22 }],
      };
    },
  };

  const syncThrowingProvider = {
    id: 'sync-throw-custom',
    search() {
      calls += 1;
      throw new Error('Immediate throw before Promise');
    },
  };

  // 1. Concurrent callers on async rejection both resolve cleanly with error and do not cache
  const service = createGeocodingService(flakyProvider);
  const controllerA = new AbortController();
  const [r1, r2] = await Promise.all([
    service.search('Bà Nà', controllerA.signal),
    service.search('Bà Nà'),
  ]);
  assert.equal(calls, 1);
  assert.equal(r1.status, 'error');
  assert.match(r1.message, /Async provider rejection/);
  assert.equal(r2.status, 'error');
  assert.equal(service.getCacheSize(), 0);

  // 2. Subsequent request after failure recovers and succeeds
  mode = 'ok';
  const recovered = await service.search('Bà Nà');
  assert.equal(calls, 2);
  assert.equal(recovered.status, 'ok');
  assert.equal(recovered.results[0].displayName, 'OK: Bà Nà');
  assert.equal(service.getCacheSize(), 1);

  // 3. Synchronous throw inside provider.search() resolves safely to error contract
  const syncService = createGeocodingService(syncThrowingProvider);
  const syncRes = await syncService.search('Hội An');
  assert.equal(syncRes.status, 'error');
  assert.match(syncRes.message, /Immediate throw before Promise/);
  assert.equal(syncService.getCacheSize(), 0);
});

test('local-first search bypasses proxy for heritage places and survives backend 503/network outages', async () => {
  const originalFetch = global.fetch;
  let proxyCalls = 0;

  global.fetch = async (url, options) => {
    proxyCalls += 1;
    assert.equal(options.credentials, 'omit');
    assert.ok(!('Authorization' in (options.headers || {})));
    if (String(url).includes('H%E1%BB%99i%20An')) {
      return { ok: false, status: 503, json: async () => ({ detail: 'Disabled' }) };
    }
    throw new TypeError('Failed to fetch http://internal-host');
  };

  try {
    const service = createLocalThenProxyGeocodingService(
      () => demoPlaces,
      'http://127.0.0.1:8000/api/places/search',
    );

    // 1. Local heritage match avoids external call completely
    const localHit = await service.search('Bảo tàng Điêu khắc Chăm');
    assert.equal(localHit.status, 'ok');
    assert.equal(localHit.results[0].placeId, 'cham');
    assert.equal(proxyCalls, 0);

    // 2. Backend 503 maps cleanly to Vietnamese message
    const unavailable = await service.search('Hội An');
    assert.equal(unavailable.status, 'error');
    assert.equal(unavailable.httpStatus, 503);
    assert.equal(
      unavailable.message,
      'Dịch vụ tìm kiếm địa điểm bên ngoài tạm thời chưa khả dụng.',
    );

    // 3. Network failure masks raw internal error and maps to Vietnamese network copy
    const netErr = await service.search('Bà Nà');
    assert.equal(netErr.status, 'error');
    assert.equal(netErr.errorKind, 'network');
    assert.equal(netErr.message, 'Không thể kết nối. Vui lòng kiểm tra mạng.');
    assert.equal(netErr.message.includes('internal-host'), false);

    // 4. Local-first heritage search continues working after backend failures
    const localAfterFailure = await service.search('Sơn Trà');
    assert.equal(localAfterFailure.status, 'ok');
    assert.equal(localAfterFailure.results[0].placeId, 'son-tra');
  } finally {
    global.fetch = originalFetch;
  }
});

test('proxy provider enforces max 5 results, preserves attribution, drops invalid items, and never creates fake heritage IDs', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'X-Geocoding-Attribution': '(c) OpenStreetMap contributors' }),
    json: async () => [
      {
        displayName: 'Bà Nà Hills 1',
        lat: 15.9977,
        lng: 107.9881,
        attribution: '© OpenStreetMap contributors',
      },
      { displayName: 'Bà Nà Hills 2', lat: 15.998, lng: 107.989 },
      { displayName: 'Invalid Bad Lat', lat: 120, lng: 108.0 },
      { displayName: 'Bà Nà Hills 3', lat: 15.999, lng: 107.99 },
      {
        displayName: 'Bà Nà Hills 4',
        lat: 16.0,
        lng: 107.991,
        attribution: '© OpenStreetMap contributors',
      },
      { displayName: 'Bà Nà Hills 5', lat: 16.001, lng: 107.992 },
      { displayName: 'Bà Nà Hills 6 (trimmed by limit 5)', lat: 16.002, lng: 107.993 },
    ],
  });

  try {
    const provider = createProxyGeocodingProvider('https://api.example.com/api/places/search');
    const res = await provider.search('Bà Nà Hills');
    assert.equal(res.status, 'ok');
    assert.equal(res.results.length, 5);
    assert.equal(res.results[0].placeId, undefined);
    assert.equal(res.results[1].attribution, '© OpenStreetMap contributors');
    assert.equal(isOsmAttribution(res.attribution), true);
  } finally {
    global.fetch = originalFetch;
  }
});

test('proxy provider maps timeout cleanly and parses Retry-After safely without timers', async () => {
  const originalFetch = global.fetch;
  global.fetch = (_url, options) =>
    new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('Aborted')));
    });

  try {
    const fastTimeoutProvider = createProxyGeocodingProvider(
      'https://api.example.com/api/places/search',
      { timeoutMs: 15 },
    );
    const timedOut = await fastTimeoutProvider.search('Cầu Vàng');
    assert.equal(timedOut.status, 'error');
    assert.equal(timedOut.errorKind, 'timeout');
    assert.equal(timedOut.message, 'Quá thời gian chờ phản hồi.');
  } finally {
    global.fetch = originalFetch;
  }

  assert.equal(parseRetryAfterSeconds('30'), 30);
  assert.equal(parseRetryAfterSeconds('60'), 60);
  assert.equal(parseRetryAfterSeconds('7200'), undefined);
  assert.equal(parseRetryAfterSeconds('999999'), undefined);
  assert.equal(parseRetryAfterSeconds('999999999999'), undefined);
  assert.equal(parseRetryAfterSeconds('-5'), undefined);
  assert.equal(parseRetryAfterSeconds('invalid-date'), undefined);
  const futureDate = new Date(100_000 + 25_000).toUTCString();
  assert.equal(parseRetryAfterSeconds(futureDate, 100_000), 25);
  assert.match(mapGeocodingHttpStatus(429, '60').message, /60 giây/);
  assert.equal(mapGeocodingHttpStatus(429, '7200').retryAfterSeconds, undefined);
  assert.match(mapGeocodingHttpStatus(429, '7200').message, /tạm ngưng dài hạn/);
  assert.equal(mapGeocodingHttpStatus(429, '7200').message.includes('3600'), false);
  assert.match(mapGeocodingHttpStatus(429, '999999999999').message, /tạm ngưng dài hạn/);
});

test('resolveGeocodingEndpoint stays opt-in, rejects public Nominatim, and detectPotentialPiiQuery guards obvious PII', async () => {
  assert.equal(resolveGeocodingEndpoint({}), null);
  assert.equal(resolveGeocodingEndpoint({ EXPO_PUBLIC_API_URL: 'https://api.example.com' }), null);
  assert.equal(
    resolveGeocodingEndpoint({
      EXPO_PUBLIC_API_URL: 'https://api.example.com/',
      EXPO_PUBLIC_GEOCODING_ENABLED: 'true',
    }),
    'https://api.example.com/api/places/search',
  );
  assert.equal(
    resolveGeocodingEndpoint({
      EXPO_PUBLIC_GEOCODING_URL: 'https://nominatim.openstreetmap.org/search',
    }),
    null,
  );
  assert.equal(
    resolveGeocodingEndpoint({
      EXPO_PUBLIC_GEOCODING_URL: 'http://127.0.0.1:8000/api/places/search',
    }),
    'http://127.0.0.1:8000/api/places/search',
  );

  // Privacy heuristic blocks emails/phones/tokens while allowing normal addresses
  assert.equal(detectPotentialPiiQuery('user@example.com'), true);
  assert.equal(detectPotentialPiiQuery('0905123456'), true);
  assert.equal(detectPotentialPiiQuery('Bearer eyJhbGciOiJIUzI1NiJ9.abc'), true);
  assert.equal(detectPotentialPiiQuery('02 đường 2 Tháng 9'), false);
  assert.equal(detectPotentialPiiQuery('Bà Nà Hills Đà Nẵng'), false);

  const piiBlocked = await createProxyGeocodingProvider(
    'http://127.0.0.1:8000/api/places/search',
  ).search('user@example.com');
  assert.equal(piiBlocked.status, 'blocked');
});

test('DEF-MAP-RT-01, stale sequence guard, & external card contract preserve MVVM & ID integrity', () => {
  const screenSource = fs.readFileSync(
    path.resolve(root, 'src/features/explore/screens/ExploreScreen.tsx'),
    'utf8',
  );
  const vmSource = fs.readFileSync(
    path.resolve(root, 'src/features/explore/viewmodels/useExploreViewModel.ts'),
    'utf8',
  );
  const nativeMapSource = fs.readFileSync(
    path.resolve(root, 'src/features/explore/components/InteractiveMap.native.tsx'),
    'utf8',
  );

  assert.ok(screenSource.includes('actionAccessibilityLabel="Bản đồ"'));
  assert.ok(screenSource.includes('actionAccessibilityLabel="Đặt lại góc nhìn"'));
  assert.ok(
    screenSource.includes(
      'Chỉ tìm kiếm tên địa điểm công cộng. Không nhập thông tin cá nhân hoặc dữ liệu bí mật.',
    ),
  );
  assert.match(
    screenSource,
    /selectedMapPin\.placeId\s*\?\s*\(\s*<Button[\s\S]*title="Xem chi tiết"/,
  );
  assert.ok(vmSource.includes('if (seq !== searchSeqRef.current) return;'));
  assert.ok(vmSource.includes('isSearchResult: true'));
  assert.ok(vmSource.includes('attribution: res.attribution'));
  assert.ok(nativeMapSource.includes("var fill = isSearch ? '#1D6FA5' : '#E05A2B';"));
});

test('Expo production env resolution reads EXPO_PUBLIC_* literals directly and enforces HTTPS outside local/test', () => {
  const serviceSource = fs.readFileSync(
    path.resolve(root, 'src/services/api/geocodingService.ts'),
    'utf8',
  );
  assert.ok(serviceSource.includes('process.env.EXPO_PUBLIC_GEOCODING_URL'));
  assert.ok(serviceSource.includes('process.env.EXPO_PUBLIC_GEOCODING_ENABLED'));
  assert.ok(serviceSource.includes('process.env.EXPO_PUBLIC_API_URL'));

  // Non-local remote http:// is rejected in non-DEV mode; HTTPS is accepted
  assert.equal(
    resolveGeocodingEndpoint({
      EXPO_PUBLIC_GEOCODING_URL: 'http://api.example.com/api/places/search',
    }),
    null,
  );
  assert.equal(
    resolveGeocodingEndpoint({
      EXPO_PUBLIC_API_URL: 'http://api.example.com',
      EXPO_PUBLIC_GEOCODING_ENABLED: 'true',
    }),
    null,
  );
  assert.equal(
    resolveGeocodingEndpoint({
      EXPO_PUBLIC_API_URL: 'https://danangacy-api.example.com',
      EXPO_PUBLIC_GEOCODING_ENABLED: 'true',
    }),
    'https://danangacy-api.example.com/api/places/search',
  );

  // Default call (omitting env arg) reads process.env.* literals
  const prevUrl = process.env.EXPO_PUBLIC_GEOCODING_URL;
  const prevEnabled = process.env.EXPO_PUBLIC_GEOCODING_ENABLED;
  const prevApi = process.env.EXPO_PUBLIC_API_URL;
  try {
    delete process.env.EXPO_PUBLIC_GEOCODING_URL;
    process.env.EXPO_PUBLIC_GEOCODING_ENABLED = 'false';
    process.env.EXPO_PUBLIC_API_URL = 'https://danangacy-api.example.com';
    assert.equal(resolveGeocodingEndpoint(), null);

    process.env.EXPO_PUBLIC_GEOCODING_ENABLED = 'true';
    assert.equal(resolveGeocodingEndpoint(), 'https://danangacy-api.example.com/api/places/search');
  } finally {
    if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_GEOCODING_URL;
    else process.env.EXPO_PUBLIC_GEOCODING_URL = prevUrl;
    if (prevEnabled === undefined) delete process.env.EXPO_PUBLIC_GEOCODING_ENABLED;
    else process.env.EXPO_PUBLIC_GEOCODING_ENABLED = prevEnabled;
    if (prevApi === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = prevApi;
  }
});
