import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { useNavigationViewModel } from '../../../app/navigation/NavigationProvider';
import { useFavoritesModel } from '../providers/FavoritesProvider';
import { placeRepository } from '../repositories/placeRepository';
import { usePlaces } from '../repositories/usePlaces';
import { filterPlaces } from '../repositories/placeRepository';
import { askGeminiHeritageGuide } from '../../../services/ai/geminiService';
import { useAuthModel } from '../../auth/providers/AuthProvider';
import { placeService } from '../../../services/api/placeService';
import {
  getDefaultGeocodingService,
  isOsmAttribution,
  type GeocodeResult,
} from '../../../services/api/geocodingService';
import { notify } from '../../../shared/utils/notify';
import type { MapPin } from '../types';
import { buildGoogleMapsDirectionsUrl, isAllowedAttributionExternalUrl } from '../utils/mapHelpers';

const DANANG_DEFAULT_CENTER = { lat: 16.06, lng: 108.225, zoom: 12 };

export function useExploreViewModel() {
  const { route, navigate, back, tab } = useNavigationViewModel();
  const { favorites, toggleFavorite } = useFavoritesModel();
  const { token } = useAuthModel();
  const { places, loading: placesLoading, error: placesError, reload: reloadPlaces } = usePlaces();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('Tất cả');
  const [categoryFilter, setCategoryFilter] = useState('Tất cả');
  const [aiGuide, setAiGuide] = useState<string>('');
  const [isAiLoading, setIsAiLoading] = useState(false);

  // Independent map search & selection state
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [mapSearchResults, setMapSearchResults] = useState<GeocodeResult[]>([]);
  const [isSearchingMap, setIsSearchingMap] = useState(false);
  const [mapSearchMessage, setMapSearchMessage] = useState<string | null>(null);
  const [mapSearchPin, setMapSearchPin] = useState<MapPin | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [resetTrigger, setResetTrigger] = useState(0);

  const geocodingService = useMemo(
    () => getDefaultGeocodingService(() => placeRepository.list().filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))),
    [],
  );
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  // F08 & F06: Focus specific heritage place when navigated from detail; otherwise show overview.
  useEffect(() => {
    if (route.name !== 'map') return;
    if (route.id && placeRepository.findById(route.id)) {
      setFilter('Tất cả');
      setCategoryFilter('Tất cả');
      setMapSearchPin(null);
      setSelectedPinId(route.id);
    } else if (!route.id) {
      setSelectedPinId(null);
    }
  }, [route.name, route.id, places]);

  const categories = Array.from(new Set(places.map((place) => place.category))).sort();
  const visible = useMemo(
    () => filterPlaces(places, query, filter, categoryFilter),
    [query, filter, categoryFilter, places],
  );

  const place = route.id ? placeRepository.findById(route.id) : undefined;
  const placeFound = place !== undefined;
  const saved = place ? favorites.includes(place.id) : false;

  useEffect(() => {
    if (!place) return;
    let active = true;
    setIsAiLoading(true);
    askGeminiHeritageGuide(place.name, place.id).then((res) => {
      if (!active) return;
      setAiGuide(res.text);
      setIsAiLoading(false);
    });
    return () => {
      active = false;
    };
  }, [place?.id, place?.name]);

  const filteredMapPlaces = useMemo(
    () => filterPlaces(places, '', filter, categoryFilter),
    [places, filter, categoryFilter],
  );
  const mapPlaces = filteredMapPlaces;
  const featuredPlace = filteredMapPlaces[0];

  const mapMarkers: MapPin[] = useMemo(() => {
    const heritagePins: MapPin[] = filteredMapPlaces.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)).map((p) => ({
      id: p.id,
      title: p.name,
      subtitle: p.address,
      lat: p.lat,
      lng: p.lng,
      placeId: p.id,
      isSearchResult: false,
    }));
    return mapSearchPin ? [...heritagePins, mapSearchPin] : heritagePins;
  }, [filteredMapPlaces, mapSearchPin]);

  const selectedMapPin: MapPin | null = useMemo(() => {
    if (!selectedPinId) return null;
    return mapMarkers.find((m) => m.id === selectedPinId) ?? null;
  }, [selectedPinId, mapMarkers]);

  const selectMapPin = (id: string) => {
    setSelectedPinId(id);
  };

  const selectSearchResult = (res: GeocodeResult) => {
    if (res.placeId) {
      setMapSearchPin(null);
      setSelectedPinId(res.placeId);
      setMapSearchResults([]);
      setMapSearchMessage(null);
      return;
    }
    const externalId = `search:${res.lat},${res.lng}`;
    setMapSearchPin({
      id: externalId,
      title: res.displayName,
      subtitle: 'Kết quả tìm kiếm địa điểm công cộng',
      lat: res.lat,
      lng: res.lng,
      isSearchResult: true,
      attribution: res.attribution,
    });
    setSelectedPinId(externalId);
    setMapSearchResults([]);
    setMapSearchMessage(null);
  };

  const searchLocationOnMap = async () => {
    const trimmed = mapSearchQuery.trim();
    if (!trimmed) {
      setMapSearchResults([]);
      setMapSearchMessage('Nhập tên địa điểm cần tìm trên bản đồ.');
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const seq = ++searchSeqRef.current;

    setIsSearchingMap(true);
    setMapSearchResults([]);
    setMapSearchMessage(null);
    try {
      const response = await geocodingService.search(trimmed, controller.signal);
      if (seq !== searchSeqRef.current) return;
      setMapSearchResults(response.results);
      if (response.status === 'ok' && response.results.length === 1) {
        selectSearchResult(response.results[0]);
      } else if (response.status !== 'ok') {
        setMapSearchMessage(
          response.message ?? 'Không tìm thấy địa điểm phù hợp với từ khóa đã nhập.',
        );
      }
    } finally {
      if (seq === searchSeqRef.current) {
        setIsSearchingMap(false);
      }
    }
  };

  const clearMapSearch = () => {
    searchAbortRef.current?.abort();
    searchSeqRef.current += 1;
    setIsSearchingMap(false);
    setMapSearchQuery('');
    setMapSearchResults([]);
    setMapSearchMessage(null);
    setMapSearchPin(null);
    if (selectedPinId?.startsWith('search:')) {
      setSelectedPinId(null);
    }
  };

  const resetMapCamera = () => {
    setSelectedPinId(null);
    setMapSearchPin(null);
    setResetTrigger((c) => c + 1);
  };

  const openDirections = async (lat: number, lng: number) => {
    try {
      const url = buildGoogleMapsDirectionsUrl(lat, lng);
      await Linking.openURL(url);
    } catch {
      notify('Không thể mở ứng dụng Google Maps trên thiết bị.');
    }
  };

  const openOsmCopyright = async () => {
    const url = 'https://www.openstreetmap.org/copyright';
    if (!isAllowedAttributionExternalUrl(url)) return;
    try {
      await Linking.openURL(url);
    } catch {
      notify('Không thể mở liên kết bản quyền OpenStreetMap.');
    }
  };

  const externalResultsAttribution = useMemo(() => {
    const firstExternal = mapSearchResults.find((item) => !item.placeId && item.attribution);
    return firstExternal?.attribution ?? null;
  }, [mapSearchResults]);

  const handleToggleFavorite = async (id: string) => {
    toggleFavorite(id);
    if (token) {
      const res = await placeService.toggleFavorite(id, token);
      if (!res) {
        toggleFavorite(id);
        notify('Không thể đồng bộ yêu thích lên máy chủ. Vui lòng thử lại.');
      }
    }
  };

  return {
    tab,
    mapPlaces,
    featuredPlace,
    mapMarkers,
    selectedMapPin,
    danangCenter: DANANG_DEFAULT_CENTER,
    resetTrigger,
    mapSearchQuery,
    setMapSearchQuery,
    mapSearchResults,
    isSearchingMap,
    mapSearchMessage,
    searchLocationOnMap,
    clearMapSearch,
    selectSearchResult,
    selectMapPin,
    resetMapCamera,
    openDirections,
    openOsmCopyright,
    externalResultsAttribution,
    isOsmAttribution,

    place,
    placeFound,
    placesLoading,
    placesError,
    reloadPlaces,
    saved,
    route,
    navigate,
    back,
    toggleFavorite: handleToggleFavorite,
    query,
    setQuery,
    filter,
    setFilter,
    categoryFilter,
    setCategoryFilter,
    categories,
    visible,
    aiGuide,
    isAiLoading,
  };
}
