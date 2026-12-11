export type ValidatedMapMessage =
  | { type: 'MAP_READY' }
  | { type: 'SELECT_PIN'; id: string }
  | { type: 'TILE_ERROR'; message: string }
  | { type: 'MAP_ERROR'; message: string };

export type ClassifiedHttpError = {
  kind: 'html' | 'leaflet' | 'tile';
  message: string;
};

export const MAP_BOOTSTRAP_ORIGIN = 'https://danangacy.app';
const ALLOWED_EXTERNAL_LINK_HOSTS = new Set([
  'openstreetmap.org',
  'www.openstreetmap.org',
  'leafletjs.com',
]);

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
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

export function isValidZoom(zoom: unknown): boolean {
  return typeof zoom === 'number' && Number.isFinite(zoom) && zoom >= 1 && zoom <= 20;
}

export function sanitizeMapCenter(
  lat: unknown,
  lng: unknown,
  zoom: unknown,
  fallback = { lat: 16.06, lng: 108.225, zoom: 12 },
): { lat: number; lng: number; zoom: number } {
  return {
    lat: isValidLatLng(lat, lng) ? (lat as number) : fallback.lat,
    lng: isValidLatLng(lat, lng) ? (lng as number) : fallback.lng,
    zoom: isValidZoom(zoom) ? (zoom as number) : fallback.zoom,
  };
}

export function buildGoogleMapsDirectionsUrl(lat: number, lng: number): string {
  if (!isValidLatLng(lat, lng)) {
    throw new Error('Tọa độ không hợp lệ để mở chỉ đường.');
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function isAllowedMapNavigationUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed === 'about:blank' || trimmed === 'about:srcdoc') {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      parsed.origin === MAP_BOOTSTRAP_ORIGIN &&
      (parsed.pathname === '/' || parsed.pathname === '') &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export function isAllowedAttributionExternalUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' && ALLOWED_EXTERNAL_LINK_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export function classifyWebViewHttpError(url: string, statusCode: number): ClassifiedHttpError {
  let hostname = '';
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    hostname = '';
  }

  if (
    hostname === 'tile.openstreetmap.org' ||
    hostname.endsWith('.tile.openstreetmap.org') ||
    hostname.endsWith('.basemaps.cartocdn.com') ||
    hostname === 'server.arcgisonline.com'
  ) {
    const rateNote =
      statusCode === 403 || statusCode === 429
        ? ' (máy chủ tile đang giới hạn truy cập, không tự động thử lại)'
        : '';
    return {
      kind: 'tile',
      message: `Lỗi tải ô bản đồ (HTTP ${statusCode})${rateNote}.`,
    };
  }

  if (hostname === 'unpkg.com') {
    return {
      kind: 'leaflet',
      message: `Không thể tải thư viện bản đồ Leaflet (HTTP ${statusCode}).`,
    };
  }

  return {
    kind: 'html',
    message: `Lỗi HTTP ${statusCode} khi tải bản đồ.`,
  };
}

export function parseAndValidateMapMessage(
  rawData: unknown,
  allowedPinIds: ReadonlySet<string>,
): ValidatedMapMessage | null {
  if (typeof rawData !== 'string' || !rawData.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;

  if (obj.type === 'MAP_READY') {
    return { type: 'MAP_READY' };
  }
  if (obj.type === 'SELECT_PIN') {
    if (typeof obj.id !== 'string' || !allowedPinIds.has(obj.id)) {
      return null;
    }
    return { type: 'SELECT_PIN', id: obj.id };
  }
  if (obj.type === 'TILE_ERROR' || obj.type === 'MAP_ERROR') {
    const message =
      typeof obj.message === 'string' && obj.message.trim()
        ? obj.message.trim().slice(0, 200)
        : 'Không thể tải dữ liệu bản đồ.';
    return { type: obj.type, message };
  }
  return null;
}
