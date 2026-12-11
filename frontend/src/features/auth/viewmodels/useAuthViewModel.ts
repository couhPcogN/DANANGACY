import { useState } from 'react';
import { useNavigationViewModel } from '../../../app/navigation/NavigationProvider';
import { notify } from '../../../shared/utils/notify';
import { useAuthModel } from '../providers/AuthProvider';
import { useProfileModel } from '../../profile/providers/ProfileProvider';
import { authService } from '../../../services/api/authService';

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

  const fillDemoCredentials = () => {
    if (typeof __DEV__ === 'undefined' || !__DEV__) return;
    setEmail('han_danang@danangacy.vn');
    setPassword('SecurePassword123');
  };

  const submitLogin = async () => {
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
    fillDemoCredentials,
    submitLogin,
    submitRegistration,
    requestResetCode,
    verifyCode,
    submitPasswordReset,
    route,
    navigate,
    back: handleBack,
    notify,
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
