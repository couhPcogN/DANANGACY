const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const cache = new Map();
let stored = null;
const storage = {
  async getItem(key) {
    assert.equal(key, 'danangacy.demo.v1');
    return stored;
  },
  async setItem(key, value) {
    assert.equal(key, 'danangacy.demo.v1');
    stored = value;
  },
};

// Exercise the actual TypeScript repositories without a React Native runtime.
function load(file) {
  file = path.resolve(root, file);
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const localRequire = (id) => {
    if (id === '@react-native-async-storage/async-storage') return storage;
    if (/\.(jpg|png)$/.test(id)) return path.basename(id);
    if (!id.startsWith('.')) return require(id);
    const base = path.resolve(path.dirname(file), id);
    const resolved = [base + '.ts', base + '.tsx', path.join(base, 'index.ts')].find(fs.existsSync);
    assert.ok(resolved, `Cannot resolve ${id} from ${file}`);
    return load(resolved);
  };
  vm.runInThisContext('(function(require,module,exports){' + code + '\n})', { filename: file })(
    localRequire,
    module,
    module.exports,
  );
  return module.exports;
}

const { createItineraryRepository } = load(
  'src/features/itinerary/repositories/itineraryRepository.ts',
);
const { createGameStateRepository } = load('src/features/game/repositories/gameStateRepository.ts');

test('observable store has stable snapshots and can unsubscribe', () => {
  const { createStore } = load('src/shared/state/createStore.ts');
  const store = createStore({ value: 1 });
  const first = store.getSnapshot();
  let calls = 0;
  const unsubscribe = store.subscribe(() => calls++);
  store.update((state) => state);
  assert.equal(store.getSnapshot(), first);
  assert.equal(calls, 0);
  store.update(() => ({ value: 2 }));
  assert.equal(calls, 1);
  unsubscribe();
  store.update(() => ({ value: 3 }));
  assert.equal(calls, 1);
});

test('responsive layout has full mobile width and consistent breakpoints', () => {
  const { getResponsiveLayout } = load('src/shared/layout/responsive.ts');
  for (const width of [360, 375, 390, 430]) {
    const layout = getResponsiveLayout(width);
    assert.equal(layout.maxWidth, undefined);
    assert.equal(layout.isWideLayout, false);
  }
  assert.equal(getResponsiveLayout(360).horizontalPadding, 16);
  assert.equal(getResponsiveLayout(375).horizontalPadding, 16);
  assert.equal(getResponsiveLayout(390).horizontalPadding, 16);
  assert.equal(getResponsiveLayout(430).horizontalPadding, 20);
  assert.deepEqual(getResponsiveLayout(768), {
    isWideLayout: true,
    horizontalPadding: 24,
    maxWidth: 768,
  });
});

test('Vietnam date formatting validates real calendar dates', () => {
  const dateUtils = load('src/shared/utils/date.ts');
  assert.equal(dateUtils.formatVietnamDate('19/11/2026'), '19/11/2026');
  assert.equal(dateUtils.formatDayLabel(1, '19/11/2026'), 'Ngày 1 · 19/11/2026');
  assert.equal(dateUtils.isValidVietnamDate('29/02/2026'), false);
  assert.equal(dateUtils.isValidVietnamDate('29/02/2024'), true);
  assert.equal(dateUtils.formatVietnamDate('31/99/2026'), '31/99/2026');
});

test('new itinerary uses Vietnam date and current legal departure time', () => {
  const { getVietnamNow } = load('src/shared/utils/date.ts');
  const { getCreationDefaults } = load('src/features/itinerary/models/itinerary.ts');
  const { validateStops } = load('src/features/itinerary/schemas.ts');
  assert.deepEqual(getVietnamNow(new Date('2026-12-11T17:05:00Z')), {
    date: '12/12/2026', time: '00:05',
  });
  assert.deepEqual(getCreationDefaults(new Date('2026-12-12T03:24:00Z')), {
    date: '12/12/2026', start: '10:24', end: '18:00',
  });
  assert.deepEqual(getCreationDefaults(new Date('2026-12-11T22:52:00Z')), {
    date: '12/12/2026', start: '06:00', end: '18:00',
  });
  assert.deepEqual(getCreationDefaults(new Date('2026-12-12T14:31:00Z')), {
    date: '13/12/2026', start: '06:00', end: '18:00',
  });
  const repository = createItineraryRepository([]);
  repository.actions.startCreate(new Date('2026-12-12T14:30:00Z'));
  const { draft, creationWindow } = repository.getSnapshot();
  assert.equal(draft.date, '12/12/2026');
  assert.deepEqual(creationWindow, { start: '21:30', end: '22:00' });
  assert.equal(draft.stops[0].start, '21:30');
  assert.equal(validateStops(draft.stops, draft.duration), null);
  repository.actions.setCreationWindow({ start: '08:15' });
  assert.deepEqual(repository.getSnapshot().creationWindow, { start: '08:15', end: '22:00' });
  const saved = repository.actions.saveDraft();
  repository.actions.startCreate(new Date('2026-12-13T00:00:00Z'));
  assert.equal(repository.actions.startEdit(saved.id), true);
  assert.equal(repository.getSnapshot().draft.date, saved.date);
  assert.deepEqual(repository.getSnapshot().draft.stops, saved.stops);
});

test('selected creation time survives changed stops and multi-day AI suggestions', () => {
  const { fitCreationStops } = load('src/features/itinerary/models/itinerary.ts');
  const { validateStops } = load('src/features/itinerary/schemas.ts');
  const stops = [
    { placeId: 'a', start: '09:00', end: '10:30', dayIndex: 1 },
    { placeId: 'b', start: '14:00', end: '15:30', dayIndex: 1 },
    { placeId: 'c', start: '09:00', end: '10:00', dayIndex: 2 },
  ];
  const scheduled = fitCreationStops(stops, '16:10', '18:00', 2);
  assert.deepEqual(scheduled.map((s) => s.placeId), ['a', 'b', 'c']);
  assert.equal(scheduled[0].start, '16:10');
  assert.equal(scheduled[1].end, '17:10');
  assert.equal(scheduled[2].start, '09:00');
  assert.equal(scheduled[2].end, '18:00');
  assert.equal(validateStops(scheduled, 2), null);
  assert.equal(fitCreationStops(stops, '17:31', '18:00', 2), null);
  assert.equal(fitCreationStops(stops.slice(0, 2), '17:15', '18:00', 1), null);
  assert.equal(stops[0].start, '09:00');
});

test('Explore filtering separates indoor/outdoor from categories', () => {
  const { demoPlaces } = load('src/features/explore/data/demoPlaces.ts');
  const { filterPlaces } = load('src/features/explore/repositories/placeRepository.ts');
  const sonTra = demoPlaces.find((place) => place.id === 'son-tra');
  assert.equal(sonTra.space, 'OUTDOOR');
  assert.equal(sonTra.category, 'Thiên nhiên');
  assert.ok(sonTra.characteristics.includes('Ven biển'));
  assert.equal(filterPlaces(demoPlaces, '', 'Ngoài trời').length, 3);
  assert.equal(filterPlaces(demoPlaces, '', 'Trong nhà').length, 2);
  assert.equal(filterPlaces(demoPlaces, '', 'Tất cả', 'Thiên nhiên').length, 2);
  assert.equal(filterPlaces(demoPlaces, 'Sơn Trà', 'Ngoài trời', 'Thiên nhiên').length, 1);
  assert.equal(filterPlaces(demoPlaces, 'không tồn tại').length, 0);
});

test('itinerary preference selection toggles without mutating saved data', () => {
  const { togglePreference } = load('src/features/itinerary/models/itinerary.ts');
  assert.deepEqual(togglePreference(['Thiên nhiên'], 'Bảo tàng'), ['Thiên nhiên', 'Bảo tàng']);
  assert.deepEqual(togglePreference(['Thiên nhiên', 'Bảo tàng'], 'Thiên nhiên'), ['Bảo tàng']);
});

test('itinerary preferences survive screen remount and reset with a new draft', () => {
  const repository = createItineraryRepository([]);
  repository.actions.togglePreference('Thiên nhiên');
  repository.actions.togglePreference('Kiến trúc');
  assert.deepEqual(repository.getSnapshot().selectedPreferences, [
    'Di sản & văn hóa',
    'Bảo tàng',
    'Kiến trúc',
  ]);
  repository.actions.startCreate();
  assert.deepEqual(repository.getSnapshot().selectedPreferences, [
    'Di sản & văn hóa',
    'Bảo tàng',
    'Thiên nhiên',
  ]);
});

test('legacy quiz answers are not restored for a different quiz', () => {
  const repository = createGameStateRepository({ quizCompleted: true, quizAnswers: [0, 1, 1, 1, 2], points: 120 });
  assert.deepEqual(repository.getSnapshot().quizAnswers, []);
  assert.equal(repository.getSnapshot().quizCompleted, false);
  repository.actions.startQuiz(5);
  assert.deepEqual(repository.getSnapshot().quizAnswers, Array(5).fill(null));
  assert.equal(repository.getSnapshot().quizIndex, 0);
  assert.equal(repository.getSnapshot().points, 120);
});

test('custom navigation preserves stack, tabs and hardware back behavior', () => {
  const { createNavigation } = load('src/app/navigation/createNavigation.ts');
  const navigation = createNavigation({ name: 'home' });
  assert.equal(navigation.actions.canGoBack(), false);
  navigation.actions.navigate('place', 'cham');
  assert.equal(navigation.actions.canGoBack(), true);
  navigation.actions.back();
  assert.deepEqual(navigation.getSnapshot().stack, [{ name: 'home' }]);
  navigation.actions.navigate('itineraryDetail', 'missing');
  navigation.actions.tab('profile');
  assert.deepEqual(navigation.getSnapshot().stack, [{ name: 'profile' }]);
  assert.equal(navigation.actions.canGoBack(), false);
  navigation.actions.reset({ name: 'welcome' });
  assert.deepEqual(navigation.getSnapshot().stack, [{ name: 'welcome' }]);
});

test('navigation rejects unknown route names', () => {
  const { isRouteName } = load('src/app/navigation/types.ts');
  assert.equal(isRouteName('home'), true);
  assert.equal(isRouteName('place'), true);
  assert.equal(isRouteName('unknown-screen'), false);
  assert.equal(isRouteName(null), false);
});

test('draft edits do not change saved itineraries until save', () => {
  const repository = createItineraryRepository();
  const original = structuredClone(repository.getSnapshot().itineraries[0]);
  assert.equal(repository.actions.startEdit(original.id), true);
  const draft = repository.getSnapshot().draft;
  repository.actions.setDraft({
    ...draft,
    title: 'Changed',
    stops: draft.stops.map((stop, index) => (index === 0 ? { ...stop, start: '08:00' } : stop)),
  });
  assert.deepEqual(repository.getSnapshot().itineraries[0], original);
  assert.equal(repository.actions.saveEdit(), original.id);
  assert.equal(repository.getSnapshot().itineraries[0].title, 'Changed');
  assert.equal(repository.getSnapshot().itineraries[0].stops[0].start, '08:00');
  assert.equal(repository.actions.startEdit('missing'), false);
});

test('new drafts are isolated and saved records keep their assigned ID', () => {
  const repository = createItineraryRepository([]);
  assert.equal(repository.actions.saveEdit(), null);
  repository.actions.startCreate();
  repository.actions.setDraft({ ...repository.getSnapshot().draft, title: 'New itinerary' });
  const saved = repository.actions.saveDraft();
  assert.match(saved.id, /^itinerary-/);
  assert.equal(saved.saved, true);
  assert.equal(repository.getSnapshot().itineraries[0].id, saved.id);
  repository.actions.startCreate();
  assert.notEqual(repository.getSnapshot().draft.title, 'New itinerary');
  assert.equal(repository.getSnapshot().itineraries[0].title, 'New itinerary');
});

test('weather replacement preserves time slots and other stops', () => {
  const repository = createItineraryRepository([]);
  const saved = repository.actions.saveDraft();
  const before = structuredClone(saved.stops);
  assert.equal(repository.actions.replaceSonTra(saved.id), saved.id);
  const after = repository.getSnapshot().itineraries[0].stops;
  assert.deepEqual(
    after,
    before.map((stop) => (stop.placeId === 'son-tra' ? { ...stop, placeId: 'bao-tang-dn' } : stop)),
  );
});

test('itinerary allows removing stops and deleting saved records', () => {
  const repository = createItineraryRepository();
  const original = repository.getSnapshot().itineraries[0];
  assert.equal(repository.actions.startEdit(original.id), true);
  const initialStopCount = repository.getSnapshot().draft.stops.length;
  assert.ok(initialStopCount >= 2);

  // Remove first stop
  assert.equal(repository.actions.removeDraftStop(0), true);
  assert.equal(repository.getSnapshot().draft.stops.length, initialStopCount - 1);

  // Save the edit
  repository.actions.saveEdit();
  assert.equal(repository.getSnapshot().itineraries[0].stops.length, initialStopCount - 1);

  // Prevent removing last stop
  while (repository.getSnapshot().draft.stops.length > 1) {
    repository.actions.removeDraftStop(0);
  }
  assert.equal(repository.getSnapshot().draft.stops.length, 1);
  assert.equal(repository.actions.removeDraftStop(0), false);

  // Delete itinerary
  assert.equal(repository.actions.deleteItinerary(original.id), true);
  assert.equal(repository.getSnapshot().itineraries.length, 0);
  assert.equal(repository.actions.deleteItinerary('non-existent-id'), false);
});

test('quiz completion does not award points locally; server result sets balance', () => {
  const repository = createGameStateRepository();
  repository.actions.startQuiz(5);
  assert.equal(repository.getSnapshot().quizIndex, 0);
  while (true) {
    repository.actions.selectAnswer(1);
    repository.actions.confirmAnswer();
    repository.actions.selectAnswer(2);
    assert.equal(repository.getSnapshot().quizSelected, 1);
    if (repository.actions.nextQuestion()) break;
  }
  assert.equal(repository.getSnapshot().points, 0);
  assert.equal(repository.getSnapshot().completionAwarded, 0);
  assert.equal(repository.getSnapshot().quizCompleted, false);
  repository.actions.setQuizResult(50, 50);
  assert.equal(repository.getSnapshot().points, 50);
  assert.equal(repository.getSnapshot().quizCompleted, true);
  repository.actions.startQuiz(3);
  assert.deepEqual(repository.getSnapshot().quizAnswers, [null, null, null]);
  assert.equal(repository.getSnapshot().points, 50);
});

test('feature repositories own independent state and restore saved progress', () => {
  const { createAuthRepository } = load('src/features/auth/repositories/authRepository.ts');
  const { createProfileRepository } = load(
    'src/features/profile/repositories/profileRepository.ts',
  );
  const { createFavoritesRepository } = load(
    'src/features/explore/repositories/favoritesRepository.ts',
  );
  const auth = createAuthRepository(true);
  const profile = createProfileRepository({ name: 'Saved profile', phone: '0123' });
  const favorites = createFavoritesRepository([]);
  auth.actions.logout();
  favorites.actions.toggleFavorite('cham');
  assert.equal(auth.getSnapshot().signedIn, false);
  assert.equal(profile.getSnapshot().name, 'Saved profile');
  assert.deepEqual(favorites.getSnapshot().favorites, ['cham']);
  favorites.actions.toggleFavorite('cham');
  assert.deepEqual(favorites.getSnapshot().favorites, []);
  assert.notEqual(createProfileRepository().getSnapshot().name, 'Saved profile');
  const restored = createGameStateRepository({
    quizCompleted: true,
    points: 70,
    rewardRedeemed: true,
    quizAnswers: [0, 1, 1, 1, 2],
  });
  restored.actions.startQuiz(5);
  assert.equal(restored.getSnapshot().quizIndex, 0);
  assert.equal(restored.getSnapshot().quizCompleted, false);
  assert.deepEqual(restored.getSnapshot().quizAnswers, Array(5).fill(null));
  assert.equal(restored.getSnapshot().completionAwarded, 0);
  assert.equal(restored.actions.redeemReward(), false);
  assert.equal(restored.getSnapshot().points, 70);
});

test('local persistence migrates legacy itineraries without losing other feature data', async () => {
  const { appStateRepository } = load('src/services/storage/appStateRepository.ts');
  const itinerary = createItineraryRepository().getSnapshot().itineraries[0];
  stored = JSON.stringify({
    signedIn: true,
    name: 'Saved profile',
    points: 170,
    favorites: [],
    trips: [itinerary],
  });
  const snapshot = await appStateRepository.load();
  assert.equal(snapshot.name, 'Saved profile');
  assert.equal(snapshot.points, 170);
  assert.deepEqual(snapshot.itineraries, [itinerary]);
  assert.ok(!('trips' in snapshot));
  await appStateRepository.save(snapshot);
  assert.deepEqual(JSON.parse(stored).itineraries, [itinerary]);
  const restored = createItineraryRepository((await appStateRepository.load()).itineraries);
  assert.equal(restored.getSnapshot().itineraries[0].id, itinerary.id);
  stored = JSON.stringify({ itineraries: [], trips: [itinerary] });
  assert.deepEqual((await appStateRepository.load()).itineraries, []);

  // Ensure plaintext token is stripped when saving into danangacy.demo.v1 (BUG-W5-02)
  await appStateRepository.save({
    signedIn: true,
    token: 'plaintext-secret-jwt',
    name: 'Saved profile',
    email: 'a@b.vn',
    phone: '',
    favorites: [],
    quizCompleted: false,
    quizAnswers: [],
    points: 0,
    rewardRedeemed: false,
  });
  assert.equal('token' in JSON.parse(stored), false);
});

test('Views and repositories preserve MVVM dependency boundaries', () => {
  const visit = (directory) =>
    fs
      .readdirSync(directory, { withFileTypes: true })
      .flatMap((entry) =>
        entry.isDirectory()
          ? visit(path.join(directory, entry.name))
          : [path.join(directory, entry.name)],
      );
  for (const file of visit(path.join(root, 'src')).filter((file) => /\.tsx?$/.test(file))) {
    const source = ts.createSourceFile(
      file,
      fs.readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const modules = source.statements
      .filter(ts.isImportDeclaration)
      .map((node) => node.moduleSpecifier.text);
    if (/[\\/](screens|components)[\\/]/.test(file)) {
      assert.ok(
        !modules.some((name) => /\/(repositories|providers|data|models)\//.test(name)),
        `View reads model directly: ${file}`,
      );
    }
    if (/[\\/]repositories[\\/]/.test(file)) {
      assert.ok(
        !modules.some((name) => /navigation|viewmodels|providers|^react$/.test(name)),
        `Repository depends on presentation: ${file}`,
      );
    }
  }
});

test('destination mapping preserves real photo and does not invent coordinates', () => {
  const { mapDestination, filterPlaces } = load('src/features/explore/repositories/placeRepository.ts');
  const place = mapDestination({ id: 60, slug: 'test-place', name: 'Test Place', area: 'Đà Nẵng', description: 'Description', category: 'Văn hóa', environment: 'MIXED', status: 'PUBLISHED', latitude: null, longitude: null, address: null, image_urls: ['https://example.org/photo.jpg'], estimated_visit_minutes: 60 });
  assert.equal(place.backendId, 60);
  assert.equal(place.image.uri, 'https://example.org/photo.jpg');
  assert.ok(Number.isNaN(place.lat));
  assert.ok(Number.isNaN(place.lng));
  assert.equal(filterPlaces([place], '', 'Trong nhà').length, 1);
  assert.equal(filterPlaces([place], '', 'Ngoài trời').length, 1);
});
