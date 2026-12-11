export type GeocodeResult = {
  displayName: string;
  lat: number;
  lng: number;
  placeId?: string;
  attribution?: string;
};

export type GeocodingSearchStatus = 'ok' | 'empty' | 'blocked' | 'error';

export type GeocodingErrorKind = 'aborted' | 'timeout' | 'http' | 'network' | 'contract';

export type GeocodingSearchResponse = {
  status: GeocodingSearchStatus;
  results: GeocodeResult[];
  message?: string;
  httpStatus?: number;
  retryAfterSeconds?: number;
  attribution?: string;
  errorKind?: GeocodingErrorKind;
};

export interface GeocodingProvider {
  readonly id: string;
  search(query: string, signal?: AbortSignal): Promise<GeocodingSearchResponse>;
}

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_MAX_CACHE_ENTRIES = 50;
const DEFAULT_RESULTS_LIMIT = 5;
const MAX_SAFE_RETRY_AFTER_SECONDS = 3600;
const OSM_COPYRIGHT_TEXT = '© OpenStreetMap contributors';

const FORBIDDEN_DIRECT_HOSTS = new Set(['nominatim.openstreetmap.org']);
const LOCAL_HTTP_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '10.0.2.2']);

function isDevRuntime(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ === true;
}

function validateProxyEndpointUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const hostname = parsed.hostname.toLowerCase();
    if (
      !hostname ||
      FORBIDDEN_DIRECT_HOSTS.has(hostname) ||
      hostname.endsWith('.nominatim.openstreetmap.org')
    ) {
      return null;
    }
    if (parsed.protocol === 'http:' && !LOCAL_HTTP_HOSTS.has(hostname) && !isDevRuntime()) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function readDefaultExpoGeocodingEnv(): Record<string, string | undefined> {
  // Access EXPO_PUBLIC_* literals directly on process.env so babel-preset-expo inlines them in production builds.
  return {
    EXPO_PUBLIC_GEOCODING_URL: process.env.EXPO_PUBLIC_GEOCODING_URL,
    EXPO_PUBLIC_GEOCODING_ENABLED: process.env.EXPO_PUBLIC_GEOCODING_ENABLED,
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
  };
}

/**
 * Resolve build-time geocoding endpoint safely (strictly opt-in; never calls public Nominatim
 * directly and never falls back to hardcoded personal LAN/production URLs).
 */
export function resolveGeocodingEndpoint(env?: Record<string, string | undefined>): string | null {
  const source = env ?? readDefaultExpoGeocodingEnv();
  const explicitUrl = (source.EXPO_PUBLIC_GEOCODING_URL || '').trim();
  if (explicitUrl) {
    return validateProxyEndpointUrl(explicitUrl);
  }
  const optInEnabled = (source.EXPO_PUBLIC_GEOCODING_ENABLED || '').trim().toLowerCase() === 'true';
  const apiUrl = (source.EXPO_PUBLIC_API_URL || '').trim();
  if (optInEnabled && apiUrl) {
    const base = apiUrl.replace(/\/+$/, '');
    return validateProxyEndpointUrl(`${base}/api/places/search`);
  }
  return null;
}

/**
 * Lightweight client-side heuristic to discourage submitting obvious PII or secrets.
 * Note: UI warnings and regex heuristics reduce accidental leaks but cannot guarantee PII-free text.
 */
export function detectPotentialPiiQuery(query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return false;
  // Email addresses
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(trimmed)) return true;
  // Tokens / API key prefixes
  if (
    /\b(?:Bearer\s+[A-Za-z0-9._-]+|AIza[0-9A-Za-z_-]{10,}|sk-[A-Za-z0-9]{10,}|eyJ[A-Za-z0-9_-]{8,}\.)/i.test(
      trimmed,
    )
  ) {
    return true;
  }
  // Phone numbers (VN +84 / 0xxx with optional separators) or 9-12+ digit ID/CCCD sequences
  if (/(?:^|[^\d])(?:\+84|0)(?:[\s.-]*\d){8,10}(?:$|[^\d])/.test(trimmed)) return true;
  if (/(?:^|[^\d])\d{9,15}(?:$|[^\d])/.test(trimmed)) return true;
  return false;
}

/**
 * Parse RFC 9110 Retry-After (integer delay-seconds or HTTP-date) without clamping
 * downward to a shorter duration than the backend requested.
 */
export function parseRetryAfterSeconds(
  rawHeader: string | null | undefined,
  nowMs: number = Date.now(),
): number | undefined {
  if (typeof rawHeader !== 'string') return undefined;
  const trimmed = rawHeader.trim();
  if (!trimmed) return undefined;

  if (/^\d+$/.test(trimmed)) {
    if (trimmed.length > 9) return undefined;
    const seconds = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > MAX_SAFE_RETRY_AFTER_SECONDS) {
      return undefined;
    }
    return seconds;
  }

  const parsedDateMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedDateMs)) return undefined;
  const deltaSeconds = Math.ceil((parsedDateMs - nowMs) / 1000);
  if (
    !Number.isFinite(deltaSeconds) ||
    deltaSeconds <= 0 ||
    deltaSeconds > MAX_SAFE_RETRY_AFTER_SECONDS
  ) {
    return undefined;
  }
  return deltaSeconds;
}

function isLongCooldownRetryAfter(
  rawHeader: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (typeof rawHeader !== 'string') return false;
  const trimmed = rawHeader.trim();
  if (!trimmed) return false;
  if (/^\d+$/.test(trimmed)) {
    return trimmed.length > 9 || Number.parseInt(trimmed, 10) > MAX_SAFE_RETRY_AFTER_SECONDS;
  }
  const parsedDateMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedDateMs)) return false;
  const deltaSeconds = Math.ceil((parsedDateMs - nowMs) / 1000);
  return Number.isFinite(deltaSeconds) && deltaSeconds > MAX_SAFE_RETRY_AFTER_SECONDS;
}

export function mapGeocodingHttpStatus(
  status: number,
  retryAfterHeader?: string | null,
  nowMs: number = Date.now(),
): { message: string; retryAfterSeconds?: number } {
  switch (status) {
    case 400:
      return { message: 'Từ khóa tìm kiếm không hợp lệ.' };
    case 429: {
      const retryAfterSeconds = parseRetryAfterSeconds(retryAfterHeader, nowMs);
      if (retryAfterSeconds) {
        return {
          message: `Hệ thống đang bận hoặc giới hạn lượt tìm kiếm. Vui lòng thử lại sau (thử lại sau khoảng ${retryAfterSeconds} giây).`,
          retryAfterSeconds,
        };
      }
      if (isLongCooldownRetryAfter(retryAfterHeader, nowMs)) {
        return {
          message:
            'Hệ thống đang bận hoặc giới hạn lượt tìm kiếm. Dịch vụ cần tạm ngưng dài hạn, vui lòng thử lại sau.',
        };
      }
      return {
        message: 'Hệ thống đang bận hoặc giới hạn lượt tìm kiếm. Vui lòng thử lại sau.',
      };
    }
    case 502:
      return { message: 'Dịch vụ tìm kiếm địa điểm gặp lỗi.' };
    case 503:
      return { message: 'Dịch vụ tìm kiếm địa điểm bên ngoài tạm thời chưa khả dụng.' };
    case 504:
      return { message: 'Quá thời gian chờ phản hồi.' };
    default:
      return { message: 'Dịch vụ tìm kiếm địa điểm tạm thời gặp sự cố.' };
  }
}

export function normalizeAttributionText(rawAttribution: unknown): string | undefined {
  if (typeof rawAttribution !== 'string') return undefined;
  const trimmed = rawAttribution.trim();
  if (!trimmed) return undefined;
  return trimmed.replace(/^\(c\)\s*/i, '© ');
}

export function isOsmAttribution(attribution?: string): boolean {
  return typeof attribution === 'string' && attribution.toLowerCase().includes('openstreetmap');
}

function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

function normalizeSearchableText(text: string): string {
  return normalizeQuery(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function parseFiniteNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Local provider searching only verified in-app heritage places (0 network requests).
 */
export function createLocalHeritageProvider(
  getPlaces: () => { id: string; name: string; address: string; lat: number; lng: number }[],
): GeocodingProvider {
  return {
    id: 'local-heritage',
    async search(query: string): Promise<GeocodingSearchResponse> {
      const normalized = normalizeSearchableText(query);
      if (!normalized) {
        return { status: 'empty', results: [] };
      }
      if (detectPotentialPiiQuery(query)) {
        return {
          status: 'blocked',
          results: [],
          message:
            'Không tìm kiếm nội dung có dấu hiệu chứa thông tin cá nhân hoặc dữ liệu bí mật.',
        };
      }
      const matches = getPlaces()
        .filter(
          (p) =>
            normalizeSearchableText(p.name).includes(normalized) ||
            normalizeSearchableText(p.address).includes(normalized),
        )
        .map((p) => ({
          displayName: `${p.name} — ${p.address}`,
          lat: p.lat,
          lng: p.lng,
          placeId: p.id,
        }));
      return matches.length > 0
        ? { status: 'ok', results: matches }
        : {
            status: 'blocked',
            results: [],
            message:
              'Tìm kiếm địa điểm ngoài danh mục di sản đang tạm khóa (chưa cấu hình backend proxy tuân thủ chính sách OSM Nominatim).',
          };
    },
  };
}

/**
 * Build-time configurable endpoint provider for backend GET /api/places/search?q=...&limit=5.
 * Never sends user PII, auth tokens, cookies, or GPS coordinates.
 */
export function createProxyGeocodingProvider(
  endpointUrl: string,
  options: { timeoutMs?: number } = {},
): GeocodingProvider {
  const safeEndpoint = validateProxyEndpointUrl(endpointUrl);
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;

  return {
    id: 'configured-proxy',
    async search(query: string, signal?: AbortSignal): Promise<GeocodingSearchResponse> {
      const clean = query.trim().replace(/\s+/g, ' ');
      if (!clean) return { status: 'empty', results: [] };
      if (!safeEndpoint) {
        return {
          status: 'blocked',
          results: [],
          message:
            'Cấu hình endpoint tìm kiếm địa điểm không hợp lệ hoặc bị từ chối theo chính sách.',
        };
      }
      if (detectPotentialPiiQuery(clean)) {
        return {
          status: 'blocked',
          results: [],
          message:
            'Không tìm kiếm nội dung có dấu hiệu chứa thông tin cá nhân hoặc dữ liệu bí mật.',
        };
      }
      if (signal?.aborted) {
        return {
          status: 'error',
          results: [],
          errorKind: 'aborted',
          message: 'Yêu cầu tìm kiếm đã bị hủy.',
        };
      }

      const separator = safeEndpoint.includes('?') ? '&' : '?';
      const hasLimit = /[?&]limit=/.test(safeEndpoint);
      const limitSuffix = hasLimit ? '' : `&limit=${DEFAULT_RESULTS_LIMIT}`;
      const url = `${safeEndpoint}${separator}q=${encodeURIComponent(clean)}${limitSuffix}`;

      const controller = new AbortController();
      let timedOut = false;
      const onExternalAbort = () => controller.abort();
      if (signal) {
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'omit',
          signal: controller.signal,
        });
        if (!res.ok) {
          const retryAfterRaw = res.headers?.get?.('Retry-After') ?? null;
          const mapped = mapGeocodingHttpStatus(res.status, retryAfterRaw);
          return {
            status: 'error',
            results: [],
            httpStatus: res.status,
            retryAfterSeconds: mapped.retryAfterSeconds,
            errorKind: 'http',
            message: mapped.message,
          };
        }

        let raw: unknown;
        try {
          raw = await res.json();
        } catch {
          return {
            status: 'error',
            results: [],
            errorKind: 'contract',
            message: 'Dữ liệu phản hồi từ dịch vụ tìm kiếm không đúng định dạng.',
          };
        }

        if (!Array.isArray(raw)) {
          return {
            status: 'error',
            results: [],
            errorKind: 'contract',
            message: 'Dữ liệu phản hồi từ dịch vụ tìm kiếm không đúng định dạng.',
          };
        }

        const headerAttribution = normalizeAttributionText(
          res.headers?.get?.('X-Geocoding-Attribution'),
        );

        const results: GeocodeResult[] = raw
          .map((item): GeocodeResult | null => {
            if (typeof item !== 'object' || item === null || Array.isArray(item)) return null;
            const rec = item as Record<string, unknown>;
            const lat = parseFiniteNumber(rec.lat);
            const lng = parseFiniteNumber(rec.lng ?? rec.lon);
            const name = rec.displayName ?? rec.display_name ?? rec.name;
            if (typeof name !== 'string' || !name.trim() || !isValidCoordinate(lat, lng)) {
              return null;
            }
            const attribution =
              normalizeAttributionText(rec.attribution) ?? headerAttribution ?? OSM_COPYRIGHT_TEXT;
            return {
              displayName: name.trim(),
              lat: lat as number,
              lng: lng as number,
              attribution,
            };
          })
          .filter((item): item is GeocodeResult => item !== null)
          .slice(0, DEFAULT_RESULTS_LIMIT);

        if (results.length > 0) {
          return {
            status: 'ok',
            results,
            attribution: results[0].attribution ?? headerAttribution ?? OSM_COPYRIGHT_TEXT,
          };
        }
        if (raw.length > 0) {
          return {
            status: 'empty',
            results: [],
            message: 'Không có tọa độ địa điểm hợp lệ trong kết quả trả về.',
          };
        }
        return {
          status: 'empty',
          results: [],
          message: 'Không tìm thấy địa điểm phù hợp.',
        };
      } catch {
        if (controller.signal.aborted) {
          if (timedOut && !signal?.aborted) {
            return {
              status: 'error',
              results: [],
              errorKind: 'timeout',
              message: 'Quá thời gian chờ phản hồi.',
            };
          }
          return {
            status: 'error',
            results: [],
            errorKind: 'aborted',
            message: 'Yêu cầu tìm kiếm đã bị hủy.',
          };
        }
        return {
          status: 'error',
          results: [],
          errorKind: 'network',
          message: 'Không thể kết nối. Vui lòng kiểm tra mạng.',
        };
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

export type GeocodingServiceOptions = {
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
};

type InFlightEntry = {
  upstreamController: AbortController;
  activeWaiters: number;
  promise: Promise<GeocodingSearchResponse>;
};

/**
 * Orchestrates TTL+LRU caching, in-flight deduplication, and per-caller cancellation.
 * Aborting one caller does NOT cancel another concurrent caller; upstream is aborted
 * only when all waiters abort. Never caches error/empty/blocked responses.
 */
export function createGeocodingService(
  provider: GeocodingProvider,
  options: GeocodingServiceOptions = {},
) {
  const ttlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS;
  const maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_MAX_CACHE_ENTRIES);
  const now = options.now ?? Date.now;
  const cache = new Map<string, { response: GeocodingSearchResponse; expiresAt: number }>();
  const inFlight = new Map<string, InFlightEntry>();

  function pruneExpired(currentTime: number) {
    for (const [k, entry] of cache) {
      if (currentTime >= entry.expiresAt) {
        cache.delete(k);
      }
    }
  }

  function setBoundedCache(key: string, response: GeocodingSearchResponse, currentTime: number) {
    pruneExpired(currentTime);
    if (cache.has(key)) {
      cache.delete(key);
    }
    while (cache.size >= maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
    cache.set(key, { response, expiresAt: currentTime + ttlMs });
  }

  return {
    providerId: provider.id,
    getCacheSize: () => cache.size,
    async search(query: string, signal?: AbortSignal): Promise<GeocodingSearchResponse> {
      const key = normalizeQuery(query);
      if (!key) return { status: 'empty', results: [] };
      if (signal?.aborted) {
        return {
          status: 'error',
          results: [],
          errorKind: 'aborted',
          message: 'Yêu cầu tìm kiếm đã bị hủy.',
        };
      }

      const currentTime = now();
      const cached = cache.get(key);
      if (cached) {
        if (currentTime < cached.expiresAt) {
          return cached.response;
        }
        cache.delete(key);
      }

      let entry = inFlight.get(key);
      if (!entry) {
        const upstreamController = new AbortController();
        const promise = Promise.resolve()
          .then(() => provider.search(query, upstreamController.signal))
          .then((res) => {
            if (res.status === 'ok') {
              setBoundedCache(key, res, now());
            }
            return res;
          })
          .catch(
            (err: unknown): GeocodingSearchResponse => ({
              status: 'error',
              results: [],
              message:
                err instanceof Error && err.message
                  ? err.message
                  : 'Không thể kết nối dịch vụ tìm kiếm địa điểm.',
            }),
          )
          .finally(() => {
            if (inFlight.get(key)?.promise === promise) {
              inFlight.delete(key);
            }
          });
        entry = { upstreamController, activeWaiters: 0, promise };
        inFlight.set(key, entry);
      }

      entry.activeWaiters += 1;
      const currentEntry = entry;

      return new Promise<GeocodingSearchResponse>((resolve) => {
        let settled = false;
        const onCallerAbort = () => {
          if (settled) return;
          settled = true;
          currentEntry.activeWaiters = Math.max(0, currentEntry.activeWaiters - 1);
          if (currentEntry.activeWaiters === 0) {
            currentEntry.upstreamController.abort();
            if (inFlight.get(key) === currentEntry) {
              inFlight.delete(key);
            }
          }
          resolve({
            status: 'error',
            results: [],
            errorKind: 'aborted',
            message: 'Yêu cầu tìm kiếm đã bị hủy.',
          });
        };

        if (signal) {
          signal.addEventListener('abort', onCallerAbort, { once: true });
        }

        currentEntry.promise.then((res) => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', onCallerAbort);
          currentEntry.activeWaiters = Math.max(0, currentEntry.activeWaiters - 1);
          resolve(res);
        });
      });
    },
    clearCache() {
      cache.clear();
      for (const entry of inFlight.values()) {
        entry.upstreamController.abort();
      }
      inFlight.clear();
    },
  };
}

export function createLocalThenProxyGeocodingService(
  getPlaces: () => { id: string; name: string; address: string; lat: number; lng: number }[],
  endpointUrl: string | null,
  options: GeocodingServiceOptions = {},
) {
  const localProvider = createLocalHeritageProvider(getPlaces);
  if (!endpointUrl) {
    // Public Nominatim is intentionally NOT enabled directly on client (app-wide 1 req/s policy).
    return createGeocodingService(localProvider, options);
  }
  const proxyProvider = createProxyGeocodingProvider(endpointUrl);
  return createGeocodingService(
    {
      id: 'local-then-proxy',
      async search(query: string, signal?: AbortSignal): Promise<GeocodingSearchResponse> {
        const localRes = await localProvider.search(query, signal);
        if (localRes.status === 'ok' || localRes.status === 'empty') return localRes;
        if (detectPotentialPiiQuery(query)) return localRes;
        return proxyProvider.search(query, signal);
      },
    },
    options,
  );
}

let sharedGeocodingService: ReturnType<typeof createGeocodingService> | null = null;
let sharedProviderKey: string | null = null;

export function getDefaultGeocodingService(
  getPlaces: () => { id: string; name: string; address: string; lat: number; lng: number }[],
) {
  const endpointUrl = resolveGeocodingEndpoint();
  const providerKey = endpointUrl || 'local-heritage';
  if (sharedGeocodingService && sharedProviderKey === providerKey) {
    return sharedGeocodingService;
  }

  sharedGeocodingService = createLocalThenProxyGeocodingService(getPlaces, endpointUrl);
  sharedProviderKey = providerKey;
  return sharedGeocodingService;
}
