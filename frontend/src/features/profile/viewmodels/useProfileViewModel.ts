import { useEffect, useState } from 'react';
import { useNavigationViewModel } from '../../../app/navigation/NavigationProvider';
import { notify } from '../../../shared/utils/notify';
import type { RouteName } from '../../../app/navigation/types';
import { useProfileModel } from '../providers/ProfileProvider';
import { useAuthModel } from '../../auth/providers/AuthProvider';
import { useFavoritesModel } from '../../explore/providers/FavoritesProvider';
import { useGameModel } from '../../game/providers/GameProvider';
import { useItineraryModel } from '../../itinerary/providers/ItineraryProvider';
import { usePlaces } from '../../explore/repositories/usePlaces';
import { placeService } from '../../../services/api/placeService';
import { authService } from '../../../services/api/authService';

export function useProfileViewModel() {
  const { route, navigate, back, tab, reset } = useNavigationViewModel();
  const { name, email, phone, updateProfile } = useProfileModel();
  const auth = useAuthModel();
  const { signedIn, token } = auth;
  const { favorites, toggleFavorite, setFavorites } = useFavoritesModel();
  const { points, rewardRedeemed, quizCompleted, setPoints } = useGameModel();
  const { itineraries } = useItineraryModel();
  const logout = () => {
    auth.logout();
    updateProfile({ name: 'Khách tham quan', email: '', phone: '' });
    setFavorites(['cham', 'son-tra', 'cau-rong']);
    setPoints(0);
    notify('Đã đăng xuất tài khoản. Đang ở giao diện Khách.');
    reset({ name: 'home' });
  };
  const goToLogin = () => navigate('login');
  const goToRegister = () => navigate('register');
  const [draftName, setDraftName] = useState(name);
  const [draftEmail, setDraftEmail] = useState(email);
  const [draftPhone, setDraftPhone] = useState(phone);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setDraftName(name);
    setDraftEmail(email);
    setDraftPhone(phone);
  }, [name, email, phone]);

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

  const saveProfile = async () => {
    if (savingProfile) return;
    if (!draftName.trim() || !draftEmail.includes('@')) {
      notify('Họ tên hoặc email không hợp lệ.');
      return;
    }
    const cleanName = draftName.trim();
    const cleanEmail = draftEmail.trim();
    const cleanPhone = draftPhone.trim();

    if (token) {
      setSavingProfile(true);
      try {
        const updated = await authService.updateProfile(cleanName, token, cleanPhone);
        updateProfile({
          name: updated.display_name,
          email: updated.email ?? cleanEmail,
          phone: updated.phone ?? cleanPhone,
        });
        notify('Đã lưu và đồng bộ thông tin hồ sơ.');
        back();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Không thể cập nhật hồ sơ lên máy chủ.';
        notify(msg);
      } finally {
        setSavingProfile(false);
      }
      return;
    }

    updateProfile({ name: cleanName, email: cleanEmail, phone: cleanPhone });
    notify('Đã lưu thông tin hồ sơ trên thiết bị.');
    back();
  };

  const { places } = usePlaces();
  const favoriteItems = favorites
    .map((id) => ({ id, place: places.find((place) => place.id === id || String(place.backendId) === id) }))
    .filter((item): item is { id: string; place: NonNullable<typeof item.place> } => item.place !== undefined);
  const openSection = (target: RouteName) =>
    target === 'itinerary' || target === 'game' ? tab(target) : navigate(target);

  return {
    tab,
    signedIn,
    logout,
    goToLogin,
    goToRegister,
    rewardRedeemed,
    quizCompleted,
    favoriteItems,
    openSection,

    saveProfile,
    savingProfile,
    route,
    back,
    navigate,
    name,
    email,
    favorites,
    toggleFavorite: handleToggleFavorite,
    itineraries,
    points,
    draftName,
    setDraftName,
    draftEmail,
    setDraftEmail,
    draftPhone,
    setDraftPhone,
  };
}
