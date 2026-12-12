import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type {
  ShouldStartLoadRequest,
  WebViewHttpErrorEvent,
} from 'react-native-webview/lib/WebViewTypes';
import { Button, Label } from '../../../shared/components';
import { colors } from '../../../theme';
import {
  MAP_BOOTSTRAP_ORIGIN,
  classifyWebViewHttpError,
  isAllowedAttributionExternalUrl,
  isAllowedMapNavigationUrl,
  isValidLatLng,
  parseAndValidateMapMessage,
  sanitizeMapCenter,
} from '../utils/mapHelpers';
import type { InteractiveMapProps } from './InteractiveMap.types';

const LEAFLET_VERSION = '1.9.4';
const LEAFLET_CSS_SRI = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
const LEAFLET_JS_SRI = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
const APP_USER_AGENT = 'DANANGACY-Mobile/1.0 (+https://github.com/couhPcogN/DANANGACY)';
const MAP_READY_TIMEOUT_MS = 12000;

function buildLeafletHtml(initialLat: number, initialLng: number, initialZoom: number): string {
  const safeCenter = sanitizeMapCenter(initialLat, initialLng, initialZoom);
  // Leaflet 1.9.4 (BSD-2-Clause License) + OpenStreetMap contributors attribution.
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css" integrity="${LEAFLET_CSS_SRI}" crossorigin="anonymous" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #f3f1ed; }
    .leaflet-control-attribution { font-size: 10px; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js" integrity="${LEAFLET_JS_SRI}" crossorigin="anonymous"></script>
  <script>
    (function () {
      function post(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }
      if (typeof L === 'undefined') {
        post({ type: 'MAP_ERROR', message: 'Không thể tải thư viện bản đồ Leaflet.' });
        return;
      }
      var map = L.map('map', { zoomControl: true }).setView([${safeCenter.lat}, ${safeCenter.lng}], ${safeCenter.zoom});
      var tileErrors = 0;
      var tiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Source: Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      });
      tiles.on('tileerror', function () {
        tileErrors += 1;
        if (tileErrors === 1) {
          post({ type: 'TILE_ERROR', message: 'Không thể tải ô bản đồ. Kiểm tra kết nối mạng.' });
        }
      });
      tiles.addTo(map);

      var layerGroup = L.layerGroup().addTo(map);
      var lastFocusedId = null;

      window.__danangacyUpdateMap = function (markers, selectedId) {
        layerGroup.clearLayers();
        if (!Array.isArray(markers)) return;
        for (var i = 0; i < markers.length; i++) {
          (function (m) {
            if (typeof m.lat !== 'number' || typeof m.lng !== 'number' || !isFinite(m.lat) || !isFinite(m.lng)) return;
            var isSearch = Boolean(m.isSearchResult);
            var isSelected = m.id === selectedId;
            var fill = isSearch ? '#1D6FA5' : '#E05A2B';
            var marker = L.circleMarker([m.lat, m.lng], {
              radius: isSelected ? 10 : 8,
              color: '#FFFFFF',
              weight: isSelected ? 3 : 2,
              fillColor: fill,
              fillOpacity: 0.95
            }).addTo(layerGroup);

            var tip = document.createElement('span');
            tip.textContent = String(m.title || '');
            marker.bindTooltip(tip, { direction: 'top', offset: [0, -8] });

            marker.on('click', function () {
              post({ type: 'SELECT_PIN', id: m.id });
            });
            if (isSelected && selectedId !== lastFocusedId) {
              lastFocusedId = selectedId;
              map.flyTo([m.lat, m.lng], Math.max(map.getZoom(), 14), { duration: 0.45 });
            }
          })(markers[i]);
        }
        if (selectedId === null) {
          lastFocusedId = null;
        }
      };

      window.__danangacyResetCamera = function (lat, lng, zoom) {
        if (!isFinite(lat) || !isFinite(lng) || !isFinite(zoom)) return;
        lastFocusedId = null;
        map.flyTo([lat, lng], zoom, { duration: 0.45 });
      };

      post({ type: 'MAP_READY' });
    })();
  </script>
</body>
</html>`;
}

export function InteractiveMap({
  markers,
  selectedPin,
  defaultCenter,
  resetTrigger,
  onSelectPin,
}: InteractiveMapProps) {
  const webViewRef = useRef<{ injectJavaScript: (script: string) => void } | null>(null);
  const sessionIdRef = useRef(0);
  const [mapReady, setMapReady] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [fatalError, setFatalError] = useState<{
    kind: 'html' | 'leaflet';
    message: string;
  } | null>(null);
  const [tileErrorMessage, setTileErrorMessage] = useState<string | null>(null);

  const safeCenter = useMemo(
    () => sanitizeMapCenter(defaultCenter.lat, defaultCenter.lng, defaultCenter.zoom),
    [defaultCenter.lat, defaultCenter.lng, defaultCenter.zoom],
  );

  const validMarkers = useMemo(() => markers.filter((m) => isValidLatLng(m.lat, m.lng)), [markers]);

  const allowedPinIds = useMemo(() => new Set(validMarkers.map((m) => m.id)), [validMarkers]);

  const source = useMemo(
    () => ({
      html: buildLeafletHtml(safeCenter.lat, safeCenter.lng, safeCenter.zoom),
      baseUrl: MAP_BOOTSTRAP_ORIGIN,
    }),
    // Never remount WebView when markers/selectedPin change; only on explicit retry.
    [reloadKey],
  );

  // Watchdog timeout for MAP_READY handshake (F07)
  useEffect(() => {
    if (mapReady || fatalError) return;
    const currentSession = sessionIdRef.current;
    const watchdog = setTimeout(() => {
      if (sessionIdRef.current !== currentSession) return;
      setFatalError({
        kind: 'leaflet',
        message: 'Bản đồ phản hồi quá chậm (hết thời gian chờ khởi tạo). Vui lòng thử lại.',
      });
    }, MAP_READY_TIMEOUT_MS);

    return () => {
      clearTimeout(watchdog);
    };
  }, [mapReady, fatalError, reloadKey]);

  useEffect(() => {
    if (!mapReady || !webViewRef.current) return;
    const payload = JSON.stringify(validMarkers);
    const selectedId = JSON.stringify(selectedPin?.id ?? null);
    webViewRef.current.injectJavaScript(
      `window.__danangacyUpdateMap && window.__danangacyUpdateMap(${payload}, ${selectedId}); true;`,
    );
  }, [mapReady, validMarkers, selectedPin?.id]);

  useEffect(() => {
    if (!mapReady || resetTrigger === 0 || selectedPin !== null || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(
      `window.__danangacyResetCamera && window.__danangacyResetCamera(${safeCenter.lat}, ${safeCenter.lng}, ${safeCenter.zoom}); true;`,
    );
  }, [mapReady, resetTrigger, selectedPin, safeCenter.lat, safeCenter.lng, safeCenter.zoom]);

  const handleMessage = (event: WebViewMessageEvent) => {
    const activeSession = sessionIdRef.current;
    const msg = parseAndValidateMapMessage(event.nativeEvent.data, allowedPinIds);
    if (!msg || sessionIdRef.current !== activeSession) return;

    if (msg.type === 'MAP_READY') {
      setMapReady(true);
      setFatalError(null);
      setTileErrorMessage(null);
      return;
    }
    if (msg.type === 'SELECT_PIN') {
      onSelectPin(msg.id);
      return;
    }
    if (msg.type === 'MAP_ERROR') {
      setFatalError({ kind: 'leaflet', message: msg.message });
      return;
    }
    if (msg.type === 'TILE_ERROR') {
      setTileErrorMessage(msg.message);
    }
  };

  const handleRetry = () => {
    sessionIdRef.current += 1;
    setMapReady(false);
    setFatalError(null);
    setTileErrorMessage(null);
    setReloadKey((k) => k + 1);
  };

  const handleShouldStartLoad = (req: ShouldStartLoadRequest): boolean => {
    if (isAllowedMapNavigationUrl(req.url)) {
      return true;
    }
    if (isAllowedAttributionExternalUrl(req.url)) {
      Linking.openURL(req.url).catch(() => {});
    }
    return false;
  };

  return (
    <View style={styles.container}>
      {fatalError ? (
        <View style={styles.errorBox}>
          <Label weight="bold" color={colors.error} style={{ textAlign: 'center' }}>
            {fatalError.kind === 'html' ? 'Lỗi tải khung bản đồ' : 'Lỗi khởi tạo Leaflet'}
          </Label>
          <Label size={12} color={colors.muted} style={{ textAlign: 'center', marginTop: 6 }}>
            {fatalError.message}
          </Label>
          <Button
            title="Thử lại"
            kind="secondary"
            onPress={handleRetry}
            style={{ marginTop: 12, minHeight: 40 }}
          />
        </View>
      ) : (
        <WebView
          key={reloadKey}
          ref={webViewRef as never}
          source={source}
          style={styles.webview}
          userAgent={APP_USER_AGENT}
          cacheEnabled
          javaScriptEnabled
          originWhitelist={['about:blank', 'about:srcdoc', MAP_BOOTSTRAP_ORIGIN]}
          onShouldStartLoadWithRequest={handleShouldStartLoad}
          onMessage={handleMessage}
          onError={() =>
            setFatalError({
              kind: 'html',
              message: 'Không thể tải nội dung WebView bản đồ.',
            })
          }
          onHttpError={(e: WebViewHttpErrorEvent): void => {
            const classified = classifyWebViewHttpError(
              e.nativeEvent.url,
              e.nativeEvent.statusCode,
            );
            if (classified.kind === 'tile') {
              setTileErrorMessage(classified.message);
              return;
            }
            setFatalError({ kind: classified.kind, message: classified.message });
          }}
        />
      )}

      {!mapReady && !fatalError ? (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <Label size={12} color={colors.muted}>
            Đang tải bản đồ OpenStreetMap...
          </Label>
        </View>
      ) : null}

      {tileErrorMessage && !fatalError ? (
        <View style={styles.tileBanner}>
          <Label size={11} color={colors.error} style={{ flex: 1 }}>
            {tileErrorMessage}
          </Label>
          <Button
            title="Thử lại"
            kind="outline"
            onPress={handleRetry}
            style={{ minHeight: 32, paddingHorizontal: 10 }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 340,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: colors.subtle,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 12,
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(248, 246, 242, 0.85)',
  },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  tileBanner: {
    position: 'absolute',
    left: 8,
    right: 8,
    top: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
