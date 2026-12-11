import { createStore } from '../../../shared/state/createStore';

export type GameProgress = {
  quizCompleted: boolean;
  quizAnswers: (number | null)[];
  points: number;
  rewardRedeemed: boolean;
};

export function createGameStateRepository(initial?: Partial<GameProgress>) {
  const store = createStore({
    quizIndex: 0,
    quizSelected: null as number | null,
    quizConfirmed: false,
    quizAnswers: [] as (number | null)[],
    quizCompleted: false,
    points: typeof initial?.points === 'number' ? initial.points : 0,
    rewardRedeemed: initial?.rewardRedeemed === true,
    completionAwarded: 0,
  });
  return {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    actions: {
      startQuiz(questionCount: number) {
        store.update((state) => ({
          ...state,
          quizIndex: 0,
          quizSelected: null,
          quizConfirmed: false,
          quizAnswers: Array<number | null>(questionCount).fill(null),
          quizCompleted: false,
          completionAwarded: 0,
        }));
      },
      selectAnswer(index: number) {
        store.update((state) => (state.quizConfirmed ? state : { ...state, quizSelected: index }));
      },
      confirmAnswer() {
        store.update((state) =>
          state.quizSelected === null
            ? state
            : {
                ...state,
                quizConfirmed: true,
                quizAnswers: state.quizAnswers.map((value, index) =>
                  index === state.quizIndex ? state.quizSelected : value,
                ),
              },
        );
      },
      nextQuestion(): boolean {
        const state = store.getSnapshot();
        if (state.quizIndex < state.quizAnswers.length - 1) {
          store.update((current) => ({
            ...current,
            quizIndex: current.quizIndex + 1,
            quizSelected: null,
            quizConfirmed: false,
          }));
          return false;
        }
        return true;
      },
      acknowledgeCompletionAward() {
        store.update((state) =>
          state.completionAwarded === 0 ? state : { ...state, completionAwarded: 0 },
        );
      },
      setPoints(points: number) {
        store.update((state) => ({ ...state, points }));
      },
      setQuizResult(points: number, pointsAwarded: number) {
        store.update((state) => ({
          ...state,
          points,
          completionAwarded: pointsAwarded,
          quizCompleted: true,
        }));
      },
      redeemReward(): boolean {
        const state = store.getSnapshot();
        if (state.rewardRedeemed || state.points < 100) return false;
        store.update((current) => ({
          ...current,
          points: current.points - 100,
          rewardRedeemed: true,
        }));
        return true;
      },
    },
  };
}
