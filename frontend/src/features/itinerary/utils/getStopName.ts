import { placeRepository } from '../../explore/repositories/placeRepository';
import { hoiAnNames } from '../data/demoItineraries';

export const getStopName = (id: string) => placeRepository.findById(id)?.name ?? hoiAnNames[id] ?? id;
