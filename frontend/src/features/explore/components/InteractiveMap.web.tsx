import { createElement } from 'react';
import { ScrollView, View } from 'react-native';
import { Label, Pill } from '../../../shared/components';
import { colors } from '../../../theme';
import { isValidLatLng, sanitizeMapCenter } from '../utils/mapHelpers';
import type { InteractiveMapProps } from './InteractiveMap.types';

export function InteractiveMap({
  markers,
  selectedPin,
  defaultCenter,
  resetTrigger,
  onSelectPin,
}: InteractiveMapProps) {
  const safeCenter = sanitizeMapCenter(defaultCenter.lat, defaultCenter.lng, defaultCenter.zoom);
  const validMarkers = markers.filter((m) => isValidLatLng(m.lat, m.lng));
  const hasSelected = selectedPin !== null && isValidLatLng(selectedPin.lat, selectedPin.lng);

  const focusLat = hasSelected ? selectedPin.lat : safeCenter.lat;
  const focusLng = hasSelected ? selectedPin.lng : safeCenter.lng;
  const focusTitle = hasSelected ? selectedPin.title : 'Đà Nẵng';

  const delta = hasSelected ? 0.015 : 0.045;
  const bbox = `${focusLng - delta},${focusLat - delta},${focusLng + delta},${focusLat + delta}`;
  const markerQuery = hasSelected ? `&marker=${focusLat},${focusLng}` : '';
  const embedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
    bbox,
  )}&layer=mapnik${markerQuery}`;

  return (
    <View
      style={{
        borderRadius: 16,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.subtle,
        marginBottom: 12,
      }}
    >
      <View style={{ height: 280, width: '100%' }}>
        {createElement('iframe', {
          key: hasSelected ? selectedPin.id : `overview-${resetTrigger}`,
          title: `OpenStreetMap - ${focusTitle}`,
          src: embedUrl,
          style: { border: 0, width: '100%', height: '100%' },
          loading: 'lazy',
        })}
      </View>
      <View style={{ padding: 10, backgroundColor: colors.white }}>
        <Label size={11} color={colors.muted} style={{ marginBottom: 4 }}>
          Bản đồ Web (chế độ dự phòng OpenStreetMap embed) · © OpenStreetMap contributors
        </Label>
        <Label size={11} color={colors.muted} style={{ marginBottom: 6 }}>
          Nếu khung bản đồ chưa tải được do kết nối mạng, bạn vẫn có thể chọn địa điểm và dùng Chỉ
          đường bên dưới.
        </Label>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {validMarkers.map((m) => (
            <Pill
              key={m.id}
              title={m.title}
              selected={selectedPin?.id === m.id}
              tone={m.isSearchResult ? 'blue' : undefined}
              onPress={() => onSelectPin(m.id)}
            />
          ))}
        </ScrollView>
      </View>
    </View>
  );
}
