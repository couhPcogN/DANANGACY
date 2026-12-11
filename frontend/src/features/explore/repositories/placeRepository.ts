import { createStore } from '../../../shared/state/createStore';
import { placeService, type BackendDestination } from '../../../services/api/placeService';
import type { Place } from '../types';

export function filterPlaces(
  places: Place[],
  query = '',
  spaceFilter = 'Tất cả',
  categoryFilter = 'Tất cả',
) {
  const normalizedQuery = query.toLocaleLowerCase('vi');
  return places.filter(
    (place) =>
      (spaceFilter === 'Tất cả' ||
        (spaceFilter === 'Trong nhà' && place.space !== 'OUTDOOR') ||
        (spaceFilter === 'Ngoài trời' && place.space !== 'INDOOR')) &&
      (categoryFilter === 'Tất cả' || place.category === categoryFilter) &&
      place.name.toLocaleLowerCase('vi').includes(normalizedQuery),
  );
}


export function mapDestination(destination: BackendDestination): Place {
  const category = destination.category;
  const validCategory = category === 'Thiên nhiên' || category === 'Văn hóa' ||
    category === 'Kiến trúc' || category === 'Lịch sử';
  const coordinate = (value: number | string | null, max: number) => {
    if (value == null || String(value).trim() === '') return NaN;
    const n = Number(value);
    return Number.isFinite(n) && Math.abs(n) <= max ? n : NaN;
  };
  const image = destination.image_urls?.find((url) => /^https?:\/\//i.test(url));
  return {
    id: destination.slug,
    backendId: destination.id,
    name: destination.name,
    area: destination.area ?? 'Chưa cập nhật khu vực',
    address: destination.address ?? 'Chưa cập nhật địa chỉ cụ thể',
    description: destination.description ?? 'Thông tin đang cập nhật.',
    space: destination.environment,
    category: validCategory ? category : 'Khác',
    characteristics: [],
    image: image ? { uri: image } : undefined,
    estimatedVisitMinutes: destination.estimated_visit_minutes ?? undefined,
    lat: coordinate(destination.latitude, 90),
    lng: coordinate(destination.longitude, 180),
  };
}

const store = createStore<{ places: Place[]; loading: boolean; error: string | null; loaded: boolean }>({
  places: [], loading: false, error: null, loaded: false,
});

export const placeRepository = {
  list: () => store.getSnapshot().places,
  findById: (id: string) => store.getSnapshot().places.find((place) => place.id === id || String(place.backendId) === id),
  getSnapshot: store.getSnapshot,
  subscribe: store.subscribe,
  async load(force = false) {
    const state = store.getSnapshot();
    if (state.loading || (state.loaded && !force)) return;
    store.update((current) => ({ ...current, loading: true, error: null }));
    try {
      const places = (await placeService.fetchDestinations()).filter((d) => d.status === 'PUBLISHED').map(mapDestination);
      store.update(() => ({ places, loading: false, error: null, loaded: true }));
    } catch {
      store.update((current) => ({ ...current, loading: false, error: 'Không thể tải điểm đến từ máy chủ.' }));
    }
  },
};
