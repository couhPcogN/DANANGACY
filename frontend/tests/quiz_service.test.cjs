const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function transpileAndLoad(filePath, mocks = {}) {
  const fullPath = path.resolve(root, filePath);
  const code = ts.transpileModule(fs.readFileSync(fullPath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  const customRequire = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith('.')) {
      const base = path.resolve(path.dirname(fullPath), id);
      const resolved = [base + '.ts', base + '.tsx', path.join(base, 'index.ts')].find(
        fs.existsSync,
      );
      if (resolved) {
        return transpileAndLoad(path.relative(root, resolved));
      }
    }
    return require(id);
  };
  vm.runInThisContext('(function(require,module,exports){' + code + '\n})', { filename: fullPath })(
    customRequire,
    module,
    module.exports,
  );
  return module.exports;
}

const { buildQuizSubmissionPayload, findQuizForChallenge, gameService, convertBackendQuiz } =
  transpileAndLoad('src/services/api/gameService.ts');

test('findQuizForChallenge correctly selects quiz by title and handles multiple/empty quizzes', () => {
  const quizzes = [
    { id: 1, title: 'Di sản Hội An', questions: [] },
    { id: 2, title: 'Hiện vật Chăm Pa', questions: [] },
    { id: 3, title: 'Bán đảo Sơn Trà', questions: [] },
  ];

  // Matches 'Hiện vật Chăm Pa' strictly, avoiding quizzes[0]
  const matched = findQuizForChallenge(quizzes, 'Hiện vật Chăm Pa');
  assert.ok(matched);
  assert.equal(matched.id, 2);
  assert.equal(matched.title, 'Hiện vật Chăm Pa');

  // Case-insensitive trimming
  const matchedLower = findQuizForChallenge(quizzes, ' hiện vật chăm pa ');
  assert.ok(matchedLower);
  assert.equal(matchedLower.id, 2);

  // When no match and multiple quizzes exist, returns null (never guesses quizzes[0])
  const noMatch = findQuizForChallenge(quizzes, 'Unknown Quiz Title');
  assert.equal(noMatch, null);

  // Single quiz fallback
  const single = findQuizForChallenge([{ id: 99, title: 'Single Quiz', questions: [] }], 'Any');
  assert.equal(single.id, 99);

  // Empty or invalid list
  assert.equal(findQuizForChallenge([], 'Test'), null);
  assert.equal(findQuizForChallenge(null, 'Test'), null);
});

test('voucher catalog uses server data and blocks unavailable or guest redemption', async () => {
  const notices = [];
  const navigations = [];
  let claimCalls = 0;
  let remoteOffers = [];
  let token = null;
  const state = [];
  let cursor = 0;
  let effect;
  const { useGameViewModel } = transpileAndLoad(
    'src/features/game/viewmodels/useGameViewModel.ts',
    {
      react: {
        useState(initial) {
          const index = cursor++;
          if (!(index in state)) state[index] = initial;
          return [state[index], (value) => {
            state[index] = typeof value === 'function' ? value(state[index]) : value;
          }];
        },
        useEffect(fn) { effect = fn; },
        useRef(value) { return { current: value }; },
      },
      '../../../app/navigation/NavigationProvider': {
        useNavigationViewModel: () => ({
          route: { name: 'rewardDetail', id: '1' },
          navigate: (...args) => navigations.push(args),
        }),
      },
      '../../../shared/utils/notify': { notify: (message) => notices.push(message) },
      '../providers/GameProvider': {
        useGameModel: () => ({ points: 1000, quizIndex: 0, rewardRedeemed: true }),
      },
      '../../explore/repositories/usePlaces': { usePlaces: () => ({ places: [] }) },
      '../../auth/providers/AuthProvider': { useAuthModel: () => ({ token }) },
      '../../../services/api/gameService': {
        gameService: {
          fetchVouchers: async () => remoteOffers,
          fetchQuizzes: async () => [],
          fetchWallet: async () => null,
          fetchMyClaims: async () => [],
          claimVoucherOrThrow: async () => { claimCalls += 1; },
        },
      },
    },
  );
  const render = () => {
    cursor = 0;
    return useGameViewModel();
  };
  const refresh = async () => {
    render();
    const cleanup = effect();
    await new Promise(setImmediate);
    cleanup();
    return render();
  };
  let vm = await refresh();
  assert.deepEqual(vm.offers, []);
  assert.equal(vm.selectedOffer, undefined);
  remoteOffers = [{
    id: 1, title: 'Highlands Coffee', merchant_name: 'Highlands Coffee',
    description: 'Chưa có mã', points_cost: 500, remaining_stock: 0,
  }];
  vm = await refresh();
  assert.equal(vm.selectedOffer.title, 'Highlands Coffee');
  assert.deepEqual(vm.claimedOfferIds, []);
  await vm.redeemSelectedReward();
  assert.equal(claimCalls, 0);
  assert.match(notices.at(-1), /chưa có mã/);
  token = 'test-token';
  vm = await refresh();
  await vm.redeemSelectedReward();
  assert.equal(claimCalls, 0);
  assert.match(notices.at(-1), /chưa có mã/);
  token = null;
  remoteOffers[0].remaining_stock = 1;
  vm = await refresh();
  await vm.redeemSelectedReward();
  assert.deepEqual(navigations.at(-1), ['login']);
  assert.equal(claimCalls, 0);
});

test('buildQuizSubmissionPayload maps answers by Question ID accurately regardless of order', () => {
  const mockBackendQuiz = {
    id: 99,
    destination_id: 12,
    title: 'Hiện vật Chăm Pa',
    description: 'Thử thách lịch sử',
    pass_score: 3,
    reward_points: 50,
    questions: [
      {
        id: 108,
        question_text: 'Tượng Bồ Tát Tara bằng đồng được tìm thấy ở đâu?',
        position: 0,
        explanation: 'Đồng Dương (Quảng Nam)',
        options: [
          { id: 501, option_text: 'Mỹ Sơn', position: 0 },
          { id: 502, option_text: 'Đồng Dương', position: 1 },
          { id: 503, option_text: 'Trà Kiệu', position: 2 },
          { id: 504, option_text: 'Tháp Mẫm', position: 3 },
        ],
      },
      {
        id: 245,
        question_text: 'Bảo tàng Chăm Đà Nẵng được xây dựng vào thế kỷ nào?',
        position: 1,
        explanation: 'Đầu thế kỷ 20',
        options: [
          { id: 601, option_text: 'Thế kỷ 18', position: 0 },
          { id: 602, option_text: 'Thế kỷ 19', position: 1 },
          { id: 603, option_text: 'Đầu thế kỷ 20 (1915-1919)', position: 2 },
          { id: 604, option_text: 'Cuối thế kỷ 20', position: 3 },
        ],
      },
    ],
  };

  // Answers tracked by actual question_id -> selected_option_id
  const answersByQId = {
    108: 502,
    245: 603,
  };
  const payload = buildQuizSubmissionPayload(mockBackendQuiz, answersByQId);

  assert.equal(payload.length, 2);
  assert.equal(payload[0].question_id, 108);
  assert.equal(payload[0].selected_option_id, 502);
  assert.equal(payload[1].question_id, 245);
  assert.equal(payload[1].selected_option_id, 603);
});

test('buildQuizSubmissionPayload NEVER invents q.options[0] for unanswered questions', () => {
  const mockBackendQuiz = {
    id: 10,
    destination_id: 1,
    title: 'Test Quiz',
    description: null,
    pass_score: 1,
    reward_points: 10,
    questions: [
      {
        id: 77,
        question_text: 'Question with no answer',
        position: 0,
        explanation: null,
        options: [
          { id: 801, option_text: 'Opt 1', position: 0 },
          { id: 802, option_text: 'Opt 2', position: 1 },
        ],
      },
      {
        id: 88,
        question_text: 'Question answered',
        position: 1,
        explanation: null,
        options: [
          { id: 901, option_text: 'Opt A', position: 0 },
          { id: 902, option_text: 'Opt B', position: 1 },
        ],
      },
    ],
  };

  // Test with array containing null for Q1
  const payloadFromArray = buildQuizSubmissionPayload(mockBackendQuiz, [null, 1]);
  // Question 77 was null, so it must NOT be assigned option 801! Only Q88 is returned.
  assert.equal(payloadFromArray.length, 1);
  assert.equal(payloadFromArray[0].question_id, 88);
  assert.equal(payloadFromArray[0].selected_option_id, 902);

  // Test with Record containing only Q88
  const payloadFromRecord = buildQuizSubmissionPayload(mockBackendQuiz, { 88: 902 });
  assert.equal(payloadFromRecord.length, 1);
  assert.equal(payloadFromRecord[0].question_id, 88);
  assert.equal(payloadFromRecord[0].selected_option_id, 902);

  // If all answers are missing, payload is empty (never auto-completes)
  const emptyPayload = buildQuizSubmissionPayload(mockBackendQuiz, {});
  assert.equal(emptyPayload.length, 0);
});

test('gameService.fetchQuizzes sends optional auth and returns reward status or an empty array on failure', async () => {
  const originalFetch = global.fetch;

  // Test success
  global.fetch = async (url, options) => ({
    ok: true,
    status: 200,
    json: async () => {
      assert.ok(String(url).endsWith('/api/quizzes'));
      return [{ id: 1, title: 'Quiz 1', reward_received: options.headers.Authorization === 'Bearer test-token', questions: [] }];
    },
  });

  const quizzes = await gameService.fetchQuizzes();
  assert.equal(quizzes.length, 1);
  assert.equal(quizzes[0].id, 1);
  assert.equal(quizzes[0].reward_received, false);
  assert.equal((await gameService.fetchQuizzes('test-token'))[0].reward_received, true);

  // Test HTTP error
  global.fetch = async () => ({
    ok: false,
    status: 500,
  });
  const failedQuizzes = await gameService.fetchQuizzes();
  assert.deepEqual(failedQuizzes, []);

  // Test network failure
  global.fetch = async () => {
    throw new Error('Network failure');
  };
  const networkErrorQuizzes = await gameService.fetchQuizzes();
  assert.deepEqual(networkErrorQuizzes, []);

  global.fetch = originalFetch;
});

test('gameService.submitQuiz sends authoritative payload and includes Bearer token', async () => {
  const originalFetch = global.fetch;
  let interceptedUrl = '';
  let interceptedHeaders = {};
  let interceptedBody = null;

  global.fetch = async (url, options) => {
    interceptedUrl = String(url);
    interceptedHeaders = options.headers;
    interceptedBody = JSON.parse(options.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        attempt_id: 55,
        quiz_id: 1,
        correct_count: 5,
        total_questions: 5,
        passed: true,
        points_awarded: 50,
        reward_received: true,
        balance_points: 170,
        message: 'Hoàn thành xuất sắc',
      }),
    };
  };

  const answers = [
    { question_id: 10, selected_option_id: 101 },
    { question_id: 20, selected_option_id: 202 },
  ];
  const result = await gameService.submitQuiz(1, answers, 'mock-jwt-token');

  assert.ok(interceptedUrl.endsWith('/api/quizzes/1/submit'));
  assert.equal(interceptedHeaders['Authorization'], 'Bearer mock-jwt-token');
  assert.deepEqual(interceptedBody, { answers });
  assert.ok(result);
  assert.equal(result.attempt_id, 55);
  assert.equal(result.correct_count, 5);
  assert.equal(result.passed, true);
  assert.equal(result.points_awarded, 50);
  assert.equal(result.reward_received, true);
  assert.equal(result.balance_points, 170);

  // Test anti-cheat rejection (HTTP 400 returns null gracefully)
  global.fetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({ detail: 'Invalid option for question' }),
  });
  const rejectedResult = await gameService.submitQuiz(1, answers, 'mock-jwt-token');
  assert.equal(rejectedResult, null);

  // Test network exception returns null gracefully
  global.fetch = async () => {
    throw new Error('Timeout');
  };
  const networkResult = await gameService.submitQuiz(1, answers, 'mock-jwt-token');
  assert.equal(networkResult, null);

  global.fetch = originalFetch;
});

test('gameService checks a single answer using the authenticated feedback endpoint', async () => {
  const originalFetch = global.fetch;
  const answer = { question_id: 10, selected_option_id: 102 };
  const feedback = { ...answer, correct_option_id: 101, explanation: 'Explanation' };
  try {
    global.fetch = async (url, options) => {
      assert.ok(String(url).endsWith('/api/quizzes/1/check-answer'));
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Authorization, 'Bearer test-token');
      assert.deepEqual(JSON.parse(options.body), answer);
      return { ok: true, json: async () => feedback };
    };
    assert.deepEqual(await gameService.checkQuizAnswer(1, answer, 'test-token'), feedback);
    global.fetch = async () => ({ ok: false, status: 401 });
    await assert.rejects(gameService.checkQuizAnswer(1, answer, 'test-token'), /401/);
    global.fetch = async () => { throw new Error('Offline'); };
    await assert.rejects(gameService.checkQuizAnswer(1, answer, 'test-token'), /Offline/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('quiz view model checks on tap, locks feedback, retries failures and submits only at the end', async () => {
  const { createGameStateRepository } = transpileAndLoad('src/features/game/repositories/gameStateRepository.ts');
  const repository = createGameStateRepository();
  const quiz = {
    id: 1, title: 'Quiz', destination_id: 1, pass_score: 1, reward_points: 50, reward_received: false,
    questions: [10, 20].map((id) => ({
      id, question_text: `Question ${id}`, options: [1, 2].map((position) => ({
        id: id * 10 + position, option_text: `Option ${position}`, position,
      })),
    })),
  };
  let route = { name: 'gameIntro', id: '1' };
  let authToken = 'test-token';
  let cursor = 0;
  const slots = [];
  let effects = [];
  const checks = [];
  let resolveCheck;
  let rejectCheck;
  const submissions = [];
  const { useGameViewModel } = transpileAndLoad('src/features/game/viewmodels/useGameViewModel.ts', {
    react: {
      useState(initial) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = initial;
        return [slots[index], (value) => {
          slots[index] = typeof value === 'function' ? value(slots[index]) : value;
        }];
      },
      useRef(initial) {
        const index = cursor++;
        return slots[index] ?? (slots[index] = { current: initial });
      },
      useEffect(effect, deps) {
        const index = cursor++;
        const previous = slots[index];
        if (!previous || deps.some((value, i) => value !== previous.deps[i])) {
          effects.push(() => {
            previous?.cleanup?.();
            slots[index] = { deps, cleanup: effect() };
          });
        }
      },
    },
    '../../../app/navigation/NavigationProvider': {
      useNavigationViewModel: () => ({ route, navigate: (name, id) => { route = { name, id }; } }),
    },
    '../../../shared/utils/notify': { notify: () => {} },
    '../providers/GameProvider': { useGameModel: () => ({ ...repository.getSnapshot(), ...repository.actions }) },
    '../../explore/repositories/usePlaces': { usePlaces: () => ({ places: [] }) },
    '../../auth/providers/AuthProvider': { useAuthModel: () => ({ token: authToken }) },
    '../../../services/api/gameService': {
      convertBackendQuiz, buildQuizSubmissionPayload,
      gameService: {
        fetchQuizzes: async (token) => {
          assert.equal(token, authToken);
          return [quiz];
        }, fetchVouchers: async () => [],
        fetchWallet: async () => null, fetchMyClaims: async () => [],
        checkQuizAnswer: (id, answer, token) => {
          assert.equal(id, 1);
          assert.equal(token, 'test-token');
          checks.push(answer);
          return new Promise((resolve, reject) => { resolveCheck = resolve; rejectCheck = reject; });
        },
        submitQuiz: async (id, answers) => {
          submissions.push(answers);
          return { quiz_id: id, points_awarded: submissions.length === 1 ? 50 : 0, reward_received: true, balance_points: 50 };
        },
      },
    },
  });
  const render = () => {
    cursor = 0;
    const view = useGameViewModel();
    const queued = effects;
    effects = [];
    queued.forEach((run) => run());
    return view;
  };
  render();
  await new Promise(setImmediate);
  render().continueChallenge();
  let view = render();
  const first = view.selectAnswer(0);
  await view.selectAnswer(1);
  assert.equal(checks.length, 1);
  view = render();
  assert.equal(view.answerChecking, true);
  assert.equal(view.quizConfirmed, false);
  view.submitAnswer();
  assert.equal(repository.getSnapshot().quizIndex, 0);
  resolveCheck({ ...checks[0], correct_option_id: 102, explanation: 'Wrong' });
  await first;
  view = render();
  assert.equal(view.quizConfirmed, true);
  assert.equal(view.answerFeedback.correct_option_id, 102);
  assert.deepEqual(view.quizAnswers, [0, null]);
  await view.selectAnswer(1);
  assert.equal(checks.length, 1);
  view.submitAnswer();
  view.submitAnswer();
  view = render();
  assert.equal(view.quizIndex, 1);
  assert.equal(view.answerFeedback, null);
  assert.equal(submissions.length, 0);
  const failed = view.selectAnswer(0);
  rejectCheck(new Error('Offline'));
  await failed;
  view = render();
  assert.equal(view.quizConfirmed, false);
  assert.equal(view.answerChecking, false);
  assert.match(view.quizError, /chọn lại/);
  const retry = view.selectAnswer(1);
  resolveCheck({ ...checks.at(-1), correct_option_id: 202, explanation: 'Correct' });
  await retry;
  view = render();
  assert.equal(view.answerFeedback.selected_option_id, view.answerFeedback.correct_option_id);
  assert.equal(view.quizError, null);
  view.submitAnswer();
  await new Promise(setImmediate);
  assert.equal(route.name, 'quizResult');
  assert.deepEqual(submissions, [[
    { question_id: 10, selected_option_id: 101 },
    { question_id: 20, selected_option_id: 202 },
  ]]);
  assert.equal(repository.getSnapshot().points, 50);
  assert.equal(render().backendQuiz.reward_received, true);

  // A rewarded quiz can be played again; the backend's zero award leaves the balance unchanged.
  route = { name: 'gameIntro', id: '1' };
  render().continueChallenge();
  for (const correctId of [102, 202]) {
    const answer = render().selectAnswer(1);
    resolveCheck({ ...checks.at(-1), correct_option_id: correctId, explanation: 'Correct' });
    await answer;
    render().submitAnswer();
  }
  await new Promise(setImmediate);
  assert.equal(route.name, 'quizResult');
  assert.equal(submissions.length, 2);
  assert.equal(render().backendResult.points_awarded, 0);
  assert.equal(render().backendQuiz.reward_received, true);
  assert.equal(repository.getSnapshot().points, 50);
  assert.equal(repository.getSnapshot().completionAwarded, 0);

  route = { name: 'gameIntro', id: '1' };
  render().continueChallenge();
  view = render();
  const abandoned = view.selectAnswer(0);
  route = { name: 'gameIntro', id: '1' };
  render();
  resolveCheck({ ...checks.at(-1), correct_option_id: 101, explanation: 'Old feedback' });
  await abandoned;
  assert.equal(repository.getSnapshot().quizConfirmed, false);
  assert.equal(render().answerFeedback, null);

  authToken = 'another-account';
  assert.equal(render().backendQuiz, undefined);
  await new Promise(setImmediate);
  assert.equal(render().backendQuiz.reward_received, false);
});

test('convertBackendQuiz never infers answers from demo data and sets correct to -1', () => {
  const backendQuiz = {
    id: 1,
    title: 'Hiện vật Chăm Pa',
    questions: [
      {
        id: 101,
        question_text: 'Bảo tàng Điêu khắc Chăm Đà Nẵng được thành lập vào năm nào?',
        position: 0,
        explanation: 'Thành lập năm 1915',
        options: [
          { id: 1, option_text: '1905', position: 0 },
          { id: 2, option_text: '1915', position: 1 },
          { id: 3, option_text: '1925', position: 2 },
          { id: 4, option_text: '1935', position: 3 },
        ],
      },
      {
        id: 102,
        question_text: 'Một câu hỏi hoàn toàn mới không có trong demo?',
        position: 1,
        explanation: 'Giải thích chi tiết từ máy chủ',
        options: [
          { id: 5, option_text: 'Đáp án A', position: 0 },
          { id: 6, option_text: 'Đáp án B', position: 1 },
        ],
      },
    ],
  };

  const converted = convertBackendQuiz(backendQuiz);
  assert.equal(converted.length, 2);

  // Even for question 101 which matches demo text, correct MUST be -1 (server-evaluated)
  assert.equal(converted[0].correct, -1);
  assert.equal(converted[0].id, 101);
  assert.equal(converted[0].options.length, 4);
  assert.equal(converted[0].options[1].id, 2);

  // For question 102, correct MUST also be -1
  assert.equal(converted[1].correct, -1);
  assert.equal(converted[1].id, 102);
  assert.equal(converted[1].explanation, '');
});

const jsx = (type, props) => ({ type, props });
const jsxRuntime = { jsx, jsxs: jsx };

test('quiz screen advances only after immediate feedback and labels the last question Nộp bài', () => {
  const current = { id: 101, question: 'Question?', answers: ['A', 'B'], options: [{ id: 1 }, { id: 2 }] };
  const state = {
    route: { name: 'quiz' }, backendQuiz: { id: 1, title: 'Quiz' }, attemptQuizId: 1,
    current, quiz: [current, current], quizIndex: 0, quizConfirmed: false, quizSelected: 0,
    answerChecking: false, answerFeedback: null,
  };
  const { GameScreen } = transpileAndLoad('src/features/game/screens/GameScreen.tsx', {
    react: { useState: (value) => [value, () => {}] },
    'react/jsx-runtime': jsxRuntime,
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    'react-native': { View: 'View' },
    '../components/QuizAnswer': { QuizAnswer: 'QuizAnswer' },
    '../components/RewardsContent': { RewardsContent: 'RewardsContent' },
    '../../../shared/components': Object.fromEntries(
      ['Button', 'Card', 'Field', 'Header', 'InfoBanner', 'Label', 'Pill', 'PlacePhoto', 'Progress', 'Screen', 'SectionTitle', 'Tabs'].map((name) => [name, name]),
    ),
    '../viewmodels/useGameViewModel': { useGameViewModel: () => state },
  });
  const button = () => GameScreen().props.bottom.props;
  assert.equal(button().title, 'Câu tiếp theo');
  assert.equal(button().disabled, true);
  state.answerChecking = true;
  assert.equal(button().title, 'Đang kiểm tra...');
  assert.equal(button().disabled, true);
  Object.assign(state, {
    answerChecking: false, quizConfirmed: true,
    answerFeedback: { question_id: 101, selected_option_id: 1, correct_option_id: 2, explanation: 'Explanation' },
  });
  assert.equal(button().title, 'Câu tiếp theo');
  assert.equal(button().disabled, false);
  state.quizIndex = 1;
  assert.equal(button().title, 'Nộp bài');
  assert.equal(button().disabled, false);

  state.route = { name: 'gameIntro', id: '1' };
  state.backendQuiz.reward_received = false;
  assert.equal(button().title, 'Bắt đầu thử thách');
  state.backendQuiz.reward_received = true;
  assert.equal(button().title, 'Chơi lại');
  assert.match(JSON.stringify(GameScreen()), /Đã nhận thưởng · Chơi lại không cộng điểm/);
  state.route = { name: 'quizResult', id: '1' };
  state.backendResult = { quiz_id: 1, passed: true, points_awarded: 0, reward_received: true };
  assert.match(JSON.stringify(GameScreen()), /0 điểm lần chơi này · Đã nhận thưởng trước đó/);
});

test('QuizAnswer marks the correct option green, the selected wrong option red and locks taps', () => {
  const theme = transpileAndLoad('src/theme/index.ts');
  const { colors } = theme;
  const { QuizAnswer } = transpileAndLoad('src/features/game/components/QuizAnswer.tsx', {
    'react/jsx-runtime': jsxRuntime,
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    'react-native': { View: 'View' },
    '../../../shared/components': { Card: 'Card', Label: 'Label' },
    '../../../theme': theme,
  });
  const onSelect = () => {};
  const render = (selected, confirmed, correct, disabled = false) =>
    QuizAnswer({ answer: 'Option', index: 0, selected, confirmed, correct, disabled, onSelect }).props;
  assert.equal(render(false, true, true).style.backgroundColor, colors.successBg);
  assert.equal(render(true, true, true).style.borderColor, colors.success);
  assert.equal(render(true, true, false).style.backgroundColor, colors.errorBg);
  assert.equal(render(false, true, false).style.backgroundColor, colors.white);
  assert.equal(render(true, false, null).style.backgroundColor, colors.warm);
  assert.equal(render(true, true, false).onPress, undefined);
  assert.equal(render(true, false, null, true).onPress, undefined);
  assert.equal(render(false, false, null).onPress, onSelect);
});

test('gameService.fetchMyClaims and claimVoucherOrThrow handle claims and server error details', async () => {
  const originalFetch = global.fetch;
  try {
    global.fetch = async (url, options) => {
      if (String(url).endsWith('/api/vouchers/my-claims')) {
        assert.equal(options.headers.Authorization, 'Bearer tok-1');
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 7,
              offer_id: 2,
              points_spent: 80,
              voucher_code: 'DANANG-ABCD1234',
              status: 'ISSUED',
              issued_at: '2026-12-11T00:00:00Z',
              expires_at: '2027-12-11T00:00:00Z',
            },
          ],
        };
      }
      if (String(url).endsWith('/api/vouchers/2/claim')) {
        return {
          ok: false,
          status: 409,
          json: async () => ({ detail: 'Bạn đã đổi ưu đãi này trước đó.' }),
        };
      }
      throw new Error(`Unexpected URL ${url}`);
    };

    const claims = await gameService.fetchMyClaims('tok-1');
    assert.equal(claims.length, 1);
    assert.equal(claims[0].voucher_code, 'DANANG-ABCD1234');

    await assert.rejects(
      () => gameService.claimVoucherOrThrow(2, 'tok-1'),
      /Bạn đã đổi ưu đãi này trước đó/,
    );
  } finally {
    global.fetch = originalFetch;
  }
});
