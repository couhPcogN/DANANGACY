import { useEffect, useState } from 'react';
import { useNavigationViewModel } from '../../../app/navigation/NavigationProvider';
import { useProfileModel } from '../../profile/providers/ProfileProvider';
import { useItineraryModel } from '../../itinerary/providers/ItineraryProvider';
import { useItineraryActions } from '../../itinerary/viewmodels/useItineraryActions';
import { usePlaces } from '../../explore/repositories/usePlaces';
import { useGameModel } from '../../game/providers/GameProvider';
import { useAuthModel } from '../../auth/providers/AuthProvider';
import { fetchDaNangWeather } from '../../../services/weather/weatherService';
import type { DaNangWeather } from '../../../services/weather/weatherService';
import { askGeminiWeatherAdvice } from '../../../services/ai/geminiService';

function buildInitialWeather(): DaNangWeather {
  // Sinh placeholder đúng timezone VN (UTC+7) để không hardcode 14/16/18
  const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
  const nowVnMs = Date.now() + VN_OFFSET_MS;
  const currentHourMs = Math.floor(nowVnMs / 3_600_000) * 3_600_000;
  const hourly = Array.from({ length: 12 }, (_, i) => i + 1).map((offset) => {
    const h = new Date(currentHourMs + offset * 3_600_000).getUTCHours();
    const timeStr = `${String(h).padStart(2, '0')}:00`;
    return { time: timeStr, temp: 28, weatherCode: 1, icon: '☼', label: `${timeStr}  ☼ 28°`, rainProbability: 10 };
  });
  return { temperature: 28, conditionText: 'Nắng nhẹ', weatherCode: 1, isRaining: false, rainProbabilityMax: 10, hourly, updatedAt: '' };
}
const INITIAL_WEATHER: DaNangWeather = buildInitialWeather();

export function useHomeViewModel() {
  const { navigate, tab } = useNavigationViewModel();
  const { signedIn } = useAuthModel();
  const { name } = useProfileModel();
  const { itineraries } = useItineraryModel();
  const { startCreate } = useItineraryActions();
  const { points } = useGameModel();
  const [weather, setWeather] = useState<DaNangWeather>(INITIAL_WEATHER);
  const [aiAdvice, setAiAdvice] = useState<string>('');
  const goToLogin = () => navigate('login');

  useEffect(() => {
    let active = true;
    fetchDaNangWeather().then((data) => {
      if (!active) return;
      setWeather(data);
      askGeminiWeatherAdvice(data.conditionText, data.temperature, data.isRaining).then((aiRes) => {
        if (!active) return;
        setAiAdvice(aiRes.text);
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const { places, loading: placesLoading, error: placesError } = usePlaces();
  const recommendedPlaces = places.slice(0, 4);
  return {
    navigate,
    tab,
    name,
    itineraries,
    startCreate,
    recommendedPlaces,
    placesLoading,
    placesError,
    points,
    weather,
    aiAdvice,
    signedIn,
    goToLogin,
  };
}
