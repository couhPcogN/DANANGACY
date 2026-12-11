import type { Itinerary, Stop } from '../types';
import { addVietnamDays, getVietnamNow } from '../../../shared/utils/date';
import { timeValue, validateStops, validateVisitRange } from '../schemas';

const formatTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export function getCreationDefaults(now = new Date()) {
  const current = getVietnamNow(now);
  const minutes = timeValue(current.time);
  const nextDay = minutes > 1290;
  const start = nextDay ? 360 : Math.max(360, minutes);
  return {
    date: nextDay ? addVietnamDays(current.date, 1) : current.date,
    start: formatTime(start),
    end: formatTime(Math.min(1320, Math.max(1080, start + 90))),
  };
}

export function fitCreationStops(
  stops: Stop[],
  start: string,
  end: string,
  duration: number,
): Stop[] | null {
  if (
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 3 ||
    stops.length < 1 ||
    stops.length > 8 ||
    validateVisitRange(start, end)
  )
    return null;
  const days = stops.map((stop) => stop.dayIndex ?? 1);
  const firstDay = Math.min(...days),
    lastDay = Math.max(...days);
  const scheduled: Stop[] = [];
  for (let day = 1; day <= duration; day++) {
    const group = stops.filter((stop) => (stop.dayIndex ?? 1) === day);
    if (!group.length) continue;
    const minimum = group.length * 30;
    let from =
      day === firstDay ? timeValue(start) : Math.min(...group.map((stop) => timeValue(stop.start)));
    let to =
      day === lastDay ? timeValue(end) : Math.max(...group.map((stop) => timeValue(stop.end)));
    if (day === firstDay && day !== lastDay) to = Math.max(to, from + minimum);
    if (day === lastDay && day !== firstDay) from = Math.min(from, to - minimum);
    if (from < 360 || to > 1320 || minimum > to - from) return null;
    const unchanged =
      group[0].start === formatTime(from) &&
      group.at(-1)?.end === formatTime(to) &&
      !validateStops(group, duration);
    if (unchanged) {
      scheduled.push(...group);
      continue;
    }
    const maxVisit = Math.floor((to - from) / group.length);
    const visits = group.map((stop) =>
      Math.min(maxVisit, Math.max(30, timeValue(stop.end) - timeValue(stop.start))),
    );
    const free = to - from - visits.reduce((sum, visit) => sum + visit, 0);
    let cursor = from;
    group.forEach((stop, index) => {
      const finish = index === group.length - 1 ? to : cursor + visits[index];
      scheduled.push({ ...stop, start: formatTime(cursor), end: formatTime(finish) });
      cursor = finish + Math.floor(free / Math.max(1, group.length - 1));
    });
  }
  return scheduled.length === stops.length && !validateStops(scheduled, duration)
    ? scheduled
    : null;
}

export function togglePreference(preferences: string[], preference: string): string[] {
  return preferences.includes(preference)
    ? preferences.filter((item) => item !== preference)
    : [...preferences, preference];
}

export const cloneItinerary = (itinerary: Itinerary): Itinerary => ({
  ...itinerary,
  stops: itinerary.stops.map((stop) => ({
    ...stop,
    dayIndex: stop.dayIndex ?? 1,
  })),
});
export const createSavedItinerary = (itinerary: Itinerary): Itinerary => ({
  ...itinerary,
  id: `itinerary-${Date.now()}`,
  saved: true,
  syncStatus: itinerary.syncStatus ?? 'local',
});
export const updateItinerary = (
  itineraries: Itinerary[],
  id: string,
  draft: Itinerary,
): Itinerary[] =>
  itineraries.map((itinerary) => (itinerary.id === id ? { ...draft, id, saved: true } : itinerary));
export const replaceOutdoorStop = (itineraries: Itinerary[], id: string): Itinerary[] =>
  itineraries.map((itinerary) =>
    itinerary.id === id
      ? {
          ...itinerary,
          stops: itinerary.stops.map((stop) =>
            stop.placeId === 'son-tra' ? { ...stop, placeId: 'bao-tang-dn' } : stop,
          ),
        }
      : itinerary,
  );
