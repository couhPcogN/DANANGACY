import { useEffect, useRef, useState } from 'react';
import { useNavigationViewModel } from '../../../app/navigation/NavigationProvider';
import { notify } from '../../../shared/utils/notify';
import { useGameModel } from '../providers/GameProvider';
import { usePlaces } from '../../explore/repositories/usePlaces';
import { useAuthModel } from '../../auth/providers/AuthProvider';
import {
  gameService,
  buildQuizSubmissionPayload,
  convertBackendQuiz,
  type BackendQuiz,
  type BackendQuizAnswerFeedback,
  type BackendQuizSubmitResult,
  type BackendVoucherClaim,
  type BackendVoucherOffer,
} from '../../../services/api/gameService';
import type { VoucherClaimItem, VoucherOfferItem } from '../types';

function mapOffer(offer: BackendVoucherOffer): VoucherOfferItem {
  return {
    id: offer.id,
    title: offer.title,
    description: offer.description ?? 'Ưu đãi trải nghiệm du lịch di sản Đà Nẵng.',
    merchantName: offer.merchant_name ?? 'Đối tác DANANGACY',
    pointsCost: offer.points_cost,
    remainingStock: offer.remaining_stock,
  };
}

function mapClaim(claim: BackendVoucherClaim, offers: VoucherOfferItem[]): VoucherClaimItem {
  const matched = offers.find((o) => o.id === claim.offer_id);
  return {
    id: claim.id,
    offerId: claim.offer_id,
    title: claim.offer_snapshot?.title ?? matched?.title ?? 'Ưu đãi DANANGACY',
    description:
      claim.offer_snapshot?.description ?? matched?.description ?? 'Mã ưu đãi trải nghiệm du lịch.',
    merchantName:
      claim.offer_snapshot?.merchant_name ?? matched?.merchantName ?? 'Đối tác DANANGACY',
    pointsSpent: claim.points_spent,
    voucherCode: claim.voucher_code,
    status: claim.status,
    issuedAt: claim.issued_at,
    expiresAt: claim.expires_at,
  };
}

export function useGameViewModel() {
  const { route, navigate, back, tab } = useNavigationViewModel();
  const { token } = useAuthModel();
  const model = useGameModel();
  const {
    quizIndex,
    quizSelected,
    quizConfirmed,
    quizAnswers,
    quizCompleted,
    points,
    selectAnswer: baseSelectAnswer,
    confirmAnswer: baseConfirmAnswer,
    rewardRedeemed,
    completionAwarded,
  } = model;

  const { places } = usePlaces();
  const [quizList, setQuizList] = useState<{ token: string | null; items: BackendQuiz[] }>({
    token,
    items: [],
  });
  const quizzes = quizList.token === token ? quizList.items : [];
  const activeToken = useRef(token);
  activeToken.current = token;
  const [attemptQuizId, setAttemptQuizId] = useState<number | null>(null);
  const backendQuiz = quizzes.find((q) => String(q.id) === route.id);
  const quizPlace = places.find((p) => p.backendId === backendQuiz?.destination_id);
  const submittingRef = useRef(false);
  const answerRequestRef = useRef<{ questionId: number; confirmed: boolean } | null>(null);
  const [answerChecking, setAnswerChecking] = useState(false);
  const [answerFeedback, setAnswerFeedback] = useState<BackendQuizAnswerFeedback | null>(null);
  const [selectedOptionsByQId, setSelectedOptionsByQId] = useState<Record<number, number>>({});
  const [backendResult, setBackendResult] = useState<BackendQuizSubmitResult | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [quizLoading, setQuizLoading] = useState<boolean>(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [offers, setOffers] = useState<VoucherOfferItem[]>([]);
  const [claims, setClaims] = useState<VoucherClaimItem[]>([]);
  const [lastClaim, setLastClaim] = useState<VoucherClaimItem | null>(null);
  const [redeeming, setRedeeming] = useState<boolean>(false);

  useEffect(() => {
    setAnswerChecking(false);
    return () => {
      if (!answerRequestRef.current?.confirmed) answerRequestRef.current = null;
    };
  }, [route.name, route.id, token]);

  useEffect(() => {
    let mounted = true;
    activeToken.current = token;
    gameService
      .fetchVouchers()
      .then(async (remoteOffers) => {
        if (!mounted) return;
        const nextOffers = Array.isArray(remoteOffers) ? remoteOffers.map(mapOffer) : [];
        setOffers(nextOffers);

        if (token) {
          const [wallet, remoteClaims] = await Promise.all([
            gameService.fetchWallet(token),
            gameService.fetchMyClaims(token),
          ]);
          if (!mounted) return;
          if (wallet) {
            model.setPoints(wallet.balance_points);
          }
          setClaims(remoteClaims.map((c) => mapClaim(c, nextOffers)));
        }
      })
      .catch(() => {});

    if (!token) {
      setClaims([]);
      setLastClaim(null);
    }
    setQuizLoading(true);
    gameService.fetchQuizzes(token ?? undefined).then((items) => {
      if (!mounted) return;
      const valid = items.filter((q) => q.questions.length > 0);
      setQuizList({ token, items: valid });
      setQuizError(valid.length ? null : 'Chưa có thử thách hoặc không thể tải từ máy chủ.');
    }).catch(() => {
      if (mounted) setQuizError('Không thể tải thử thách từ máy chủ.');
    }).finally(() => { if (mounted) setQuizLoading(false); });
    return () => {
      mounted = false;
      activeToken.current = null;
    };
  }, [token]);

  const quiz = backendQuiz ? convertBackendQuiz(backendQuiz) : [];
  const startQuiz = () => {
    if (!backendQuiz) return;
    if (!token) {
      notify('Đăng nhập để làm bài và nhận điểm thưởng.');
      navigate('login');
      return;
    }
    model.startQuiz(quiz.length);
    setAttemptQuizId(backendQuiz.id);
    setBackendResult(null);
    setSelectedOptionsByQId({});
    answerRequestRef.current = null;
    setAnswerChecking(false);
    setAnswerFeedback(null);
    setQuizError(null);
    navigate('quiz', String(backendQuiz.id));
  };

  const selectAnswer = async (index: number) => {
    const currentQ = quiz[quizIndex];
    const questionId = currentQ?.id;
    const chosenOptId = currentQ?.options?.[index]?.id;
    if (route.name !== 'quiz' || !token || !backendQuiz || attemptQuizId !== backendQuiz.id ||
        quizConfirmed || answerRequestRef.current || !questionId || !chosenOptId) return;

    const request = { questionId, confirmed: false };
    answerRequestRef.current = request;
    baseSelectAnswer(index);
    setAnswerChecking(true);
    setQuizError(null);
    try {
      const feedback = await gameService.checkQuizAnswer(
        backendQuiz.id,
        { question_id: questionId, selected_option_id: chosenOptId },
        token,
      );
      if (answerRequestRef.current !== request) return;
      if (feedback.question_id !== questionId || feedback.selected_option_id !== chosenOptId ||
          !currentQ.options?.some((option) => option.id === feedback.correct_option_id)) {
        throw new Error('Invalid answer feedback');
      }
      request.confirmed = true;
      setSelectedOptionsByQId((prev) => ({ ...prev, [questionId]: chosenOptId }));
      setAnswerFeedback(feedback);
      baseConfirmAnswer();
    } catch {
      if (answerRequestRef.current !== request) return;
      answerRequestRef.current = null;
      setAnswerChecking(false);
      setQuizError('Không thể kiểm tra đáp án. Vui lòng chọn lại để thử.');
    } finally {
      if (answerRequestRef.current === request) setAnswerChecking(false);
    }
  };

  const submitQuiz = async () => {
    if (!token || !backendQuiz || attemptQuizId !== backendQuiz.id || submittingRef.current) return;
    const payload = buildQuizSubmissionPayload(backendQuiz, selectedOptionsByQId);
    if (payload.length !== quiz.length) {
      setQuizError('Vui lòng trả lời đầy đủ các câu hỏi.');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setQuizError(null);
    try {
      const result = await gameService.submitQuiz(backendQuiz.id, payload, token);
      if (activeToken.current !== token) return;
      if (!result || result.quiz_id !== backendQuiz.id) throw new Error('Invalid quiz result');
      setBackendResult(result);
      setQuizList((prev) => prev.token !== token ? prev : ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === result.quiz_id && result.reward_received
            ? { ...item, reward_received: true }
            : item,
        ),
      }));
      model.setQuizResult(result.balance_points, result.points_awarded);
    } catch {
      setQuizError('Chưa nhận được kết quả từ máy chủ. Bạn có thể thử nộp lại.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const nextQuestion = () => {
    if (!backendQuiz || !quizConfirmed || !answerFeedback ||
        answerRequestRef.current?.questionId !== answerFeedback.question_id) return;
    if (model.nextQuestion()) {
      navigate('quizResult', String(backendQuiz.id));
      if (!backendResult) void submitQuiz();
    } else {
      answerRequestRef.current = null;
      setAnswerFeedback(null);
      setQuizError(null);
    }
  };

  const selectedOffer = offers.find((o) => o.id === Number(route.id));

  const openOfferDetail = (offerId: number) => {
    navigate('rewardDetail', String(offerId));
  };

  const guestClaims: VoucherClaimItem[] = rewardRedeemed
    ? [
        {
          id: 0,
          offerId: 1,
          title: 'Cà phê bên sông Hàn',
          description: 'Giảm 20% · Tối đa 30.000đ',
          merchantName: 'Góc Hàn River',
          pointsSpent: 100,
          voucherCode: 'DEMO-HAN-1511',
          status: 'ISSUED',
          issuedAt: '15/11/2026',
          expiresAt: '15/12/2026',
          isSimulated: true,
        },
      ]
    : [];

  const effectiveClaims = token ? claims : guestClaims;
  const claimedOfferIds = token ? claims.map((c) => c.offerId) : [];
  const activeClaims = effectiveClaims.filter((c) => c.status === 'ISSUED');
  const usedClaims = effectiveClaims.filter((c) => c.status !== 'ISSUED');

  const redeemSelectedReward = async () => {
    if (redeeming || !selectedOffer) return;
    if (selectedOffer.remainingStock <= 0) {
      notify('Ưu đãi chưa có mã để đổi.');
      return;
    }
    if (token) {
      if (claimedOfferIds.includes(selectedOffer.id)) {
        notify('Bạn đã đổi ưu đãi này trước đó.');
        return;
      }
      if (points < selectedOffer.pointsCost) {
        notify(`Bạn chưa đủ ${selectedOffer.pointsCost} điểm.`);
        return;
      }
      setRedeeming(true);
      try {
        const claim = await gameService.claimVoucherOrThrow(selectedOffer.id, token);
        const mappedClaim = mapClaim(claim, offers);
        setClaims((prev) => [mappedClaim, ...prev]);
        setLastClaim(mappedClaim);
        setOffers((prev) =>
          prev.map((o) =>
            o.id === selectedOffer.id
              ? { ...o, remainingStock: Math.max(0, o.remainingStock - 1) }
              : o,
          ),
        );
        model.setPoints(Math.max(0, points - claim.points_spent));
        navigate('redeemed', String(selectedOffer.id));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Không thể đổi ưu đãi.';
        notify(msg);
      } finally {
        setRedeeming(false);
      }
      return;
    }

    notify('Vui lòng đăng nhập để đổi ưu đãi này từ máy chủ.');
    navigate('login');
  };

  const [gameTab, setGameTab] = useState<'challenge' | 'rewards'>(
    route.name === 'rewards' ? 'rewards' : 'challenge',
  );
  const visibleGameTab = route.name === 'rewards' ? 'rewards' : gameTab;
  const [voucherFilter, setVoucherFilter] = useState<'active' | 'used'>('active');
  const current = quiz[quizIndex];

  const selectGameTab = (value: 'challenge' | 'rewards') => {
    if (value === 'challenge' && route.name === 'rewards') tab('game');
    else setGameTab(value);
  };
  const openChallenge = (quizId: number) => {
    navigate('gameIntro', String(quizId));
  };
  const continueChallenge = startQuiz;
  const submitAnswer = nextQuestion;

  return {
    tab,
    quiz,
    quizzes,
    backendQuiz,
    quizPlace,
    places,
    attemptQuizId,
    submitQuiz,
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
    rewardRedeemed,
    completionAwarded,
    notify,
    visibleGameTab,
    voucherFilter,
    setVoucherFilter,
    current,

    // Expose backend synchronization state
    backendResult,
    submitting,
    quizLoading,
    quizError,
    answerChecking,
    answerFeedback,
    isGuest: !token,
    offers,
    selectedOffer,
    openOfferDetail,
    claimedOfferIds,
    activeClaims,
    usedClaims,
    lastClaim,
    redeeming,
  };
}
