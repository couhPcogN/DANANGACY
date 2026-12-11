import { API_BASE_URL } from '../../config/api';

export type BackendDestination = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  environment: 'INDOOR' | 'OUTDOOR' | 'MIXED';
  area: string | null;
  address: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  image_urls: string[];
  estimated_visit_minutes: number | null;
  category: string | null;
  status: string;
};

export type BackendFavoriteItem = {
  destination_id: number;
  slug: string;
  name: string;
  environment: string;
  category: string | null;
  created_at: string;
};

export const placeService = {
  async fetchDestinations(): Promise<BackendDestination[]> {
    const destinations: BackendDestination[] = [];
    for (let offset = 0; ; offset += 100) {
      const res = await fetch(`${API_BASE_URL}/api/destinations?limit=100&offset=${offset}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const page: BackendDestination[] = await res.json();
      if (!Array.isArray(page)) throw new Error('Invalid destination response');
      destinations.push(...page);
      if (page.length < 100) return destinations;
    }
  },

  async fetchFavorites(token?: string): Promise<BackendFavoriteItem[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/favorites`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return [];
      return await res.json();
    } catch {
      return [];
    }
  },

  async toggleFavorite(
    idOrSlug: string | number,
    token?: string,
  ): Promise<{ is_favorite: boolean; message: string } | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/favorites/${idOrSlug}`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },
};
