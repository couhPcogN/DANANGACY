import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, View } from 'react-native';
import {
  Button,
  Card,
  Field,
  Header,
  InfoBanner,
  Label,
  Pill,
  PlacePhoto,
  PlaceRow,
  Screen,
  SectionTitle,
  Tabs,
} from '../../../shared/components';
import { colors } from '../../../theme';
import { InteractiveMap } from '../components/InteractiveMap';
import { useExploreViewModel } from '../viewmodels/useExploreViewModel';

export function ExploreScreen() {
  const {
    tab,
    mapPlaces,
    mapMarkers,
    selectedMapPin,
    danangCenter,
    resetTrigger,
    mapSearchQuery,
    setMapSearchQuery,
    mapSearchResults,
    isSearchingMap,
    mapSearchMessage,
    searchLocationOnMap,
    clearMapSearch,
    selectSearchResult,
    selectMapPin,
    resetMapCamera,
    openDirections,
    openOsmCopyright,
    externalResultsAttribution,
    isOsmAttribution,
    place,
    placeFound,
    saved,
    route,
    navigate,
    back,
    toggleFavorite,
    query,
    setQuery,
    filter,
    setFilter,
    visible,
    categoryFilter,
    setCategoryFilter,
    categories,
    aiGuide,
  } = useExploreViewModel();

  if (route.name === 'explore')
    return (
      <Screen bottom={<Tabs active="explore" />} tabs>
        <Header
          title="Khám phá"
          subtitle="Tìm những điểm đến thú vị tại Đà Nẵng"
          actionIcon="map-outline"
          actionAccessibilityLabel="Bản đồ"
          action={() => navigate('map')}
        />
        <Field
          label=""
          value={query}
          onChangeText={setQuery}
          placeholder="Tìm kiếm địa điểm..."
          icon="search-outline"
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
          style={{ flexGrow: 0, marginBottom: 10 }}
        >
          {['Tất cả', 'Trong nhà', 'Ngoài trời'].map((x) => (
            <Pill key={x} title={x} selected={filter === x} onPress={() => setFilter(x)} />
          ))}
        </ScrollView>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
          style={{ flexGrow: 0, marginBottom: 10 }}
        >
          {['Tất cả', ...categories].map((category) => (
            <Pill
              key={category}
              title={category}
              selected={categoryFilter === category}
              onPress={() => setCategoryFilter(category)}
            />
          ))}
        </ScrollView>
        <SectionTitle title="Điểm đến nổi bật" action={`${visible.length} địa điểm`} />
        {visible.length ? (
          visible.map((place) => (
            <PlaceRow key={place.id} place={place} onPress={() => navigate('place', place.id)} />
          ))
        ) : (
          <Card>
            <Label color={colors.muted}>Không tìm thấy địa điểm phù hợp.</Label>
          </Card>
        )}
      </Screen>
    );

  if (route.name === 'map')
    return (
      <Screen bottom={<Tabs active="explore" />} tabs>
        <Header
          title="Bản đồ"
          subtitle={`${mapPlaces.length} điểm di sản tại Đà Nẵng`}
          onBack={back}
          actionIcon="locate-outline"
          actionAccessibilityLabel="Đặt lại góc nhìn"
          action={resetMapCamera}
        />
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field
              label=""
              value={mapSearchQuery}
              onChangeText={setMapSearchQuery}
              placeholder="Tìm địa điểm trên bản đồ..."
              icon="search-outline"
              returnKeyType="search"
              onSubmitEditing={searchLocationOnMap}
            />
          </View>
          <Button
            title={isSearchingMap ? 'Đang tìm' : 'Tìm'}
            onPress={searchLocationOnMap}
            disabled={isSearchingMap}
            style={{ minHeight: 49, paddingHorizontal: 14 }}
          />
          {mapSearchQuery ? (
            <Button
              title="Xóa"
              kind="outline"
              onPress={clearMapSearch}
              style={{ minHeight: 49, paddingHorizontal: 12 }}
            />
          ) : null}
        </View>
        <Label size={11} color={colors.muted} style={{ marginTop: 2, marginBottom: 8 }}>
          Chỉ tìm kiếm tên địa điểm công cộng. Không nhập thông tin cá nhân hoặc dữ liệu bí mật.
        </Label>
        {mapSearchMessage ? (
          <InfoBanner icon="information-circle-outline">{mapSearchMessage}</InfoBanner>
        ) : null}
        {mapSearchResults.length > 1 ? (
          <Card style={{ marginBottom: 12 }}>
            <Label size={12} weight="bold" style={{ marginBottom: 8 }}>
              Kết quả tìm kiếm ({mapSearchResults.length})
            </Label>
            {mapSearchResults.map((res, idx) => (
              <Pressable
                key={`${res.lat}-${res.lng}-${idx}`}
                onPress={() => selectSearchResult(res)}
                style={{ paddingVertical: 8 }}
              >
                <Label size={13} weight="medium" color={colors.primaryDark}>
                  {res.displayName}
                </Label>
              </Pressable>
            ))}
            {externalResultsAttribution ? (
              <View
                style={{
                  marginTop: 6,
                  paddingTop: 6,
                  borderTopWidth: 1,
                  borderTopColor: colors.border,
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: 6,
                  alignItems: 'center',
                }}
              >
                <Label size={11} color={colors.muted}>
                  {externalResultsAttribution}
                </Label>
                {isOsmAttribution(externalResultsAttribution) ? (
                  <Pressable accessibilityRole="link" onPress={openOsmCopyright}>
                    <Label size={11} color={colors.primaryDark}>
                      Bản quyền OpenStreetMap
                    </Label>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </Card>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 7, marginBottom: 10 }}>
          {['Tất cả', 'Trong nhà', 'Ngoài trời'].map((x) => (
            <Pill key={x} title={x} selected={filter === x} onPress={() => setFilter(x)} />
          ))}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
          style={{ flexGrow: 0, marginBottom: 10 }}
        >
          {['Tất cả', ...categories].map((category) => (
            <Pill
              key={category}
              title={category}
              selected={categoryFilter === category}
              onPress={() => setCategoryFilter(category)}
            />
          ))}
        </ScrollView>
        <InteractiveMap
          markers={mapMarkers}
          selectedPin={selectedMapPin}
          defaultCenter={danangCenter}
          resetTrigger={resetTrigger}
          onSelectPin={selectMapPin}
        />
        {selectedMapPin ? (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Pill
                title={selectedMapPin.isSearchResult ? 'Điểm tìm kiếm' : 'Di sản Đà Nẵng'}
                tone={selectedMapPin.isSearchResult ? 'blue' : 'orange'}
              />
            </View>
            <Label size={16} weight="bold">
              {selectedMapPin.title}
            </Label>
            <Label size={12} color={colors.muted} style={{ marginTop: 4, marginBottom: 8 }}>
              {selectedMapPin.subtitle}
            </Label>
            {selectedMapPin.isSearchResult && selectedMapPin.attribution ? (
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: 6,
                  alignItems: 'center',
                  marginBottom: 10,
                }}
              >
                <Label size={11} color={colors.muted}>
                  {selectedMapPin.attribution}
                </Label>
                {isOsmAttribution(selectedMapPin.attribution) ? (
                  <Pressable accessibilityRole="link" onPress={openOsmCopyright}>
                    <Label size={11} color={colors.primaryDark}>
                      Bản quyền OpenStreetMap
                    </Label>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                title="Chỉ đường"
                icon="navigate-outline"
                onPress={() => openDirections(selectedMapPin.lat, selectedMapPin.lng)}
                style={{ flex: 1, minHeight: 42 }}
              />
              {selectedMapPin.placeId ? (
                <Button
                  title="Xem chi tiết"
                  kind="secondary"
                  onPress={() => navigate('place', selectedMapPin.placeId)}
                  style={{ flex: 1, minHeight: 42 }}
                />
              ) : null}
            </View>
          </Card>
        ) : mapMarkers.length > 0 ? (
          <Card>
            <Label weight="bold">Tổng quan Đà Nẵng</Label>
            <Label size={12} color={colors.muted} style={{ marginTop: 4 }}>
              Chạm vào một điểm đánh dấu trên bản đồ để xem thông tin hoặc mở chỉ đường Google Maps.
            </Label>
          </Card>
        ) : (
          <Card>
            <Label color={colors.muted}>Không có địa điểm phù hợp bộ lọc.</Label>
          </Card>
        )}
      </Screen>
    );

  if (!placeFound || !place) {
    return (
      <Screen bottom={<Button title="Quay lại khám phá" onPress={() => tab('explore')} />}>
        <Header title="Địa điểm không tồn tại" onBack={back} />
        <Card>
          <Label weight="bold">Không tìm thấy địa điểm</Label>
          <Label size={13} color={colors.muted} style={{ marginTop: 8 }}>
            Địa điểm trong liên kết không còn hoặc ID không hợp lệ.
          </Label>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      bottom={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            title={saved ? 'Đã lưu địa điểm' : 'Lưu địa điểm'}
            icon={saved ? 'heart' : 'heart-outline'}
            onPress={() => toggleFavorite(place.id)}
            style={{ flex: 1 }}
          />
          <Button
            title="Xem bản đồ"
            kind="secondary"
            icon="map-outline"
            onPress={() => navigate('map', place.id)}
            style={{ flex: 1 }}
          />
        </View>
      }
    >
      <Header
        title="Chi tiết địa điểm"
        onBack={back}
        actionIcon={saved ? 'heart' : 'heart-outline'}
        action={() => toggleFavorite(place.id)}
      />
      <PlacePhoto
        source={place.id === 'bao-tang-dn' ? undefined : place.image}
        name={place.name}
        height={176}
      />
      <Label size={21} weight="bold" style={{ marginTop: 16, marginBottom: 12 }}>
        {place.name}
      </Label>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        <Pill
          title={place.space === 'INDOOR' ? 'Trong nhà' : 'Ngoài trời'}
          tone={place.space === 'INDOOR' ? 'green' : 'blue'}
        />
        <Pill title={place.category} tone="orange" />
        {place.characteristics.slice(0, 2).map((characteristic) => (
          <Pill key={characteristic} title={characteristic} />
        ))}
      </View>
      {place.id === 'cham' ? (
        <Label color={colors.muted} style={{ marginBottom: 14 }}>
          {place.description}
        </Label>
      ) : null}
      {aiGuide ? (
        <Card style={{ backgroundColor: '#F0F9FF', borderColor: '#BAE6FD', borderWidth: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <Ionicons name="sparkles" size={16} color="#0284C7" />
            <Label weight="bold" size={15} color="#0369A1">
              Gemini 3.8 Flash · Thuyết minh di sản
            </Label>
          </View>
          <Label color="#0C4A6E" style={{ lineHeight: 20 }}>
            {aiGuide}
          </Label>
        </Card>
      ) : null}
      <Card>
        <Label weight="bold" size={16}>
          {place.id === 'cham' ? 'Giới thiệu' : 'Thông tin tham quan'}
        </Label>
        {place.id !== 'cham' ? (
          <>
            <Label style={{ marginTop: 10 }}>{place.address}</Label>
            <Label color={colors.muted}>Giờ: Kiểm tra trước khi đi</Label>
            <Label color={colors.muted}>Vé: Kiểm tra trước khi đi</Label>
          </>
        ) : (
          <Label color={colors.muted} style={{ marginTop: 10 }}>
            Bảo tàng Điêu khắc Chăm là nơi trưng bày và bảo tồn những tác phẩm điêu khắc đặc sắc của
            văn hóa Chăm. Với không gian trong nhà, du khách có thể chiêm ngưỡng các hiện vật, tìm
            hiểu về nghệ thuật, tín ngưỡng và những câu chuyện đằng sau từng tác phẩm.
          </Label>
        )}
      </Card>
      {place.id !== 'cham' ? (
        <Card>
          <Label weight="bold" size={16}>
            Giới thiệu
          </Label>
          <Label color={colors.muted} style={{ marginTop: 10 }}>
            {place.description}
          </Label>
        </Card>
      ) : null}
      <Card>
        <Label weight="bold" size={16}>
          Lịch sử
        </Label>
        <Label color={colors.muted} style={{ marginTop: 9 }}>
          Khám phá câu chuyện di sản của {place.name} trong hành trình Đà Nẵng.
        </Label>
      </Card>
    </Screen>
  );
}
