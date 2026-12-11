import { QuizAnswer } from '../components/QuizAnswer';
import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import {
  Button,
  Card,
  Header,
  InfoBanner,
  Label,
  Pill,
  PlacePhoto,
  Progress,
  Screen,
  SectionTitle,
  Tabs,
} from '../../../shared/components';
import { images } from '../../../config/images';
import { colors } from '../../../theme';
import { RewardsContent } from '../components/RewardsContent';
import { useGameViewModel } from '../viewmodels/useGameViewModel';

export function GameScreen() {
  const {
    tab,
    quiz,
    names,
    selectGameTab,
    openChallenge,
    continueChallenge,
    submitAnswer,
    redeemSelectedReward,
    route,
    navigate,
    back,
    quizIndex,
    quizSelected,
    quizConfirmed,
    quizAnswers,
    quizCompleted,
    points,
    selectAnswer,
    completionAwarded,
    visibleGameTab,
    voucherFilter,
    setVoucherFilter,
    current,
    score,
    displayQuestion,
    backendResult,
    submitting,
    isGuest,
    offers,
    selectedOffer,
    openOfferDetail,
    claimedOfferIds,
    activeClaims,
    usedClaims,
    lastClaim,
    redeeming,
  } = useGameViewModel();

  if (route.name === 'game' || route.name === 'rewards')
    return (
      <Screen bottom={<Tabs active="game" />} tabs>
        <Header
          title="Mini game"
          subtitle={
            visibleGameTab === 'challenge'
              ? 'Khám phá, học hỏi và tích điểm'
              : 'Mỗi trải nghiệm, thêm một phần quà'
          }
        />
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
          <Button
            title="Thử thách"
            kind={visibleGameTab === 'challenge' ? 'secondary' : 'outline'}
            onPress={() => selectGameTab('challenge')}
            style={{ flex: 1, minHeight: 46 }}
          />
          <Button
            title="Phần thưởng"
            kind={visibleGameTab === 'rewards' ? 'secondary' : 'outline'}
            onPress={() => selectGameTab('rewards')}
            style={{ flex: 1, minHeight: 46 }}
          />
        </View>
        {visibleGameTab === 'challenge' ? (
          <>
            <InfoBanner icon="extension-puzzle-outline">
              <Label weight="bold">{points} điểm hiện có</Label>
              {'\n'}Hoàn thành thử thách để nhận thêm điểm.
            </InfoBanner>
            {names.map((name, index) => (
              <Card key={name} style={{ padding: 11, marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="business-outline" size={22} color={colors.ink} />
                  <Label weight="bold">{name}</Label>
                </View>
                <Label
                  size={12}
                  color={colors.primaryDark}
                  style={{ marginTop: 4, marginBottom: 5 }}
                >
                  {index === 0
                    ? quizCompleted
                      ? `Đã hoàn thành · ${quiz.length} câu hỏi`
                      : `Câu ${displayQuestion}/${quiz.length} · Hiện vật Chăm Pa`
                    : `Chưa bắt đầu · ${quiz.length} câu hỏi`}
                </Label>
                {index === 0 ? (
                  <Progress step={displayQuestion} total={quiz.length} compact />
                ) : null}
                <View
                  style={{
                    alignSelf: 'flex-start',
                    backgroundColor: colors.warm,
                    borderRadius: 100,
                    paddingVertical: 4,
                    paddingHorizontal: 10,
                    marginTop: 2,
                  }}
                >
                  <Label size={12} weight="medium" color={colors.primaryDark}>
                    Thưởng lần đầu: 50 điểm
                  </Label>
                </View>
                <Button
                  title={index === 0 ? (quizCompleted ? 'Xem kết quả' : 'Tiếp tục') : 'Bắt đầu'}
                  onPress={() => openChallenge(index)}
                  style={{ marginTop: 7, minHeight: 40 }}
                />
              </Card>
            ))}
          </>
        ) : (
          <RewardsContent
            offers={offers}
            claimedOfferIds={claimedOfferIds}
            isGuest={isGuest}
            onSelectOffer={openOfferDetail}
            points={points}
          />
        )}
      </Screen>
    );

  if (route.name === 'gameIntro')
    return (
      <Screen
        bottom={
          <Button
            title={quizCompleted ? 'Xem kết quả' : 'Tiếp tục thử thách'}
            icon="play-outline"
            onPress={continueChallenge}
          />
        }
      >
        <Header title="Giới thiệu thử thách" onBack={back} />
        <PlacePhoto source={images.chamArtifact} name="Hiện vật Chăm Pa" height={192} />
        <View style={{ marginTop: 16 }}>
          <Pill title={`Đang thực hiện · Câu ${displayQuestion}/${quiz.length}`} selected />
        </View>
        <Label size={21} weight="bold" style={{ marginTop: 16 }}>
          Hiện vật Chăm Pa
        </Label>
        <Label color={colors.muted} style={{ marginTop: 16, marginBottom: 20 }}>
          Quan sát các hiện vật tại Bảo tàng Điêu khắc Chăm và tìm hiểu vẻ đẹp của nghệ thuật điêu
          khắc.
        </Label>
        <Card>
          <Label weight="bold">{quiz.length} câu hỏi · 1 đáp án mỗi câu</Label>
          <Label size={12} color={colors.muted}>
            Không giới hạn thời gian trả lời.
          </Label>
          <Label weight="bold" style={{ marginTop: 15 }}>
            Hoàn thành để nhận 50 điểm
          </Label>
          <Label size={12} color={colors.muted}>
            Chỉ nhận điểm ở lần hoàn thành hợp lệ đầu tiên.
          </Label>
          <Label weight="bold" style={{ marginTop: 15 }}>
            Học từ mỗi câu trả lời
          </Label>
          <Label size={12} color={colors.muted}>
            Xem lại đáp án sau khi kết thúc.
          </Label>
        </Card>
        <Label size={12} color={colors.muted}>
          Tôn trọng hiện vật và nội quy khi tham quan. Không chạm vào tác phẩm trưng bày.
        </Label>
      </Screen>
    );

  if (route.name === 'quiz')
    return (
      <Screen
        bottom={
          <Button
            title={
              quizConfirmed
                ? quizIndex >= quiz.length - 1
                  ? 'Xem kết quả'
                  : 'Câu tiếp theo'
                : 'Xác nhận đáp án'
            }
            disabled={!quizConfirmed && quizSelected === null}
            onPress={submitAnswer}
          />
        }
      >
        <Header
          title="Hiện vật Chăm Pa"
          onBack={back}
          actionIcon="close-outline"
          action={() => tab('game')}
        />
        <Label size={12} weight="bold" color={colors.primaryDark}>
          Câu {quizIndex + 1}/{quiz.length} · Hiện vật Chăm Pa
        </Label>
        <Progress step={quizIndex + 1} total={quiz.length} />
        <PlacePhoto
          source={images.chamMuseum}
          name="Bảo tàng Điêu khắc Chăm"
          height={120}
          style={{ marginTop: 8 }}
        />
        <Label size={16} weight="bold" style={{ marginTop: 17, marginBottom: 12 }}>
          {current.question}
        </Label>
        <Label size={13} color={colors.muted} style={{ marginBottom: 13 }}>
          Chọn một đáp án đúng.
        </Label>
        {current.answers.map((answer, index) => (
          <QuizAnswer
            key={index}
            answer={answer}
            index={index}
            selected={quizSelected === index}
            confirmed={quizConfirmed}
            correct={current.correct >= 0 ? index === current.correct : null}
            onSelect={() => selectAnswer(index)}
          />
        ))}
        {quizConfirmed ? (
          <InfoBanner
            tone={
              current.correct >= 0
                ? quizSelected === current.correct
                  ? 'green'
                  : 'orange'
                : 'blue'
            }
          >
            {current.correct >= 0
              ? quizSelected === current.correct
                ? 'Chính xác! '
                : `Chưa đúng. Đáp án: ${current.answers[current.correct]}. `
              : 'Đã ghi nhận đáp án của bạn. '}
            {current.explanation}
          </InfoBanner>
        ) : (
          <Label size={12} color={colors.muted} style={{ marginTop: 10 }}>
            Chọn một đáp án để tiếp tục.
          </Label>
        )}
      </Screen>
    );

  if (route.name === 'quizResult')
    return (
      <Screen
        bottom={
          <View style={{ gap: 8 }}>
            <Button
              title="Xem lại đáp án"
              icon="book-outline"
              onPress={() => navigate('quizAnswers')}
            />
            <Button title="Về danh sách thử thách" kind="secondary" onPress={() => tab('game')} />
          </View>
        }
      >
        <Header title="Kết quả" onBack={() => tab('game')} />
        <View style={{ alignItems: 'center', marginTop: 22 }}>
          <View
            style={{
              backgroundColor: colors.warm,
              width: 90,
              height: 90,
              borderRadius: 45,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="trophy-outline" size={48} color={colors.primaryDark} />
          </View>
          <Label size={25} weight="bold" style={{ marginTop: 17 }}>
            Bạn đã hoàn thành!
          </Label>
          <Label color={colors.muted} style={{ marginTop: 12 }}>
            Hiện vật Chăm Pa
          </Label>
        </View>
        <Card
          style={{
            backgroundColor: colors.warm,
            borderColor: colors.warmBorder,
            alignItems: 'center',
            marginTop: 24,
            padding: 18,
          }}
        >
          <Label size={38} weight="bold">
            {score}/{quiz.length}
          </Label>
          <Label>câu trả lời chính xác</Label>
          <Label color={colors.primaryDark} weight="bold" style={{ marginTop: 10 }}>
            {submitting
              ? 'Đang đồng bộ kết quả với máy chủ...'
              : isGuest
                ? completionAwarded > 0
                  ? `+${completionAwarded} điểm di sản · Chế độ khách (mô phỏng)`
                  : 'Đã nhận thưởng mô phỏng · Không cộng điểm lần xem lại'
                : backendResult
                  ? backendResult.points_awarded > 0
                    ? `+${backendResult.points_awarded} điểm di sản · Đã xác nhận từ máy chủ`
                    : backendResult.message || 'Đã nhận thưởng · Không cộng điểm lần làm lại'
                  : completionAwarded > 0
                    ? `+${completionAwarded} điểm di sản (Ngoại tuyến)`
                    : 'Đã hoàn thành · Ngoại tuyến'}
          </Label>
        </Card>
        <Card>
          <Label weight="bold">
            {isGuest
              ? `Điểm hiện có: ${points} (Mô phỏng)`
              : backendResult
                ? `Số dư ví máy chủ: ${points} điểm`
                : `Điểm hiện có: ${points}`}
          </Label>
          <Label size={12} color={colors.muted}>
            {isGuest
              ? completionAwarded > 0
                ? 'Bạn đang trải nghiệm ở chế độ khách. Đăng nhập để lưu kết quả và nhận điểm thưởng thực tế trên máy chủ.'
                : 'Chế độ khách: Điểm thưởng chỉ được ghi nhận một lần trong phiên chơi.'
              : backendResult
                ? backendResult.points_awarded > 0
                  ? 'Kết quả và điểm thưởng đã được ghi nhận an toàn trên máy chủ.'
                  : backendResult.message ||
                    'Mỗi thử thách chỉ cộng điểm thưởng một lần trên tài khoản.'
                : 'Không thể kết nối máy chủ để đồng bộ điểm. Kết quả đang được lưu cục bộ.'}
          </Label>
          <Label size={12} color={colors.muted} style={{ marginTop: 9 }}>
            {isGuest
              ? 'Điểm mô phỏng chỉ dùng để thử nghiệm tính năng đổi quà.'
              : 'Điểm hoàn thành chỉ được cộng một lần cho mỗi tài khoản.'}
          </Label>
        </Card>
        <InfoBanner icon="ticket-outline">
          Đổi điểm nhận quà. {points} điểm có thể đổi ưu đãi mô phỏng trong tab Phần thưởng.
        </InfoBanner>
      </Screen>
    );

  if (route.name === 'quizAnswers')
    return (
      <Screen>
        <Header title="Xem lại đáp án" onBack={back} />
        <Label color={colors.muted} style={{ marginBottom: 14 }}>
          Cả {quiz.length} câu · Hiện vật Chăm Pa
        </Label>
        {quiz.map((q, i) => (
          <Card key={i}>
            <Label weight="bold">
              Câu {i + 1}: {q.question}
            </Label>
            <Label
              size={13}
              color={
                q.correct >= 0 && quizAnswers[i] === q.correct ? colors.success : colors.primaryDark
              }
              style={{ marginTop: 10 }}
            >
              Bạn chọn: {quizAnswers[i] === null ? 'Chưa trả lời' : q.answers[quizAnswers[i]!]}
            </Label>
            {q.correct >= 0 && (
              <Label size={13} color={colors.success}>
                Đáp án đúng: {q.answers[q.correct]}
              </Label>
            )}
            <Label size={12} color={colors.muted} style={{ marginTop: 8 }}>
              {q.explanation}
            </Label>
          </Card>
        ))}
      </Screen>
    );

  if (route.name === 'rewardDetail') {
    const alreadyClaimed = claimedOfferIds.includes(selectedOffer.id);
    return (
      <Screen
        bottom={
          <Button
            title={
              redeeming
                ? 'Đang đổi ưu đãi...'
                : alreadyClaimed
                  ? 'Đã đổi ưu đãi này'
                  : `Đổi ưu đãi · ${selectedOffer.pointsCost} điểm`
            }
            icon="ticket-outline"
            onPress={redeemSelectedReward}
            disabled={redeeming}
          />
        }
      >
        <Header title="Chi tiết ưu đãi" onBack={back} />
        <View
          style={{
            backgroundColor: colors.warm,
            borderColor: colors.warmBorder,
            borderWidth: 1,
            borderRadius: 16,
            alignItems: 'center',
            padding: 30,
            marginTop: 22,
            marginBottom: 18,
          }}
        >
          <Ionicons name="cafe-outline" size={42} color={colors.primaryDark} />
          <Label size={28} weight="bold" color={colors.primaryDark} style={{ textAlign: 'center' }}>
            {selectedOffer.title}
          </Label>
          <Label color={colors.primaryDark} size={12} weight="bold" style={{ marginTop: 6 }}>
            {isGuest ? 'Ưu đãi mô phỏng' : selectedOffer.merchantName}
          </Label>
        </View>
        <Label size={21} weight="bold">
          {selectedOffer.title}
        </Label>
        <Label color={colors.muted} style={{ marginVertical: 17 }}>
          {selectedOffer.description}
        </Label>
        <Card>
          <Label weight="bold">{selectedOffer.pointsCost} điểm để đổi</Label>
          <Label size={12} color={colors.muted}>
            Bạn có {points} điểm · Còn {Math.max(0, points - selectedOffer.pointsCost)} điểm sau khi
            đổi
          </Label>
          <Label weight="bold" style={{ marginTop: 15 }}>
            Số lượng còn lại: {selectedOffer.remainingStock}
          </Label>
          <Label size={12} color={colors.muted}>
            Mỗi tài khoản chỉ đổi tối đa 1 lần cho ưu đãi này.
          </Label>
        </Card>
        <SectionTitle title="Điều kiện sử dụng" />
        <Label size={13} color={colors.muted}>
          Áp dụng tại {selectedOffer.merchantName}. Mỗi mã dùng 1 lần; không quy đổi thành tiền mặt.
        </Label>
        <InfoBanner>
          Ưu đãi phục vụ trải nghiệm ứng dụng, không có giá trị thanh toán tại cửa hàng thực tế.
        </InfoBanner>
      </Screen>
    );
  }

  if (route.name === 'redeemed') {
    const voucherCode = lastClaim?.voucherCode ?? 'DEMO-HAN-1511';
    const spent = lastClaim?.pointsSpent ?? selectedOffer.pointsCost;
    const title = lastClaim?.title ?? selectedOffer.title;
    const desc = lastClaim?.description ?? selectedOffer.description;
    return (
      <Screen
        bottom={
          <View style={{ gap: 8 }}>
            <Button
              title="Xem ưu đãi của tôi"
              icon="ticket-outline"
              onPress={() => navigate('myRewards')}
            />
            <Button title="Về phần thưởng" kind="secondary" onPress={() => navigate('rewards')} />
          </View>
        }
      >
        <Header title="Xác nhận đổi ưu đãi" onBack={() => navigate('rewards')} />
        <View style={{ alignItems: 'center', marginVertical: 28 }}>
          <Ionicons name="checkmark-circle-outline" size={80} color={colors.success} />
          <Label size={24} weight="bold" style={{ marginTop: 16 }}>
            Đổi ưu đãi thành công
          </Label>
          <Pill title={isGuest ? 'Giao dịch mô phỏng' : 'Đã ghi nhận trên máy chủ'} tone="green" />
        </View>
        <Card>
          <Label weight="bold">{title}</Label>
          <Label size={12} color={colors.muted}>
            {desc}
          </Label>
          <Label size={14} weight="bold" color={colors.primaryDark} style={{ marginTop: 12 }}>
            Mã ưu đãi: {voucherCode}
          </Label>
        </Card>
        <InfoBanner icon="ticket-outline">
          Đã dùng: {spent} điểm. Còn lại: {points} điểm.
        </InfoBanner>
        <InfoBanner>
          Ưu đãi đã được lưu vào Ưu đãi của tôi. Mã không có giá trị thanh toán thực tế.
        </InfoBanner>
      </Screen>
    );
  }

  const displayedClaims = voucherFilter === 'active' ? activeClaims : usedClaims;
  return (
    <Screen bottom={<Tabs active="game" />} tabs>
      <Header title="Ưu đãi của tôi" onBack={back} />
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 15 }}>
        <Pill
          title={`Còn hiệu lực · ${activeClaims.length}`}
          selected={voucherFilter === 'active'}
          onPress={() => setVoucherFilter('active')}
        />
        <Pill
          title={`Đã dùng · ${usedClaims.length}`}
          selected={voucherFilter === 'used'}
          onPress={() => setVoucherFilter('used')}
        />
      </View>
      <InfoBanner>
        {isGuest
          ? 'Ưu đãi mô phỏng · Không có giá trị thanh toán hoặc cam kết từ đối tác thực tế.'
          : 'Danh sách mã ưu đãi đã đổi từ ví điểm tài khoản của bạn.'}
      </InfoBanner>
      {displayedClaims.length > 0 ? (
        displayedClaims.map((claim) => (
          <Card key={`${claim.id}-${claim.voucherCode}`}>
            <Pill
              title={
                claim.isSimulated
                  ? 'Còn hiệu lực · Mô phỏng'
                  : claim.status === 'ISSUED'
                    ? 'Còn hiệu lực'
                    : claim.status
              }
              tone={claim.status === 'ISSUED' ? 'green' : undefined}
            />
            <Label weight="bold" style={{ marginTop: 14 }}>
              {claim.title}
            </Label>
            <Label size={12} color={colors.muted}>
              {claim.description}
            </Label>
            <Label
              size={21}
              weight="bold"
              color={colors.primaryDark}
              style={{ marginVertical: 14 }}
            >
              {claim.voucherCode}
            </Label>
            <Label size={12} color={colors.muted}>
              {claim.merchantName} · Đã đổi {claim.pointsSpent} điểm
            </Label>
            <Button
              title="Xem điều kiện ưu đãi"
              kind="secondary"
              onPress={() => openOfferDetail(claim.offerId)}
              style={{ marginTop: 14 }}
            />
          </Card>
        ))
      ) : (
        <Card>
          <Label color={colors.muted}>Chưa có ưu đãi trong mục này.</Label>
        </Card>
      )}
      <InfoBanner icon="extension-puzzle-outline">
        {points} điểm còn lại. Tiếp tục thử thách di sản để tích thêm điểm.
      </InfoBanner>
    </Screen>
  );
}
