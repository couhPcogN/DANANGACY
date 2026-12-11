import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';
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
  Progress,
  Screen,
  SectionTitle,
  Tabs,
} from '../../../shared/components';
import { images } from '../../../config/images';
import { colors } from '../../../theme';
import { StopCard } from '../components/StopCard';
import { ItineraryStopsEditor } from '../components/ItineraryStopsEditor';
import { ItinerarySummary } from '../components/ItinerarySummary';
import { DatePickerField, TimePickerField } from '../components/DateTimeFields';
import { ConflictResolutionModal } from '../components/ConflictResolutionModal';
import { useItineraryViewModel } from '../viewmodels/useItineraryViewModel';
import { formatDayLabel, formatVietnamDate } from '../../../shared/utils/date';

export function ItineraryScreen() {
  const {
    tab,
    availablePlaces,
    favoritePlaces,
    draftStopViews,
    selectedStopViews,
    hasWeatherWarning,
    weatherPlace,
    replacementPlace,
    museumPlace,
    setFirstStart,
    setLastEnd,
    creationWindow,
    togglePlace,
    addFavoritePlace,
    reviewDraft,
    continueFromInfo,
    submitDraft,
    submitEdit,
    route,
    back,
    navigate,
    itineraries,
    draft,
    startCreate,
    startEdit,
    cancelEdit,
    notify,
    replaceSonTra,
    filter,
    setFilter,
    search,
    setSearch,
    editingTime,
    selectedStop,
    visitedPlaceIds,
    toggleVisited,
    selectedItinerary,
    selectedItineraryFound,
    setItinerary,
    beginTimeEdit,
    timeEditor,
    selectedPreferences,
    togglePreference,
    removeDraftStop,
    deleteItinerary,
    isSaving,
    isDeleting,
    isAISuggesting,
    applyAISuggestion,
    isRemoteRefreshing,
    remoteRefreshError,
    refreshRemoteItineraries,
    conflictModalVisible,
    conflictItinerary,
    conflictRemoteItem,
    isLoadingConflictRemote,
    conflictRemoteError,
    isResolvingConflict,
    openConflictResolution,
    closeConflictResolution,
    resolveConflictKeepLocal,
    resolveConflictUseServer,
    retryFetchConflictRemote,
  } = useItineraryViewModel();

  if (route.name === 'itinerary')
    return (
      <Screen bottom={<Tabs active="itinerary" />} tabs>
        <Header
          title="Lịch trình của tôi"
          subtitle="Lưu giữ những hành trình đáng nhớ"
          action={refreshRemoteItineraries}
          actionIcon="refresh-outline"
          actionAccessibilityLabel="Làm mới từ máy chủ"
        />
        {isRemoteRefreshing ? (
          <InfoBanner tone="blue" icon="sync-outline">
            Đang đồng bộ lịch trình với máy chủ...
          </InfoBanner>
        ) : null}
        {remoteRefreshError ? (
          <InfoBanner tone="orange" icon="cloud-offline-outline">
            {remoteRefreshError}
          </InfoBanner>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
          <Pill
            title={`Sắp tới · ${itineraries.length}`}
            selected={filter === 'Sắp tới'}
            onPress={() => setFilter('Sắp tới')}
          />
          <Pill
            title="Đã hoàn thành · 0"
            selected={filter === 'Đã hoàn thành'}
            onPress={() => setFilter('Đã hoàn thành')}
          />
        </View>
        {filter === 'Sắp tới' ? (
          itineraries.length ? (
            itineraries.map((itinerary) => (
              <Card
                key={itinerary.id}
                onPress={() => navigate('itineraryDetail', itinerary.id)}
                accessibilityLabel={`Xem chi tiết lịch trình ${itinerary.title}`}
              >
                <PlacePhoto source={images.daNang} name={itinerary.title} height={150} />
                <View
                  style={{
                    marginTop: 10,
                    marginBottom: 7,
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Pill title="Sắp tới" selected />
                  {itinerary.syncStatus === 'synced' ? (
                    <Pill title="Đã đồng bộ" tone="green" />
                  ) : itinerary.syncStatus === 'pending' ? (
                    <Pill title="Đang đồng bộ..." tone="blue" />
                  ) : itinerary.syncStatus === 'conflict' ? (
                    <Pill title="Xung đột" tone="orange" />
                  ) : itinerary.syncStatus === 'error' ? (
                    <Pill title="Lỗi đồng bộ" tone="orange" />
                  ) : (
                    <Pill title="Trên thiết bị" tone="gray" />
                  )}
                </View>
                <ItinerarySummary itinerary={itinerary} />
                {itinerary.syncStatus === 'conflict' ? (
                  <Button
                    title="Xử lý xung đột"
                    kind="primary"
                    icon="git-compare-outline"
                    onPress={() => openConflictResolution(itinerary)}
                    style={{ marginTop: 8 }}
                  />
                ) : null}
                <Button
                  title={isDeleting ? 'Đang xóa...' : 'Xóa'}
                  kind="outline"
                  icon="trash-outline"
                  disabled={isDeleting}
                  onPress={() => deleteItinerary(itinerary.id)}
                  style={{ marginTop: 8 }}
                />
              </Card>
            ))
          ) : (
            <Card>
              <Label weight="bold">Chưa có lịch trình sắp tới</Label>
              <Label size={12} color={colors.muted} style={{ marginTop: 6 }}>
                Tạo lịch trình để bắt đầu hành trình của bạn.
              </Label>
            </Card>
          )
        ) : (
          <Card>
            <Label color={colors.muted}>Chưa có lịch trình đã hoàn thành.</Label>
          </Card>
        )}
        <Button
          title="Tạo lịch trình mới"
          icon="add-outline"
          onPress={startCreate}
          style={{ marginTop: 20 }}
        />
        <ConflictResolutionModal
          visible={conflictModalVisible}
          localItinerary={conflictItinerary}
          remoteItinerary={conflictRemoteItem}
          isLoading={isLoadingConflictRemote}
          error={conflictRemoteError}
          isResolving={isResolvingConflict}
          onKeepLocal={resolveConflictKeepLocal}
          onUseServer={resolveConflictUseServer}
          onResolveLater={closeConflictResolution}
          onRetryFetch={retryFetchConflictRemote}
        />
      </Screen>
    );

  if (route.name === 'itineraryInfo')
    return (
      <Screen bottom={<Button title="Tiếp tục" icon="arrow-forward" onPress={continueFromInfo} />}>
        <Header title="Thông tin chuyến đi" onBack={back} />
        <Label size={12} color={colors.primaryDark} weight="bold">
          Bước 1/3 · Tạo lịch trình
        </Label>
        <Progress step={1} total={3} />
        <Label size={21} weight="bold" style={{ marginVertical: 12 }}>
          Chuyến đi của bạn
        </Label>
        <Label color={colors.muted} style={{ marginBottom: 20 }}>
          Bắt đầu với tên và thời gian. Bạn có thể chỉnh sửa sau khi lưu.
        </Label>
        <Field
          label="Tên lịch trình"
          value={draft.title}
          onChangeText={(v) => setItinerary({ title: v })}
          icon="pencil-outline"
        />
        <DatePickerField
          label="Ngày khởi hành (DD/MM/YYYY)"
          value={draft.date}
          onChangeText={(v) => setItinerary({ date: v })}
        />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <TimePickerField
              label="Giờ bắt đầu"
              value={creationWindow.start}
              onChangeText={setFirstStart}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TimePickerField
              label="Giờ kết thúc"
              value={creationWindow.end}
              onChangeText={setLastEnd}
            />
          </View>
        </View>
        <SectionTitle title="Thời lượng" />
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          {[1, 2, 3].map((n) => (
            <Pill
              key={n}
              title={`${n} ngày`}
              selected={draft.duration === n}
              onPress={() => setItinerary({ duration: n })}
            />
          ))}
        </View>
        <InfoBanner>
          Giờ bắt đầu và kết thúc áp dụng cho ngày đầu và ngày cuối (06:00–22:00). Nếu hôm nay còn dưới 30 phút tham quan, mặc định là sáng mai.
        </InfoBanner>
      </Screen>
    );

  if (route.name === 'itineraryPreferences')
    return (
      <Screen
        bottom={
          <View style={{ gap: 8 }}>
            <Button
              title={isAISuggesting ? 'Đang gợi ý...' : 'Gợi ý AI ✨'}
              icon="sparkles-outline"
              disabled={isAISuggesting}
              onPress={applyAISuggestion}
            />
            <Button
              title="Chọn thủ công"
              kind="secondary"
              icon="arrow-forward"
              disabled={isAISuggesting}
              onPress={() => navigate('itineraryPlaces')}
            />
          </View>
        }
      >
        <Header title="Sở thích & nhịp độ" onBack={back} />
        <Label size={12} color={colors.primaryDark} weight="bold">
          Bước 2/3 · Tạo lịch trình
        </Label>
        <Progress step={2} total={3} />
        <Label size={21} weight="bold" style={{ marginVertical: 13 }}>
          Bạn muốn trải nghiệm gì?
        </Label>
        <Label color={colors.muted} style={{ marginBottom: 14 }}>
          Chọn một hoặc nhiều sở thích để gợi ý điểm đến và sắp xếp lịch trình phù hợp.
        </Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 25 }}>
          {['Di sản & văn hóa', 'Bảo tàng', 'Thiên nhiên', 'Kiến trúc', 'Cảnh quan đô thị'].map(
            (x) => (
              <Pill
                key={x}
                title={x}
                selected={selectedPreferences.includes(x)}
                onPress={() => togglePreference(x)}
              />
            ),
          )}
        </View>
        <SectionTitle title="Nhịp độ khám phá" />
        <Label color={colors.muted} size={13} style={{ marginBottom: 14 }}>
          Số điểm/ngày chỉ là gợi ý, không giới hạn lựa chọn.
        </Label>
        {(['Thư thả', 'Cân bằng', 'Năng động'] as const).map((p, i) => (
          <Card
            key={p}
            onPress={() => setItinerary({ pace: p })}
            style={
              draft.pace === p
                ? { backgroundColor: colors.warm, borderColor: colors.warmBorder }
                : undefined
            }
          >
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Ionicons
                name={(['cafe-outline', 'footsteps-outline', 'flash-outline'] as const)[i]}
                size={23}
                color={draft.pace === p ? colors.primaryDark : colors.ink}
              />
              <View>
                <Label weight="bold" color={draft.pace === p ? colors.primaryDark : colors.ink}>
                  {p}
                </Label>
                <Label size={12} color={colors.muted}>
                  Khoảng {[3, 4, 5][i]} điểm/ngày ·{' '}
                  {['Có thời gian nghỉ', 'Đa dạng trải nghiệm', 'Khám phá nhiều hơn'][i]}
                </Label>
              </View>
            </View>
          </Card>
        ))}
      </Screen>
    );

  if (route.name === 'itineraryPlaces') {
    return (
      <Screen
        bottom={
          <Button title={`Xem lại lịch trình · ${draft.stops.length} điểm`} onPress={reviewDraft} />
        }
      >
        <Header title="Chọn điểm đến" onBack={back} />
        <Label size={12} color={colors.primaryDark} weight="bold">
          Bước 3/3 · Tạo lịch trình
        </Label>
        <Progress step={3} total={3} />
        <SectionTitle
          title={`${availablePlaces.length} điểm đến`}
          action={`Đã chọn ${draft.stops.length}`}
        />
        <Field
          label=""
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm điểm đến"
          icon="search-outline"
        />
        <Label size={12} color={colors.muted} style={{ marginBottom: 10 }}>
          Ảnh / tên: xem chi tiết · Vòng tròn: chọn điểm đến
        </Label>
        {availablePlaces.map((p) => (
          <PlaceRow
            key={p.id}
            place={p}
            selected={draft.stops.some((s) => s.placeId === p.id)}
            trailing={
              draft.stops.some((s) => s.placeId === p.id)
                ? 'checkmark-circle-outline'
                : 'ellipse-outline'
            }
            onPress={() => togglePlace(p.id)}
          />
        ))}
      </Screen>
    );
  }

  if (route.name === 'itineraryReview')
    return (
      <Screen
        bottom={
          <Button
            title={isSaving ? 'Đang lưu...' : 'Lưu lịch trình'}
            icon="bookmark-outline"
            disabled={isSaving}
            onPress={submitDraft}
          />
        }
      >
        <Header title="Xem lại lịch trình" onBack={back} />
        <Pill title="Xem lại & xác nhận trước khi lưu" selected />
        <View style={{ marginTop: 15 }}>
          <ItinerarySummary itinerary={draft} />
        </View>
        <Card>
          <Label weight="bold">{formatDayLabel(1, draft.date)}</Label>
        </Card>
        <Label size={13} color={colors.muted} style={{ marginBottom: 14 }}>
          Khung giờ gợi ý · Chỉnh sửa trước khi lưu
        </Label>
        <ItineraryStopsEditor
          stops={draftStopViews}
          onEdit={beginTimeEdit}
          onRemove={removeDraftStop}
          editing={editingTime}
          editingIndex={selectedStop}
          timeEditor={timeEditor}
        />
        <InfoBanner>
          Chỉnh sửa khung giờ gợi ý trước khi lưu. Thời gian bạn áp dụng sẽ được giữ nguyên.
        </InfoBanner>
      </Screen>
    );

  if (route.name === 'itinerarySaved')
    return (
      <Screen
        bottom={
          <View style={{ gap: 8 }}>
            <Button
              title="Xem lịch trình"
              icon="arrow-forward"
              onPress={() => navigate('itineraryDetail', route.id ?? draft.id)}
            />
            <Button title="Về trang chủ" kind="outline" onPress={() => tab('home')} />
          </View>
        }
      >
        <Header title="Hoàn tất lịch trình" onBack={() => tab('itinerary')} />
        <View style={{ alignItems: 'center', marginTop: 24 }}>
          <Ionicons name="checkmark-circle-outline" size={90} color={colors.success} />
          <Label size={25} weight="bold" style={{ marginTop: 16 }}>
            Lịch trình đã sẵn sàng!
          </Label>
          <Label color={colors.muted} style={{ textAlign: 'center', marginTop: 10 }}>
            Chuyến đi của bạn đã được lập và lưu. Cùng chờ một ngày khám phá Đà Nẵng nhé!
          </Label>
        </View>
        <Card style={{ marginTop: 24 }}>
          <Pill title="Đã lưu" tone="green" />
          <View style={{ marginTop: 10 }}>
            <ItinerarySummary itinerary={draft} />
          </View>
          {draftStopViews.map((s, i) => (
            <Label key={i} style={{ marginVertical: 5 }}>
              {i + 1}
              {'.  '}
              {s.name}
            </Label>
          ))}
        </Card>
      </Screen>
    );

  if (
    [
      'itineraryDetail',
      'itineraryEdit',
      'itineraryEditPlaces',
      'weather',
      'replacement',
      'replacementConfirm',
    ].includes(route.name) &&
    !selectedItineraryFound
  ) {
    return (
      <Screen bottom={<Tabs active="itinerary" />} tabs>
        <Header title="Lịch trình không tồn tại" onBack={() => tab('itinerary')} />
        <Card>
          <Label weight="bold">Không tìm thấy lịch trình</Label>
          <Label size={13} color={colors.muted} style={{ marginTop: 8 }}>
            Lịch trình trong liên kết không tồn tại hoặc đã bị thay đổi.
          </Label>
        </Card>
      </Screen>
    );
  }

  if (route.name === 'itineraryDetail')
    return (
      <Screen
        bottom={
          <View style={{ gap: 8 }}>
            <Button
              title="Chỉnh sửa lịch trình"
              kind="secondary"
              icon="pencil-outline"
              disabled={isDeleting}
              onPress={() => startEdit(selectedItinerary.id)}
            />
            <Button
              title={isDeleting ? 'Đang xóa...' : 'Xóa lịch trình này'}
              kind="outline"
              icon="trash-outline"
              disabled={isDeleting}
              onPress={() => deleteItinerary(selectedItinerary.id)}
            />
          </View>
        }
      >
        <Header
          title="Chi tiết lịch trình"
          onBack={() => tab('itinerary')}
          actionIcon="ellipsis-horizontal"
          action={() => startEdit(selectedItinerary.id)}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <Pill title="Đã lưu" tone="green" />
          {selectedItinerary.syncStatus === 'synced' ? (
            <Pill title="Đã đồng bộ" tone="green" />
          ) : selectedItinerary.syncStatus === 'pending' ? (
            <Pill title="Đang đồng bộ..." tone="blue" />
          ) : selectedItinerary.syncStatus === 'conflict' ? (
            <Pill title="Xung đột phiên bản" tone="orange" />
          ) : selectedItinerary.syncStatus === 'error' ? (
            <Pill title="Lỗi đồng bộ" tone="orange" />
          ) : (
            <Pill title="Trên thiết bị" tone="gray" />
          )}
          <Pill title={`${selectedItinerary.stops.length} điểm đến`} selected />
        </View>
        {selectedItinerary.syncStatus === 'conflict' ? (
          <View style={{ gap: 8, marginVertical: 8 }}>
            <InfoBanner tone="orange" icon="alert-circle-outline">
              Xung đột phiên bản: Lịch trình đã được thay đổi trên máy chủ. Bản sửa đổi của bạn đang
              được lưu an toàn trên thiết bị.
            </InfoBanner>
            <Button
              title="Xem và xử lý xung đột"
              kind="primary"
              icon="git-compare-outline"
              onPress={() => openConflictResolution(selectedItinerary)}
            />
          </View>
        ) : selectedItinerary.syncStatus === 'error' ? (
          <InfoBanner tone="orange" icon="cloud-offline-outline">
            Chưa thể đồng bộ với máy chủ. Bản lưu trên thiết bị của bạn vẫn an toàn.
          </InfoBanner>
        ) : null}
        <ItinerarySummary itinerary={selectedItinerary} />
        {hasWeatherWarning ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Xem gợi ý thay thế"
            onPress={() => navigate('weather', selectedItinerary.id)}
          >
            <InfoBanner tone="blue" icon="rainy-outline">
              {formatVietnamDate(selectedItinerary.date)} · 27–30°C · Có thể mưa 14:00–16:00 tại Sơn
              Trà. Xem gợi ý thay thế
            </InfoBanner>
          </Pressable>
        ) : (
          <InfoBanner tone="green">
            Lịch trình đã được cập nhật. Khung giờ của bạn được giữ nguyên.
          </InfoBanner>
        )}
        <Card>
          <Label weight="bold" color={colors.primaryDark}>
            {formatDayLabel(1, selectedItinerary.date)}
          </Label>
        </Card>
        <SectionTitle
          title={
            visitedPlaceIds.length
              ? `Ngày 1 · ${selectedItinerary.stops.length} điểm · Đã đến ${visitedPlaceIds.length}`
              : `Ngày 1 · ${selectedItinerary.stops.length} điểm đến`
          }
        />
        {selectedStopViews.map((s, i) => (
          <StopCard
            key={`${s.placeId}-${i}`}
            stop={s}
            onPress={() => navigate('place', s.placeId)}
            onCheck={() => toggleVisited(s.placeId)}
            checked={visitedPlaceIds.includes(s.placeId)}
          />
        ))}
        <Label size={12} color={colors.muted} style={{ marginBottom: 4 }}>
          Chạm vào điểm đến để xem chi tiết · Tick ✓ để đánh dấu đã đến
        </Label>
        <ConflictResolutionModal
          visible={conflictModalVisible}
          localItinerary={conflictItinerary}
          remoteItinerary={conflictRemoteItem}
          isLoading={isLoadingConflictRemote}
          error={conflictRemoteError}
          isResolving={isResolvingConflict}
          onKeepLocal={resolveConflictKeepLocal}
          onUseServer={resolveConflictUseServer}
          onResolveLater={closeConflictResolution}
          onRetryFetch={retryFetchConflictRemote}
        />
      </Screen>
    );

  if (route.name === 'itineraryEdit')
    return (
      <Screen
        bottom={
          <View style={{ gap: 8 }}>
            <Button
              title={isSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
              icon="checkmark"
              disabled={isSaving}
              onPress={submitEdit}
            />
            <Button
              title="Hủy thay đổi"
              kind="secondary"
              disabled={isSaving}
              onPress={cancelEdit}
            />
          </View>
        }
      >
        <Header title="Chỉnh sửa lịch trình" onBack={cancelEdit} />
        <Field
          label="Tên lịch trình"
          value={draft.title}
          onChangeText={(v) => setItinerary({ title: v })}
        />
        <DatePickerField
          label="Ngày khởi hành"
          value={draft.date}
          onChangeText={(v) => setItinerary({ date: v })}
        />
        <SectionTitle title="Điểm đến và khung giờ" />
        <ItineraryStopsEditor
          stops={draftStopViews}
          onEdit={beginTimeEdit}
          onRemove={removeDraftStop}
          editing={editingTime}
          editingIndex={selectedStop}
          timeEditor={timeEditor}
        />
        <Button
          title="Thêm điểm đến đã lưu"
          kind="outline"
          icon="add"
          onPress={() => navigate('itineraryEditPlaces')}
        />
        <InfoBanner>Chỉ các thay đổi được xác nhận mới cập nhật vào lịch trình của bạn.</InfoBanner>
      </Screen>
    );

  if (route.name === 'itineraryEditPlaces')
    return (
      <Screen bottom={<Button title="Quay lại chỉnh sửa" onPress={back} />}>
        <Header title="Chọn địa điểm đã lưu" onBack={back} />
        {favoritePlaces.map((p) => (
          <PlaceRow key={p.id} place={p} onPress={() => addFavoritePlace(p.id)} />
        ))}
      </Screen>
    );

  if (route.name === 'weather')
    return (
      <Screen
        bottom={
          <View style={{ gap: 8 }}>
            <Button
              title="Xem gợi ý thay thế"
              icon="sync-outline"
              onPress={() => navigate('replacement', route.id)}
            />
            <Button
              title="Giữ nguyên lịch trình"
              kind="secondary"
              onPress={() => navigate('itineraryDetail', route.id)}
            />
          </View>
        }
      >
        <Header title="Cảnh báo mưa" onBack={back} />
        <View
          style={{
            backgroundColor: colors.infoBg,
            borderRadius: 16,
            padding: 16,
            marginTop: 25,
            marginBottom: 18,
          }}
        >
          <Label size={23} weight="bold" color={colors.info}>
            {'☂  Mưa có thể đến'}
          </Label>
          <Label color={colors.info}>
            {formatVietnamDate(selectedItinerary.date)} · 14:00–16:00 · 27°C
          </Label>
          <Label color={colors.info} style={{ marginTop: 12 }}>
            Khả năng mưa 80% tại Sơn Trà, trùng với điểm tham quan ngoài trời của bạn.
          </Label>
        </View>
        <SectionTitle title="Điểm đến bị ảnh hưởng" />
        {weatherPlace ? <PlaceRow place={weatherPlace} onPress={() => navigate('place', 'son-tra')} /> : <Label>Đang cập nhật điểm đến.</Label>}
        <Card>
          <Label weight="bold">{selectedItinerary.title}</Label>
          <Label size={13} color={colors.muted}>
            Các điểm còn lại được giữ nguyên
          </Label>
          <Label size={13} color={colors.muted} style={{ marginTop: 9 }}>
            Chọn một điểm trong nhà để tiếp tục khám phá mà không thay đổi khung giờ.
          </Label>
        </Card>
        <Label size={12} color={colors.muted}>
          Dự báo minh họa cho lịch trình mẫu. Hãy kiểm tra thời tiết thực tế trước khi đi.
        </Label>
      </Screen>
    );

  if ((route.name === 'replacement' || route.name === 'replacementConfirm') && (!weatherPlace || !replacementPlace || !museumPlace)) {
    return <Screen><Header title="Địa điểm chưa sẵn sàng" onBack={back} /><Label>Vui lòng quay lại sau khi tải danh sách điểm đến.</Label></Screen>;
  }

  if (route.name === 'replacement')
    return (
      <Screen
        bottom={
          <Button
            title="Chọn Bảo tàng Đà Nẵng"
            onPress={() => navigate('replacementConfirm', route.id)}
          />
        }
      >
        <Header title="Địa điểm thay thế" onBack={back} />
        <InfoBanner tone="blue" icon="rainy-outline">
          Thay Sơn Trà · {formatVietnamDate(selectedItinerary.date)}, 14:00–16:00. Ưu tiên điểm
          trong nhà vì dự báo mưa.
        </InfoBanner>
        <SectionTitle title="Địa điểm thay thế trong nhà" />
        <PlaceRow
          place={replacementPlace!}
          selected
          onPress={() => navigate('replacementConfirm', route.id)}
          trailing="checkmark-circle-outline"
        />
        <InfoBanner tone="orange">
          Trong nhà, hợp sở thích văn hóa; chưa có trong lịch trình.
        </InfoBanner>
        <SectionTitle title="Đã có trong lịch trình · Không thể chọn" />
        <PlaceRow
          place={museumPlace!}
          onPress={() => notify('Địa điểm này đã có trong lịch trình.')}
        />
        <Label size={12} color={colors.muted}>
          Lọc theo giờ mở cửa, thời gian di chuyển, vị trí và sở thích; phương án minh họa, chưa xác
          minh dữ liệu thực tế.
        </Label>
      </Screen>
    );

  return (
    <Screen
      bottom={
        <View style={{ gap: 8 }}>
          <Button title="Xác nhận thay thế" icon="checkmark" onPress={replaceSonTra} />
          <Button title="Hủy thay thế · Quay lại" kind="secondary" onPress={back} />
        </View>
      }
    >
      <Header title="Xác nhận thay thế" onBack={back} />
      <Label weight="bold" style={{ marginTop: 16 }}>
        {selectedItinerary.title}
      </Label>
      <Pill title={`${formatVietnamDate(selectedItinerary.date)} · 14:00–16:00`} tone="blue" />
      <SectionTitle title="ĐIỂM ĐẾN HIỆN TẠI" />
      {weatherPlace ? <PlaceRow place={weatherPlace} onPress={() => navigate('place', 'son-tra')} /> : <Label>Đang cập nhật điểm đến.</Label>}
      <View style={{ alignItems: 'center' }}>
        <Ionicons name="arrow-down" size={25} color={colors.primaryDark} />
      </View>
      <SectionTitle title="ĐIỂM ĐẾN THAY THẾ" />
      <PlaceRow place={replacementPlace!} selected />
      <InfoBanner tone="green">
        Giữ nguyên khung giờ 14:00–16:00. Hai điểm còn lại không đổi. Chỉ cập nhật khi bạn xác nhận.
      </InfoBanner>
    </Screen>
  );
}
