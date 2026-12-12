import { useEffect, useSyncExternalStore } from 'react';
import { placeRepository } from '../repositories/placeRepository';

export function usePlaces() {
  const state = useSyncExternalStore(placeRepository.subscribe, placeRepository.getSnapshot);
  useEffect(() => { void placeRepository.load(); }, []);
  return { ...state, reload: () => placeRepository.load(true) };
}
