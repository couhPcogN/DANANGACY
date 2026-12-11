import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';
import {
  Button,
  Card,
  Field,
  Header,
  InfoBanner,
  Label,
  PlacePhoto,
  Screen,
} from '../../../shared/components';
import { images } from '../../../config/images';
import { colors } from '../../../theme';
import { Divider } from '../components/Divider';
import { GoogleButton } from '../components/GoogleButton';
import { useAuthViewModel } from '../viewmodels/useAuthViewModel';

export function AuthScreen() {
  const {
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
    back,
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
  } = useAuthViewModel();

  if (googleLink && (route.name === 'login' || route.name === 'register'))
    return (
      <Screen>
        <Header title="Liên kết tài khoản Google" onBack={cancelGoogle} />
        <Label size={25} weight="bold" style={{ marginTop: 18 }}>
          Xác nhận tài khoản hiện có
        </Label>
        <Label color={colors.muted} style={{ marginTop: 8, marginBottom: 20 }}>
          Email {googleLink.email} đã đăng ký. Nhập mật khẩu DANANGACY để liên kết tài khoản. Bạn
          chỉ cần xác nhận một lần để giữ nguyên dữ liệu và điểm thưởng.
        </Label>
        <Field
          label="Mật khẩu tài khoản hiện có"
          value={linkPassword}
          onChangeText={setLinkPassword}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="password"
          icon="eye-off-outline"
          onSubmitEditing={confirmGoogleLink}
        />
        <Button
          title={googleLoading ? 'Đang liên kết…' : 'Xác nhận và đăng nhập'}
          onPress={confirmGoogleLink}
          disabled={googleLoading || !linkPassword}
        />
        <Button title="Hủy" kind="outline" onPress={cancelGoogle} />
      </Screen>
    );

  if (route.name === 'welcome')
    return (
      <Screen
        bottom={
          <View style={{ gap: 8 }}>
            <Button title="Bắt đầu" onPress={() => navigate('login')} />
            <Button title="Khám phá ngay" kind="secondary" onPress={() => tab('home')} />
          </View>
        }
      >
        <Label size={21} weight="bold" style={{ marginTop: 8, marginBottom: 24 }}>
          DANANGACY
        </Label>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 18, gap: 9 }}>
          <Ionicons name="business-outline" size={22} color={colors.primaryDark} />
          <Label size={12} weight="bold" color={colors.primaryDark}>
            DI SẢN ĐÀ NẴNG TRONG TAY BẠN
          </Label>
        </View>
        <PlacePhoto source={images.daNang} name="Toàn cảnh Đà Nẵng" height={296} />
        <Label size={25} weight="bold" style={{ marginTop: 16, lineHeight: 29 }}>
          Chạm di sản,{'\n'}trọn hành trình
        </Label>
        <Label size={15} color={colors.muted} style={{ marginTop: 10 }}>
          Khám phá vẻ đẹp Đà Nẵng, lên lịch trình theo sở thích và kết nối với di sản qua từng thử
          thách.
        </Label>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16, gap: 12 }}>
          <Ionicons name="location-outline" size={20} color={colors.primaryDark} />
          <Label size={12}>Khám phá · Lên lịch · Trải nghiệm</Label>
        </View>
      </Screen>
    );

  if (route.name === 'login')
    return (
      <Screen
        bottom={
          <Label size={12} color={colors.muted} style={{ textAlign: 'center', marginVertical: 8 }}>
            DANANGACY · Đồng hành cùng di sản
          </Label>
        }
      >
        <Header title="Đăng nhập" onBack={back} />
        <Ionicons
          name="business-outline"
          size={38}
          color={colors.primary}
          style={{ marginTop: 8 }}
        />
        <Label size={25} weight="bold" style={{ marginTop: 12 }}>
          Chào mừng bạn trở lại
        </Label>
        <Label color={colors.muted} style={{ marginTop: 8, marginBottom: 24 }}>
          Đăng nhập để lưu lịch trình và tiếp tục hành trình khám phá của bạn.
        </Label>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          icon="mail-outline"
        />
        <Field
          label="Mật khẩu"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          icon={showPassword ? 'eye-outline' : 'eye-off-outline'}
        />
        <Pressable
          onPress={() => setShowPassword((s) => !s)}
          style={{ alignSelf: 'flex-end', marginBottom: 8 }}
        >
          <Label size={12} color={colors.muted}>
            {showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          </Label>
        </Pressable>
        <Pressable onPress={() => navigate('forgot')} style={{ marginBottom: 16 }}>
          <Label size={13} weight="medium" color={colors.primaryDark}>
            Quên mật khẩu? (Demo)
          </Label>
        </Pressable>
        <Button
          title={loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
          onPress={submitLogin}
          disabled={loading || googleLoading}
        />
        <Divider />
        <GoogleButton
          title={googleLoading ? 'Đang chờ Google…' : 'Đăng nhập bằng Google'}
          onPress={submitGoogle}
          disabled={loading || googleLoading}
        />
        {googleLoading ? (
          <>
            <Label size={12} color={colors.muted} style={{ marginVertical: 8 }}>
              Hoàn tất đăng nhập trong trình duyệt rồi quay lại ứng dụng.
            </Label>
            <Button title="Hủy" kind="outline" onPress={cancelGoogle} />
          </>
        ) : null}
        <Label size={13} style={{ textAlign: 'center', marginVertical: 10 }}>
          Bạn chưa có tài khoản?
        </Label>
        <Button title="Đăng ký tài khoản" kind="secondary" onPress={() => navigate('register')} />
      </Screen>
    );

  if (route.name === 'register')
    return (
      <Screen
        bottom={
          <Pressable
            onPress={() => navigate('login')}
            style={{ alignSelf: 'center', marginVertical: 6 }}
          >
            <Label size={13} color={colors.primaryDark}>
              Đã có tài khoản? Đăng nhập
            </Label>
          </Pressable>
        }
      >
        <Header title="Đăng ký" onBack={back} />
        <Label size={23} weight="bold">
          Bắt đầu hành trình của bạn
        </Label>
        <Label color={colors.muted} style={{ marginTop: 7, marginBottom: 14 }}>
          Tạo tài khoản để lưu điểm đến yêu thích, lịch trình và điểm thưởng.
        </Label>
        <Field
          label="Họ và tên"
          value={fullName}
          onChangeText={setFullName}
          icon="person-outline"
        />
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          icon="mail-outline"
        />
        <Field
          label="Mật khẩu"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          icon="eye-off-outline"
        />
        <Field
          label="Xác nhận mật khẩu"
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
          icon="eye-off-outline"
        />
        <InfoBanner>
          Sử dụng ít nhất 6 ký tự, gồm chữ và số. Không chia sẻ mật khẩu của bạn.
        </InfoBanner>
        <Button
          title={loading ? 'Đang tạo tài khoản...' : 'Đăng ký'}
          onPress={submitRegistration}
          disabled={loading || googleLoading}
        />
        <Divider />
        <GoogleButton
          title={googleLoading ? 'Đang chờ Google…' : 'Đăng ký bằng Google'}
          onPress={submitGoogle}
          disabled={loading || googleLoading}
        />
        {googleLoading ? (
          <>
            <Label size={12} color={colors.muted} style={{ marginVertical: 8 }}>
              Hoàn tất đăng nhập trong trình duyệt rồi quay lại ứng dụng.
            </Label>
            <Button title="Hủy" kind="outline" onPress={cancelGoogle} />
          </>
        ) : null}
      </Screen>
    );

  if (route.name === 'forgot')
    return (
      <Screen
        bottom={
          <Button title="Quay lại đăng nhập" kind="secondary" onPress={() => navigate('login')} />
        }
      >
        <Header title="Quên mật khẩu (Demo)" onBack={back} />
        <Ionicons name="key-outline" size={42} color={colors.primary} style={{ marginTop: 36 }} />
        <Label size={25} weight="bold" style={{ marginTop: 18 }}>
          Lấy lại quyền truy cập
        </Label>
        <Label color={colors.muted} style={{ marginTop: 10, marginBottom: 24 }}>
          Tính năng Demo / Sắp ra mắt: Nhập email để xem luồng minh họa đặt lại mật khẩu (chưa gửi
          email OTP thật).
        </Label>
        <Field
          label="Email đăng ký"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          icon="mail-outline"
        />
        <Button title="Gửi mã xác nhận" onPress={requestResetCode} />
        <Card style={{ marginTop: 16 }}>
          <Label weight="bold">Kiểm tra hộp thư của bạn</Label>
          <Label size={13} color={colors.muted} style={{ marginTop: 8 }}>
            Nếu email có tài khoản, bạn sẽ nhận được mã xác nhận gồm 6 chữ số. Đừng quên kiểm tra
            thư rác.
          </Label>
        </Card>
      </Screen>
    );

  if (route.name === 'verify')
    return (
      <Screen>
        <Header title="Nhập mã xác nhận (Demo)" onBack={back} />
        <Ionicons name="mail-outline" size={42} color={colors.primary} style={{ marginTop: 36 }} />
        <Label size={25} weight="bold" style={{ marginTop: 18 }}>
          Kiểm tra email của bạn
        </Label>
        <Label color={colors.muted} style={{ marginTop: 10, marginBottom: 22 }}>
          Tính năng Demo / Sắp ra mắt: Nhập bất kỳ 6 chữ số (ví dụ 123456) để xem bước tiếp theo.
        </Label>
        <Label weight="medium" style={{ marginBottom: 22 }}>
          {email.replace(/(.{2}).*(@.*)/, '$1••••••••$2')}
        </Label>
        <Field label="Mã xác nhận" value={code} onChangeText={setCode} keyboardType="numeric" />
        <Label size={12} color={colors.muted} style={{ marginBottom: 16 }}>
          Mã trên chỉ là dữ liệu minh họa giao diện.
        </Label>
        <Button title="Xác nhận mã" onPress={verifyCode} />
        <Card style={{ marginTop: 16 }}>
          <Label weight="bold">Bạn chưa nhận được mã?</Label>
          <Label size={13} color={colors.muted} style={{ marginTop: 8 }}>
            Kiểm tra thư rác hoặc chờ hết đếm ngược để gửi lại.
          </Label>
        </Card>
      </Screen>
    );

  return (
    <Screen
      bottom={
        <Button title="Quay lại đăng nhập" kind="secondary" onPress={() => navigate('login')} />
      }
    >
      <Header title="Đặt lại mật khẩu (Demo)" onBack={back} />
      <Ionicons name="key-outline" size={42} color={colors.primary} style={{ marginTop: 48 }} />
      <Label size={25} weight="bold" style={{ marginTop: 18 }}>
        Tạo mật khẩu mới
      </Label>
      <Label color={colors.muted} style={{ marginTop: 10, marginBottom: 24 }}>
        Tính năng Demo / Sắp ra mắt: Đặt mật khẩu mới (tối thiểu 6 ký tự) để mô phỏng luồng khôi
        phục.
      </Label>
      <Field
        label="Mật khẩu mới"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        icon="eye-off-outline"
      />
      <Field
        label="Xác nhận mật khẩu mới"
        value={confirm}
        onChangeText={setConfirm}
        secureTextEntry
        icon="eye-off-outline"
      />
      <InfoBanner>
        Sử dụng ít nhất 6 ký tự, gồm chữ và số. Không chia sẻ mật khẩu của bạn.
      </InfoBanner>
      <Button title="Lưu mật khẩu mới" onPress={submitPasswordReset} />
    </Screen>
  );
}
