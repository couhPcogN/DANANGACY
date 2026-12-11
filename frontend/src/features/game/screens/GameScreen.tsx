import { QuizAnswer } from '../components/QuizAnswer';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { View } from 'react-native';
import {
  Button,
  Card,
  Field,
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
import { colors } from '../../../theme';
import { RewardsContent } from '../components/RewardsContent';
import { useGameViewModel } from '../viewmodels/useGameViewModel';

const STAR_COLOR = '#F5A623';

export function GameScreen() {
  const [quizSearch, setQuizSearch] = useState('');
  const {
    tab,
    quiz,
    quizzes,
    backendQuiz,
    quizPlace,
    places,
    attemptQuizId,
    submitQuiz,
    quizLoading,
    quizError,
    answerChecking,
    answerFeedback,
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
    points,
    selectAnswer,
    visibleGameTab,
    voucherFilter,
    setVoucherFilter,
    current,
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
            <InfoBanner>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Ionicons name="star" size={15} color={STAR_COLOR} />
                <Label weight="bold" style={{ color: STAR_COLOR }}>{points}</Label>
                <Label weight="bold"> Hoàn thành thử thách để nhận thêm điểm.</Label>
              </View>
            </InfoBanner>
            {quizLoading ? <Label>Đang tải thử thách...</Label> : null}
            {quizError ? <Label color={colors.muted}>{quizError}</Label> : null}
            <Field
              label=""
              value={quizSearch}
              onChangeText={setQuizSearch}
              placeholder="Tìm thử thách..."
              icon="search-outline"
              returnKeyType="search"
              autoCapitalize="none"
              autoCorrect={false}
            />
            {quizzes
              .filter((item) =>
                item.title.toLocaleLowerCase('vi').includes(quizSearch.toLocaleLowerCase('vi')),
              )
              .map((item) => {
                const destination = places.find((p) => p.backendId === item.destination_id);
                return (
                  <Card key={item.id} style={{ padding: 11, marginBottom: 8 }}>
                    <View style={{ position: 'relative' }}>
                      <PlacePhoto source={destination?.image} name={destination?.name ?? item.title} height={116} />
                      <View style={{
                        position: 'absolute', top: 8, right: 8,
                        flexDirection: 'row', alignItems: 'center', gap: 3,
                        backgroundColor: 'rgba(0,0,0,0.55)',
                        borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4,
                      }}>
                        <Ionicons name={item.reward_received ? 'checkmark-circle' : 'star'} size={12} color={item.reward_received ? '#fff' : STAR_COLOR} />
                        <Label size={12} weight="bold" style={{ color: '#fff' }}>{item.reward_received ? 'Đã nhận thưởng' : item.reward_points}</Label>
                      </View>
                    </View>
                    <Label weight="bold" style={{ marginTop: 8 }}>{item.title}</Label>
                    <Label size={12} color={colors.muted}>{item.questions.length} câu hỏi · Đạt {item.pass_score} câu</Label>
                    <Button title={item.reward_received ? 'Chơi lại' : 'Bắt đầu'} onPress={() => openChallenge(item.id)} style={{ marginTop: 7, minHeight: 40 }} />
                  </Card>
                );
              })}
            {!quizLoading && !quizError && quizSearch.trim() !== '' &&
              quizzes.filter((item) =>
                item.title.toLocaleLowerCase('vi').includes(quizSearch.toLocaleLowerCase('vi')),
              ).length === 0 ? (
              <Label color={colors.muted} style={{ textAlign: 'center', marginTop: 8 }}>
                Không tìm thấy thử thách nào.
              </Label>
            ) : null}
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

  if (['gameIntro', 'quiz', 'quizResult', 'quizAnswers'].includes(route.name) && !backendQuiz) {
    return <Screen bottom={<Button title="Danh sách thử thách" onPress={() => tab('game')} />}><Header title="Thử thách" onBack={back} /><Label>{quizLoading ? 'Đang tải thử thách...' : quizError ?? 'Thử thách không còn khả dụng.'}</Label></Screen>;
  }

  if (route.name === 'gameIntro' && backendQuiz) {
    return <Screen bottom={<Button title={isGuest ? 'Đăng nhập để làm bài' : backendQuiz.reward_received ? 'Chơi lại' : 'Bắt đầu thử thách'} icon="play-outline" onPress={continueChallenge} />}>
      <Header title="Giới thiệu thử thách" onBack={back} />
      <PlacePhoto source={quizPlace?.image} name={quizPlace?.name ?? backendQuiz.title} height={192} />
      <Label size={21} weight="bold" style={{ marginTop: 16 }}>{backendQuiz.title}</Label>
      <Label color={colors.muted} style={{ marginVertical: 16 }}>{backendQuiz.description}</Label>
      <Card>
        <Label weight="bold">{quiz.length} câu hỏi · 1 đáp án mỗi câu</Label>
        <Label>Đạt từ {backendQuiz.pass_score}/{quiz.length} câu đúng.</Label>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 15 }}>
          <Ionicons name="star" size={15} color={STAR_COLOR} />
          <Label weight="bold">{backendQuiz.reward_received ? 'Đã nhận thưởng · Chơi lại không cộng điểm' : `${backendQuiz.reward_points} điểm thưởng khi đạt lần đầu`}</Label>
        </View>
        <Label size={12} color={colors.muted}>Xem đúng sai và giải thích ngay khi chọn đáp án. Máy chủ tính điểm khi nộp bài.</Label>
      </Card>
    </Screen>;
  }

  if (route.name === 'quiz' && backendQuiz && current && attemptQuizId === backendQuiz.id) {
    const feedback = answerFeedback?.question_id === current.id && quizConfirmed ? answerFeedback : null;
    const isCorrect = feedback !== null && feedback.selected_option_id === feedback.correct_option_id;
    return <Screen bottom={<Button title={answerChecking ? 'Đang kiểm tra...' : quizIndex >= quiz.length - 1 ? 'Nộp bài' : 'Câu tiếp theo'} disabled={!feedback || answerChecking} onPress={submitAnswer} />}>
      <Header title={backendQuiz.title} onBack={back} actionIcon="close-outline" action={() => tab('game')} />
      <Label size={12} weight="bold" color={colors.primaryDark}>Câu {quizIndex + 1}/{quiz.length}</Label>
      <Progress step={quizIndex + 1} total={quiz.length} />
      <PlacePhoto source={quizPlace?.image} name={quizPlace?.name ?? backendQuiz.title} height={120} style={{ marginTop: 8 }} />
      <Label size={16} weight="bold" style={{ marginTop: 17, marginBottom: 12 }}>{current.question}</Label>
      <Label size={13} color={colors.muted} style={{ marginBottom: 13 }}>Chọn một đáp án đúng.</Label>
      {current.answers.map((answer, index) => <QuizAnswer key={index} answer={answer} index={index} selected={quizSelected === index} confirmed={quizConfirmed} disabled={answerChecking} correct={feedback ? current.options?.[index]?.id === feedback.correct_option_id : null} onSelect={() => void selectAnswer(index)} />)}
      {quizError ? <Label color={colors.error}>{quizError}</Label> : null}
      {feedback ? <Card style={{ backgroundColor: isCorrect ? colors.successBg : colors.errorBg, borderColor: isCorrect ? colors.success : colors.error }}>
        <Label weight="bold" color={isCorrect ? colors.success : colors.error}>{isCorrect ? 'Chính xác!' : 'Chưa chính xác!'}</Label>
        {feedback.explanation ? <Label size={13} style={{ marginTop: 5 }}>{feedback.explanation}</Label> : null}
      </Card> : null}
    </Screen>;
  }

  if (route.name === 'quizResult' && backendQuiz) {
    const result = backendResult?.quiz_id === backendQuiz.id ? backendResult : null;
    if (!result) return <Screen bottom={<Button title="Về danh sách" onPress={() => tab('game')} />}><Header title="Kết quả" onBack={() => tab('game')} /><Card><Label>{submitting ? 'Đang chấm bài trên máy chủ...' : quizError ?? 'Chưa có kết quả được xác nhận.'}</Label>{!submitting && attemptQuizId === backendQuiz.id ? <Button title="Thử nộp lại" onPress={() => void submitQuiz()} /> : null}</Card></Screen>;
    return <Screen bottom={<View style={{ gap: 8 }}><Button title="Xem lại đáp án" icon="book-outline" onPress={() => navigate('quizAnswers', String(backendQuiz.id))} /><Button title="Về danh sách thử thách" kind="secondary" onPress={() => tab('game')} /></View>}>
      <Header title="Kết quả" onBack={() => tab('game')} />
      <View style={{ alignItems: 'center', marginTop: 22 }}>
        <Ionicons name="trophy-outline" size={60} color={colors.primaryDark} />
        <Label size={25} weight="bold" style={{ marginTop: 17 }}>{result.passed ? 'Bạn đã vượt qua thử thách!' : 'Chưa đạt yêu cầu'}</Label>
        <Label color={colors.muted}>{backendQuiz.title}</Label>
      </View>
      <Card style={{ backgroundColor: colors.warm, alignItems: 'center', marginTop: 24, padding: 18 }}>
        <Label size={38} weight="bold">{result.correct_count}/{result.total_questions}</Label>
        <Label>Câu trả lời chính xác</Label>
        <Label color={colors.primaryDark} weight="bold" style={{ marginTop: 10 }}>{result.message}</Label>
      </Card>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Ionicons name="star" size={15} color={STAR_COLOR} />
          <Label weight="bold">{result.balance_points} · Số dư ví</Label>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
          <Ionicons name="star" size={12} color={STAR_COLOR} />
          <Label size={12} color={colors.muted}>{result.reward_received && result.points_awarded === 0 ? '0 điểm lần chơi này · Đã nhận thưởng trước đó.' : `+${result.points_awarded} điểm nhận được · Chỉ trao thưởng một lần.`}</Label>
        </View>
      </Card>
    </Screen>;
  }

  if (route.name === 'quizAnswers' && backendQuiz && backendResult?.quiz_id === backendQuiz.id) {
    const feedback = backendResult.feedback ?? [];
    return <Screen>
      <Header title="Xem lại đáp án" onBack={back} />
      <Label color={colors.muted} style={{ marginBottom: 14 }}>{backendQuiz.title}</Label>
      {feedback.length === 0 ? <Label>Máy chủ chưa cung cấp chi tiết đáp án.</Label> : null}
      {quiz.map((q, i) => {
        const answer = feedback.find((item) => item.question_id === q.id);
        if (!answer) return null;
        const selected = q.options?.find((o) => o.id === answer.selected_option_id)?.text;
        const correct = q.options?.find((o) => o.id === answer.correct_option_id)?.text;
        return <Card key={q.id}>
          <Label weight="bold">Câu {i + 1}: {q.question}</Label>
          <Label size={13} color={answer.selected_option_id === answer.correct_option_id ? colors.success : colors.primaryDark} style={{ marginTop: 10 }}>Bạn chọn: {selected ?? 'Chưa trả lời'}</Label>
          <Label size={13} color={colors.success}>Đáp án đúng: {correct ?? 'Chưa có thông tin'}</Label>
          <Label size={12} color={colors.muted} style={{ marginTop: 8 }}>{answer.explanation}</Label>
        </Card>;
      })}
    </Screen>;
  }

  if (route.name === 'quiz' || route.name === 'quizAnswers') {
    return <Screen bottom={<Button title="Về danh sách thử thách" onPress={() => tab('game')} />}><Header title="Thử thách" onBack={back} /><Label>Phiên làm bài không còn khả dụng. Vui lòng bắt đầu lại.</Label></Screen>;
  }

  if (route.name === 'rewardDetail') {
    if (!selectedOffer) {
      return (
        <Screen bottom={<Button title="Về phần thưởng" onPress={() => navigate('rewards')} />}>
          <Header title="Chi tiết ưu đãi" onBack={back} />
          <Label>Ưu đãi chưa có trong danh mục hiện tại.</Label>
        </Screen>
      );
    }
    const alreadyClaimed = claimedOfferIds.includes(selectedOffer.id);
    const unavailable = selectedOffer.remainingStock <= 0;
    return (
      <Screen
        bottom={
          <Button
            title={
              redeeming
                ? 'Đang đổi ưu đãi...'
                : alreadyClaimed
                  ? 'Đã đổi ưu đãi này'
                  : unavailable
                    ? 'Chưa mở đổi'
                    : isGuest
                      ? 'Đăng nhập để đổi ưu đãi'
                      : `Đổi ưu đãi · ${selectedOffer.pointsCost} điểm`
            }
            icon="ticket-outline"
            onPress={redeemSelectedReward}
            disabled={redeeming || alreadyClaimed || unavailable}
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
            {selectedOffer.merchantName}
          </Label>
        </View>
        <Label size={21} weight="bold">
          {selectedOffer.title}
        </Label>
        <Label color={colors.muted} style={{ marginVertical: 17 }}>
          {selectedOffer.description}
        </Label>
        <Card>
          <Label weight="bold">{selectedOffer.pointsCost} điểm {unavailable ? '(dự kiến)' : 'để đổi'}</Label>
          <Label size={12} color={colors.muted}>
            {unavailable ? 'Chưa có mã khả dụng để đổi điểm.' : `Bạn có ${points} điểm · Còn ${Math.max(0, points - selectedOffer.pointsCost)} điểm sau khi đổi`}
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
          Điều kiện sử dụng và thời hạn thực tế phụ thuộc vào mã do đơn vị phát hành cung cấp.
        </Label>
      </Screen>
    );
  }

  if (route.name === 'redeemed') {
    if (!lastClaim) {
      return (
        <Screen bottom={<Button title="Về phần thưởng" onPress={() => navigate('rewards')} />}>
          <Header title="Xác nhận đổi ưu đãi" onBack={back} />
          <Label>Chưa có giao dịch đổi ưu đãi được xác nhận.</Label>
        </Screen>
      );
    }
    const { voucherCode, pointsSpent: spent, title, description: desc } = lastClaim;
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
            {!claim.isSimulated ? <Button
              title="Xem điều kiện ưu đãi"
              kind="secondary"
              onPress={() => openOfferDetail(claim.offerId)}
              style={{ marginTop: 14 }}
            /> : null}
          </Card>
        ))
      ) : (
        <Card>
          <Label color={colors.muted}>Chưa có ưu đãi trong mục này.</Label>
        </Card>
      )}
      <InfoBanner>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Ionicons name="star" size={15} color={STAR_COLOR} />
          <Label weight="bold" style={{ color: STAR_COLOR }}>{points}</Label>
          <Label> Tiếp tục thử thách để tích thêm điểm.</Label>
        </View>
      </InfoBanner>
    </Screen>
  );
}
