import { useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { useNavigationViewModel } from '../../../app/navigation/NavigationProvider';
import { notify } from '../../../shared/utils/notify';
import { useAuthModel } from '../providers/AuthProvider';
import { useProfileModel } from '../../profile/providers/ProfileProvider';
import { authService, type GoogleOAuthSession } from '../../../services/api/authService';
import type { AuthTokenResponse } from '../types';

export function useAuthViewModel() {
  const { route, navigate, back, tab, canGoBack } = useNavigationViewModel();
  const handleBack = () => {
    if (canGoBack()) {
      back();
    } else {
      tab('home');
    }
  };
  const auth = useAuthModel();
  const profile = useProfileModel();

  const [fullName, setFullName] = useState(
    profile.name && profile.name !== 'Khách tham quan' ? profile.name : '',
  );
  const [email, setEmail] = useState(profile.email?.includes('@') ? profile.email : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleLink, setGoogleLink] = useState<{
    session: GoogleOAuthSession;
    email: string;
    deadline: number;
  } | null>(null);
  const [linkPassword, setLinkPassword] = useState('');
  const googleRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    setGoogleLink(null);
    setLinkPassword('');
    return () => googleRequest.current?.abort();
  }, [route.name]);

  const cancelGoogle = () => {
    googleRequest.current?.abort();
    setGoogleLink(null);
    setLinkPassword('');
  };

  const finishGoogle = (result: AuthTokenResponse) => {
    auth.setAuthenticated(result.access_token, result.user);
    profile.updateProfile({ name: result.user.display_name, email: result.user.email });
    tab('home');
  };

  const submitGoogle = async () => {
    if (loading || googleRequest.current || googleLink) return;
    const controller = new AbortController();
    googleRequest.current = controller;
    setGoogleLoading(true);
    let popup: Window | null = null;
    try {
      if (Platform.OS === 'web') {
        popup = window.open('about:blank', '_blank');
        if (!popup) throw new Error('Hãy cho phép mở cửa sổ đăng nhập Google.');
        popup.opener = null;
      }
      const session = await authService.startGoogle(controller.signal);
      if (controller.signal.aborted) return;
      if (popup) popup.location.href = session.authorization_url;
      else await Linking.openURL(session.authorization_url);

      const deadline = Date.now() + session.expires_in * 1000;
      while (!controller.signal.aborted && Date.now() < deadline) {
        const result = await authService.pollGoogle(session, controller.signal);
        if (controller.signal.aborted) return;
        if (result) {
          if ('link_required' in result) {
            setGoogleLink({ session, email: result.email, deadline });
          } else {
            finishGoogle(result);
          }
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      if (!controller.signal.aborted) notify('Phiên đăng nhập Google đã hết hạn. Hãy thử lại.');
    } catch (err: unknown) {
      if (!controller.signal.aborted) {
        notify(err instanceof Error ? err.message : 'Đăng nhập Google không thành công.');
      }
    } finally {
      popup?.close();
      googleRequest.current = null;
      setGoogleLoading(false);
    }
  };

  const confirmGoogleLink = async () => {
    if (!googleLink || googleRequest.current || !linkPassword) return;
    if (Date.now() >= googleLink.deadline) {
      cancelGoogle();
      notify('Phiên liên kết Google đã hết hạn. Hãy thử lại.');
      return;
    }
    const controller = new AbortController();
    googleRequest.current = controller;
    setGoogleLoading(true);
    setLinkPassword('');
    try {
      const result = await authService.pollGoogle(
        googleLink.session,
        controller.signal,
        linkPassword,
      );
      if (controller.signal.aborted) return;
      if (!result || 'link_required' in result) {
        throw new Error('Chưa thể liên kết Google. Vui lòng đăng nhập Google lại.');
      }
      finishGoogle(result);
    } catch (err: unknown) {
      if (!controller.signal.aborted) {
        notify(err instanceof Error ? err.message : 'Liên kết Google không thành công.');
      }
    } finally {
      googleRequest.current = null;
      setGoogleLoading(false);
      setGoogleLink(null);
      setLinkPassword('');
    }
  };

  const submitLogin = async () => {
    if (loading || googleRequest.current || googleLink) return;
    if (!email.includes('@') || password.length < 6) {
      notify('Vui lòng nhập email hợp lệ và mật khẩu ít nhất 6 ký tự.');
      return;
    }
    setLoading(true);
    try {
      const result = await authService.login(email.trim(), password);
      auth.setAuthenticated(result.access_token, result.user);
      profile.updateProfile({
        name: result.user.display_name,
        email: result.user.email,
      });
      notify(`Đăng nhập thành công! Chào mừng ${result.user.display_name}`);
      tab('home');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Đăng nhập không thành công';
      notify(msg);
    } finally {
      setLoading(false);
    }
  };

  const submitRegistration = async () => {
    if (loading || googleRequest.current || googleLink) return;
    if (!fullName.trim() || !email.includes('@') || password.length < 6 || password !== confirm) {
      notify('Kiểm tra họ tên, email và hai mật khẩu (tối thiểu 6 ký tự) trước khi đăng ký.');
      return;
    }
    setLoading(true);
    try {
      const result = await authService.register(email.trim(), password, fullName.trim());
      auth.setAuthenticated(result.access_token, result.user);
      profile.updateProfile({
        name: result.user.display_name,
        email: result.user.email,
      });
      notify(`Đăng ký thành công! Chào mừng ${result.user.display_name}`);
      tab('home');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Đăng ký không thành công';
      notify(msg);
    } finally {
      setLoading(false);
    }
  };

  const requestResetCode = () =>
    email.includes('@') ? navigate('verify') : notify('Vui lòng nhập email hợp lệ.');
  const verifyCode = () =>
    code.length === 6 ? navigate('reset') : notify('Mã xác nhận gồm 6 chữ số.');
  const submitPasswordReset = () =>
    password.length >= 6 && password === confirm
      ? (notify('Tính năng Demo / Sắp ra mắt: Đã mô phỏng đặt lại mật khẩu.'), navigate('login'))
      : notify('Hai mật khẩu chưa trùng khớp hoặc dưới 6 ký tự.');

  return {
    tab,
    loading,
    googleLoading,
    googleLink,
    linkPassword,
    setLinkPassword,
    confirmGoogleLink,
    submitGoogle,
    cancelGoogle,
    submitLogin,
    submitRegistration,
    requestResetCode,
    verifyCode,
    submitPasswordReset,
    route,
    navigate,
    back: handleBack,
    fullName,
    setFullName,
    email,
    setEmail,
    password,
    setPassword,
    confirm,
    setConfirm,
    code,
    setCode,
    showPassword,
    setShowPassword,
  };
}
