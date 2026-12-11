import { useEffect, useState } from 'react';
import { useNavigationViewModel } from '../../../app/navigation/NavigationProvider';
import { notify } from '../../../shared/utils/notify';
import { useGameModel } from '../providers/GameProvider';
import { gameRepository } from '../repositories/gameRepository';
import { useAuthModel } from '../../auth/providers/AuthProvider';
import {
  gameService,
  buildQuizSubmissionPayload,
  findQuizForChallenge,
  convertBackendQuiz,
  type BackendQuiz,
  type BackendQuizSubmitResult,
  type BackendVoucherClaim,
  type BackendVoucherOffer,
  type DisplayQuizQuestion,
} from '../../../services/api/gameService';
import type { VoucherClaimItem, VoucherOfferItem } from '../types';

const FALLBACK_OFFERS: VoucherOfferItem[] = [
  {
    id: 1,
    title: 'Cà phê bên sông Hàn',
    description: 'Giảm 20% đồ uống tại các quán cà phê ngắm cảnh sông Hàn.',
    merchantName: 'Góc Hàn River',
    pointsCost: 100,
    remainingStock: 50,
  },
  {
    id: 2,
    title: 'Bưu thiếp Đà Nẵng',
    description: 'Một bộ bưu thiếp ảnh nghệ thuật phong cảnh danh thắng Đà Nẵng.',
    merchantName: 'Quà tặng Di sản',
    pointsCost: 80,
    remainingStock: 30,
  },
  {
    id: 3,
    title: 'Trải nghiệm thủ công',
    description: 'Giảm 15% trải nghiệm tự tay tạc đá mỹ nghệ Non Nước.',
    merchantName: 'Làng nghề Non Nước',
    pointsCost: 150,
    remainingStock: 20,
  },
];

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
    selectAnswer,
    confirmAnswer: baseConfirmAnswer,
    rewardRedeemed,
    completionAwarded,
  } = model;

  const demoQuestions = gameRepository.getQuestions();
  const [backendQuiz, setBackendQuiz] = useState<BackendQuiz | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<DisplayQuizQuestion[]>(demoQuestions);
  const [selectedOptionsByQId, setSelectedOptionsByQId] = useState<Record<number, number>>({});
  const [backendResult, setBackendResult] = useState<BackendQuizSubmitResult | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [quizLoading, setQuizLoading] = useState<boolean>(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [offers, setOffers] = useState<VoucherOfferItem[]>(FALLBACK_OFFERS);
  const [claims, setClaims] = useState<VoucherClaimItem[]>([]);
  const [selectedOfferId, setSelectedOfferId] = useState<number>(1);
  const [lastClaim, setLastClaim] = useState<VoucherClaimItem | null>(null);
  const [redeeming, setRedeeming] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    gameService
      .fetchVouchers()
      .then(async (remoteOffers) => {
        if (!mounted) return;
        const nextOffers =
          Array.isArray(remoteOffers) && remoteOffers.length > 0
            ? remoteOffers.map(mapOffer)
            : FALLBACK_OFFERS;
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

    if (token) {
      setQuizLoading(true);
      gameService
        .fetchQuizzes()
        .then((quizzes) => {
          if (!mounted) return;
          const matched = findQuizForChallenge(quizzes, 'Hiện vật Chăm Pa');
          if (matched && matched.questions.length > 0) {
            setBackendQuiz(matched);
            setQuizError(null);
            if (route.name !== 'quiz') {
              setActiveQuestions(convertBackendQuiz(matched));
            }
          } else {
            setQuizError('Không tìm thấy bài trắc nghiệm phù hợp.');
          }
        })
        .catch(() => {
          if (mounted) setQuizError('Không thể tải bài trắc nghiệm từ máy chủ.');
        })
        .finally(() => {
          if (mounted) setQuizLoading(false);
        });
    } else {
      setBackendQuiz(null);
      setClaims([]);
      setLastClaim(null);
      if (route.name !== 'quiz') {
        setActiveQuestions(demoQuestions);
      }
    }
    return () => {
      mounted = false;
    };
  }, [token]);

  const quiz = activeQuestions;

  const startQuiz = () => {
    model.startQuiz();
    setBackendResult(null);
    setSelectedOptionsByQId({});
    if (token && backendQuiz) {
      setActiveQuestions(convertBackendQuiz(backendQuiz));
    } else {
      setActiveQuestions(demoQuestions);
    }
    navigate('quiz');
  };

  const confirmAnswer = () => {
    if (quizSelected !== null) {
      const currentQ = quiz[quizIndex];
      if (currentQ?.id && currentQ.options && currentQ.options[quizSelected]) {
        const chosenOptId = currentQ.options[quizSelected].id;
        setSelectedOptionsByQId((prev) => ({
          ...prev,
          [currentQ.id!]: chosenOptId,
        }));
      }
    }
    baseConfirmAnswer();
  };

  const nextQuestion = () => {
    const isFinished = model.nextQuestion();
    if (isFinished) {
      navigate('quizResult');
      if (token && backendQuiz) {
        setSubmitting(true);
        (async () => {
          try {
            const payload = buildQuizSubmissionPayload(backendQuiz, selectedOptionsByQId);
            if (payload.length === 0) {
              return;
            }
            const result = await gameService.submitQuiz(backendQuiz.id, payload, token);
            if (result) {
              setBackendResult(result);
              if (typeof result.balance_points === 'number') {
                (model as { setQuizResult?: (pts: number, awd: number) => void }).setQuizResult?.(
                  result.balance_points,
                  result.points_awarded,
                );
              }
            }
          } catch {
            // Error handled gracefully
          } finally {
            setSubmitting(false);
          }
        })();
      }
    }
  };

  const routeOfferId = route.id ? Number(route.id) : NaN;
  const activeOfferId =
    Number.isInteger(routeOfferId) && routeOfferId > 0 ? routeOfferId : selectedOfferId;
  const selectedOffer =
    offers.find((o) => o.id === activeOfferId) ?? offers[0] ?? FALLBACK_OFFERS[0];

  const openOfferDetail = (offerId: number) => {
    setSelectedOfferId(offerId);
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
  const claimedOfferIds = effectiveClaims.map((c) => c.offerId);
  const activeClaims = effectiveClaims.filter((c) => c.status === 'ISSUED');
  const usedClaims = effectiveClaims.filter((c) => c.status !== 'ISSUED');

  const redeemSelectedReward = async () => {
    if (redeeming) return;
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

    if (selectedOffer.id !== 1) {
      notify('Vui lòng đăng nhập để đổi ưu đãi này từ máy chủ.');
      return;
    }
    if (rewardRedeemed) {
      notify('Bạn đã đổi ưu đãi này.');
      return;
    }
    if (points < 100) {
      notify('Bạn chưa đủ 100 điểm.');
      return;
    }
    if (model.redeemReward()) {
      setLastClaim(null);
      navigate('redeemed', '1');
    }
  };

  const [gameTab, setGameTab] = useState<'challenge' | 'rewards'>(
    route.name === 'rewards' ? 'rewards' : 'challenge',
  );
  const visibleGameTab = route.name === 'rewards' ? 'rewards' : gameTab;
  const [voucherFilter, setVoucherFilter] = useState<'active' | 'used'>('active');
  const current = quiz[quizIndex] || quiz[0] || demoQuestions[0];

  // Backend is authoritative for score when available
  const score = backendResult
    ? backendResult.correct_count
    : quizAnswers.filter((answer, index) => quiz[index] && answer === quiz[index].correct).length;

  const nextQuizIndex = quizAnswers.findIndex((answer) => answer === null);
  const displayQuestion = quizCompleted
    ? quiz.length
    : Math.min(quiz.length, (nextQuizIndex < 0 ? quiz.length - 1 : nextQuizIndex) + 1);

  const names = gameRepository.getChallengeNames();
  const selectGameTab = (value: 'challenge' | 'rewards') => {
    if (value === 'challenge' && route.name === 'rewards') tab('game');
    else setGameTab(value);
  };
  const openChallenge = (index: number) => {
    if (index === 0) {
      if (quizCompleted) {
        model.acknowledgeCompletionAward();
        navigate('quizResult');
      } else navigate('gameIntro');
    } else notify('Thử thách này sẽ có trong bản tiếp theo.');
  };
  const continueChallenge = () => {
    if (quizCompleted) {
      model.acknowledgeCompletionAward();
      navigate('quizResult');
    } else startQuiz();
  };
  const submitAnswer = () => (quizConfirmed ? nextQuestion() : confirmAnswer());

  return {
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
    rewardRedeemed,
    completionAwarded,
    notify,
    visibleGameTab,
    voucherFilter,
    setVoucherFilter,
    current,
    score,
    displayQuestion,

    // Expose backend synchronization state
    backendResult,
    submitting,
    quizLoading,
    quizError,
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
