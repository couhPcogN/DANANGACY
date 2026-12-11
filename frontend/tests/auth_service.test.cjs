const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function loadTs(relativePath, mocks = {}) {
  const file = path.resolve(root, relativePath);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  const fn = new Function('require', 'module', 'exports', code);
  fn(
    (id) => {
      if (id in mocks) return mocks[id];
      if (id.startsWith('.')) {
        const base = path.resolve(path.dirname(file), id);
        const resolved = [base + '.ts', base + '.tsx', path.join(base, 'index.ts')].find(
          fs.existsSync,
        );
        if (resolved) return loadTs(resolved, mocks);
      }
      return require(id);
    },
    module,
    module.exports,
  );
  return module.exports;
}

test('createAuthRepository initializes, authenticates, and logs out correctly', () => {
  const { createAuthRepository } = loadTs('src/features/auth/repositories/authRepository.ts');
  const repo = createAuthRepository(false);
  assert.equal(repo.getSnapshot().signedIn, false);
  assert.equal(repo.getSnapshot().token, null);
  assert.equal(repo.getSnapshot().user, null);

  repo.actions.setAuthenticated('mock-token-xyz', {
    id: 1,
    email: 'user@test.vn',
    display_name: 'Test User',
  });
  const authed = repo.getSnapshot();
  assert.equal(authed.signedIn, true);
  assert.equal(authed.token, 'mock-token-xyz');
  assert.equal(authed.user.display_name, 'Test User');

  repo.actions.logout();
  const loggedOut = repo.getSnapshot();
  assert.equal(loggedOut.signedIn, false);
  assert.equal(loggedOut.token, null);
  assert.equal(loggedOut.user, null);
});

test('authService handles login with API response', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.ok(url.includes('/api/auth/login'));
    assert.equal(options.method, 'POST');
    const body = JSON.parse(options.body);
    assert.equal(body.email, 'test@danang.vn');
    return {
      ok: true,
      status: 200,
      json: async () => ({
        access_token: 'fake-jwt-token',
        token_type: 'bearer',
        user: { id: 42, email: 'test@danang.vn', display_name: 'Đà Nẵng' },
      }),
    };
  };

  try {
    const { authService } = loadTs('src/services/api/authService.ts');
    const res = await authService.login('test@danang.vn', 'Pass123456');
    assert.equal(res.access_token, 'fake-jwt-token');
    assert.equal(res.user.display_name, 'Đà Nẵng');
  } finally {
    global.fetch = originalFetch;
  }
});

test('authService throws on 401 login error', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ detail: 'Email hoặc mật khẩu không chính xác.' }),
  });

  try {
    const { authService } = loadTs('src/services/api/authService.ts');
    await assert.rejects(
      () => authService.login('wrong@danang.vn', 'WrongPass123'),
      /Email hoặc mật khẩu không chính xác/,
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('authService.updateProfile sends display_name and phone in PATCH body', async () => {
  const originalFetch = global.fetch;
  let capturedBody = null;
  let capturedAuth = '';
  global.fetch = async (url, options) => {
    assert.ok(url.endsWith('/api/auth/profile'));
    assert.equal(options.method, 'PATCH');
    capturedAuth = options.headers.Authorization;
    capturedBody = JSON.parse(options.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        uid: 'usr_1',
        display_name: 'Tên Mới',
        email: 'user@danangacy.vn',
        phone: '0905111222',
        status: 'ACTIVE',
      }),
    };
  };

  try {
    const { authService } = loadTs('src/services/api/authService.ts');
    const updated = await authService.updateProfile('Tên Mới', 'jwt-123', '0905111222');
    assert.equal(capturedAuth, 'Bearer jwt-123');
    assert.deepEqual(capturedBody, { display_name: 'Tên Mới', phone: '0905111222' });
    assert.equal(updated.phone, '0905111222');
  } finally {
    global.fetch = originalFetch;
  }
});

test('createTokenStorage stores tokens in SecureStore on native and falls back cleanly on web', async () => {
  const secureMap = new Map();
  const webMap = new Map();
  const { createTokenStorage } = loadTs('src/services/storage/tokenStorage.ts', {
    'expo-secure-store': {
      getItemAsync: async (k) => secureMap.get(k) ?? null,
      setItemAsync: async (k, v) => {
        secureMap.set(k, v);
      },
      deleteItemAsync: async (k) => {
        secureMap.delete(k);
      },
    },
    'react-native': { Platform: { OS: 'android' } },
    '@react-native-async-storage/async-storage': {
      getItem: async (k) => webMap.get(k) ?? null,
      setItem: async (k, v) => {
        webMap.set(k, v);
      },
    },
  });

  let isWebMode = false;
  const storage = createTokenStorage({
    isWeb: () => isWebMode,
    secureGet: async (k) => secureMap.get(k) ?? null,
    secureSet: async (k, v) => {
      secureMap.set(k, v);
    },
    secureDelete: async (k) => {
      secureMap.delete(k);
    },
    webGet: async (k) => webMap.get(k) ?? null,
    webSet: async (k, v) => {
      webMap.set(k, v);
    },
    webDelete: async (k) => {
      webMap.delete(k);
    },
  });

  await storage.setToken('native-jwt-abc');
  assert.equal(await storage.getToken(), 'native-jwt-abc');
  assert.equal(webMap.size, 0);
  await storage.clearToken();
  assert.equal(await storage.getToken(), null);

  isWebMode = true;
  await storage.setToken('web-jwt-xyz');
  assert.equal(await storage.getToken(), 'web-jwt-xyz');
  assert.equal(secureMap.size, 0);
});

test('QA-E2E-03: demo login shortcut has been removed', () => {
  const authScreenSource = fs.readFileSync(
    path.resolve(root, 'src/features/auth/screens/AuthScreen.tsx'),
    'utf8',
  );
  const authVmSource = fs.readFileSync(
    path.resolve(root, 'src/features/auth/viewmodels/useAuthViewModel.ts'),
    'utf8',
  );
  assert.equal(authScreenSource.includes('fillDemoCredentials'), false);
  assert.equal(authScreenSource.includes('EXPO_PUBLIC_SHOW_DEMO_LOGIN'), false);
  assert.equal(authVmSource.includes('fillDemoCredentials'), false);
});

test('authService starts Google OAuth and polls with the separate session token', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'https://example.test';
  const signal = new AbortController().signal;
  const session = {
    authorization_url: 'https://accounts.google.com/example',
    state: 'state',
    poll_token: 'poll-token',
    expires_in: 300,
  };
  const auth = { access_token: 'mock-app-token', user: { display_name: 'Google User' } };
  const challenge = { link_required: true, email: 'existing@example.test' };
  let calls = 0;
  global.fetch = async (url, options) => {
    assert.equal(options.signal, signal);
    assert.equal(options.method, 'POST');
    calls++;
    if (calls === 1) {
      assert.equal(url, 'https://example.test/api/auth/google/start');
      return { ok: true, json: async () => session };
    }
    assert.equal(url, 'https://example.test/api/auth/google/poll');
    assert.deepEqual(JSON.parse(options.body), {
      state: session.state,
      poll_token: session.poll_token,
      ...(calls === 4 ? { link_password: 'test-password' } : {}),
    });
    return { ok: true, json: async () => (calls === 2 ? null : calls === 3 ? challenge : auth) };
  };
  try {
    const { authService } = loadTs('src/services/api/authService.ts');
    assert.deepEqual(await authService.startGoogle(signal), session);
    assert.equal(await authService.pollGoogle(session, signal), null);
    assert.deepEqual(await authService.pollGoogle(session, signal), challenge);
    assert.deepEqual(await authService.pollGoogle(session, signal, 'test-password'), auth);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = originalUrl;
  }
});
