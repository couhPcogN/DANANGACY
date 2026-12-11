import type { MapPin } from '../types';

export type InteractiveMapProps = {
  markers: MapPin[];
  selectedPin: MapPin | null;
  defaultCenter: { lat: number; lng: number; zoom: number };
  resetTrigger: number;
  onSelectPin: (id: string) => void;
};
