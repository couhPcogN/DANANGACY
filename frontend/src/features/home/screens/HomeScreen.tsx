import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, PanResponder, Pressable, ScrollView, View } from 'react-native';
import {
  Button,
  Card,
  Label,
  PlacePhoto,
  Screen,
  SectionTitle,
  Tabs,
} from '../../../shared/components';
import { images } from '../../../config/images';
import { colors } from '../../../theme';
import { useHomeViewModel } from '../viewmodels/useHomeViewModel';
import { formatVietnamDate } from '../../../shared/utils/date';

const CAROUSEL_SLIDES = [
  { image: images.daNang, label: 'Đà Nẵng' },
  { image: images.sonTra, label: 'Bán đảo Sơn Trà' },
  { image: images.dragonBridge, label: 'Cầu Rồng' },
  { image: images.marbleMountains, label: 'Ngũ Hành Sơn' },
];
const SLIDE_INTERVAL_MS = 5000;

export function HomeScreen() {
  const [activeSlide, setActiveSlide] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const activeSlideRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isAnimRef = useRef(false);

  // fnRef pattern: stable object updated each render, safe to call from PanResponder closure
  const fnRef = useRef({ go: (_: number) => {}, resetTimer: () => {} });
  fnRef.current.go = (newIndex: number) => {
    if (isAnimRef.current) return;
    isAnimRef.current = true;
    Animated.timing(fadeAnim, { toValue: 0, duration: 420, useNativeDriver: true }).start(() => {
      activeSlideRef.current = newIndex;
      setActiveSlide(newIndex);
      Animated.timing(fadeAnim, { toValue: 1, duration: 420, useNativeDriver: true }).start(() => {
        isAnimRef.current = false;
      });
    });
  };
  fnRef.current.resetTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      fnRef.current.go((activeSlideRef.current + 1) % CAROUSEL_SLIDES.length);
    }, SLIDE_INTERVAL_MS);
  };

  useEffect(() => {
    fnRef.current.resetTimer();
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5,
      onPanResponderRelease: (_, { dx, vx }) => {
        const n = CAROUSEL_SLIDES.length;
        if (dx < -30 || vx < -0.5) {
          fnRef.current.go((activeSlideRef.current + 1) % n);
          fnRef.current.resetTimer();
        } else if (dx > 30 || vx > 0.5) {
          fnRef.current.go((activeSlideRef.current - 1 + n) % n);
          fnRef.current.resetTimer();
        }
      },
    })
  ).current;

  const {
    navigate,
    tab,
    name,
    itineraries,
    startCreate,
    recommendedPlaces,
    placesLoading,
    placesError,
    weather,
    aiAdvice,
    signedIn,
    goToLogin,
  } = useHomeViewModel();

  return (
    <Screen bottom={<Tabs active="home" />} tabs>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 13,
        }}
      >
        <View style={{ flex: 1 }}>
          <Label size={21} weight="bold">
            {signedIn ? `Xin chào, ${name.split(' ').at(-1) || name}` : 'Chào bạn đến Đà Nẵng'}
          </Label>
          <Label size={12} color={colors.muted}>
            {signedIn ? 'Hôm nay khám phá gì?' : 'Chế độ Khách tham quan'}
          </Label>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {!signedIn && (
            <Pressable
              onPress={goToLogin}
              style={{
                backgroundColor: colors.primary,
                paddingVertical: 7,
                paddingHorizontal: 12,
                borderRadius: 20,
              }}
            >
              <Label color={colors.white} weight="bold" size={12}>
                Đăng nhập
              </Label>
            </Pressable>
          )}
          {signedIn && (
            <Pressable
              onPress={() => tab('profile')}
              style={{
                backgroundColor: colors.warm,
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Label color={colors.primaryDark} weight="bold">
                {name.split(' ').at(-1)?.[0] ?? name[0]}
              </Label>
            </Pressable>
          )}
        </View>
      </View>
      <View style={{ height: 165, overflow: 'hidden', borderRadius: 16, marginBottom: 0, backgroundColor: '#111' }} {...panResponder.panHandlers}>
        <Animated.View style={{ opacity: fadeAnim, position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <Image
            source={CAROUSEL_SLIDES[activeSlide].image}
            resizeMode="cover"
            style={{ width: '100%', height: 165 }}
          />
        </Animated.View>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.38)' }} />

        <View style={{ position: 'absolute', left: 18, top: 12 }}>
          <Label size={34} weight="bold" color={colors.white}>
            {weather.temperature}°
          </Label>
          <Label size={13} color={colors.white}>
            Đà Nẵng · {weather.conditionText}
          </Label>
        </View>

        <View style={{ position: 'absolute', top: 12, right: 14, flexDirection: 'row', gap: 5 }}>
          {CAROUSEL_SLIDES.map((_, i) => (
            <View
              key={i}
              style={{
                width: i === activeSlide ? 16 : 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: i === activeSlide ? colors.white : 'rgba(255,255,255,0.5)',
              }}
            />
          ))}
        </View>
      </View>

      {/* Dự báo theo giờ — kéo ngang để xem cả ngày */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, paddingVertical: 8, paddingHorizontal: 2 }}
        style={{ flexGrow: 0, marginBottom: 6 }}
      >
        {weather.hourly.map((item, idx) => (
          <View
            key={item.time}
            style={{
              width: 56,
              backgroundColor: idx === 0 ? colors.warm : colors.subtle,
              borderRadius: 14,
              paddingVertical: 10,
              paddingHorizontal: 4,
              alignItems: 'center',
              borderWidth: 1,
              borderColor: idx === 0 ? colors.warmBorder : colors.border,
            }}
          >
            <Label size={11} color={idx === 0 ? colors.primaryDark : colors.muted} weight={idx === 0 ? 'bold' : 'regular'}>
              {item.time}
            </Label>
            <Label size={18} style={{ marginVertical: 4 }}>{item.icon}</Label>
            <Label size={13} weight="bold" color={idx === 0 ? colors.primaryDark : colors.ink}>
              {item.temp}°
            </Label>
            {item.rainProbability > 20 ? (
              <Label size={10} color={colors.info} style={{ marginTop: 2 }}>
                {item.rainProbability}%
              </Label>
            ) : null}
          </View>
        ))}
      </ScrollView>
      {aiAdvice ? (
        <Card
          style={{
            marginBottom: 10,
            backgroundColor: '#F0F9FF',
            borderColor: '#BAE6FD',
            borderWidth: 1,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <Ionicons name="sparkles" size={15} color="#0284C7" />
            <Label size={12} weight="bold" color="#0369A1">
              Lời khuyên du lịch
            </Label>
          </View>
          <Label size={12} color="#0C4A6E" style={{ lineHeight: 18 }}>
            {aiAdvice}
          </Label>
        </Card>
      ) : null}
      <Button title="Lên lịch trình" icon="calendar-outline" onPress={startCreate} />
      <Card style={{ marginTop: 9 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Label size={12} color={colors.primaryDark}>
            Lịch trình sắp tới
          </Label>
          <Label size={12} color={colors.primaryDark}>
            {itineraries.length} lịch
          </Label>
        </View>
        {itineraries.length === 0 ? (
          <Label size={12} color={colors.muted} style={{ marginTop: 10 }}>
            Chưa có lịch trình sắp tới.
          </Label>
        ) : null}
        {itineraries.map((itinerary, index) => (
          <Pressable
            key={itinerary.id}
            onPress={() => navigate('itineraryDetail', itinerary.id)}
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 10,
              paddingTop: index ? 10 : 0,
              borderTopWidth: index ? 1 : 0,
              borderColor: colors.border,
            }}
          >
            <View>
              <Label weight="bold">{itinerary.title}</Label>
              <Label size={12} color={colors.muted}>
                {formatVietnamDate(itinerary.date)} · {itinerary.duration} ngày ·{' '}
                {itinerary.stops.length} điểm đến · {itinerary.pace}
              </Label>
            </View>
            <Ionicons name="arrow-forward-circle" size={26} color={colors.primaryDark} />
          </Pressable>
        ))}
      </Card>
      <SectionTitle title="Gợi ý địa điểm" action="Xem tất cả" onAction={() => tab('explore')} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12 }}
        style={{ flexGrow: 0, marginBottom: 8 }}
      >
        {recommendedPlaces.map((place) => (
          <Pressable
            key={place.id}
            onPress={() => navigate('place', place.id)}
            style={{
              width: 152,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 16,
              padding: 8,
            }}
          >
            <PlacePhoto source={place.image} name={place.name} height={100} />
            <View style={{ marginTop: 8 }}>
              <Label weight="bold" size={13} style={{ height: 39 }}>
                {place.name}
              </Label>
              <Label size={11} color={colors.muted}>
                {place.area}
              </Label>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {recommendedPlaces.length === 0 ? <Label color={colors.muted}>{placesLoading ? 'Đang tải điểm đến...' : placesError ?? 'Chưa có điểm đến.'}</Label> : null}
      <SectionTitle title="Thử thách di sản" action="Xem thử thách" onAction={() => tab('game')} />
      <Card onPress={() => tab('game')}>
        <Label weight="bold">Khám phá kiến thức Đà Nẵng</Label>
        <Label size={12} color={colors.primaryDark}>Chọn thử thách theo địa điểm và tích điểm.</Label>
      </Card>
    </Screen>
  );
}
