import type { ImageSourcePropType } from 'react-native';

export type Place = {
  id: string;
  name: string;
  area: string;
  space: 'INDOOR' | 'OUTDOOR' | 'MIXED';
  backendId?: number;
  estimatedVisitMinutes?: number;
  category: 'Thiên nhiên' | 'Văn hóa' | 'Kiến trúc' | 'Lịch sử' | 'Khác';
  characteristics: string[];
  image?: ImageSourcePropType;
  description: string;
  address: string;
  lat: number;
  lng: number;
};

export type MapPin = {
  id: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
  placeId?: string;
  isSearchResult?: boolean;
  attribution?: string;
};
