import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { localStorage } from './localStorage';

const TOKEN_SECURE_KEY = 'danangacy.auth.token.v1';
const WEB_TOKEN_FALLBACK_KEY = 'danangacy.auth.token.web.v1';

export type TokenStorageAdapter = {
  isWeb: () => boolean;
  secureGet: (key: string) => Promise<string | null>;
  secureSet: (key: string, value: string) => Promise<void>;
  secureDelete: (key: string) => Promise<void>;
  webGet: (key: string) => Promise<string | null>;
  webSet: (key: string, value: string) => Promise<void>;
  webDelete: (key: string) => Promise<void>;
};

const defaultAdapter: TokenStorageAdapter = {
  isWeb: () => Platform.OS === 'web',
  secureGet: (key) => SecureStore.getItemAsync(key),
  secureSet: (key, value) => SecureStore.setItemAsync(key, value),
  secureDelete: (key) => SecureStore.deleteItemAsync(key),
  webGet: (key) => localStorage.read<string>(key),
  webSet: (key, value) => localStorage.write(key, value),
  webDelete: async (key) => {
    await localStorage.write(key, null);
  },
};

export function createTokenStorage(adapter: TokenStorageAdapter = defaultAdapter) {
  return {
    async getToken(): Promise<string | null> {
      try {
        if (adapter.isWeb()) {
          const val = await adapter.webGet(WEB_TOKEN_FALLBACK_KEY);
          return typeof val === 'string' && val.trim() ? val : null;
        }
        const val = await adapter.secureGet(TOKEN_SECURE_KEY);
        return typeof val === 'string' && val.trim() ? val : null;
      } catch {
        return null;
      }
    },

    async setToken(token: string | null | undefined): Promise<void> {
      const clean = typeof token === 'string' ? token.trim() : '';
      if (!clean) {
        await this.clearToken();
        return;
      }
      if (adapter.isWeb()) {
        await adapter.webSet(WEB_TOKEN_FALLBACK_KEY, clean);
        return;
      }
      await adapter.secureSet(TOKEN_SECURE_KEY, clean);
    },

    async clearToken(): Promise<void> {
      try {
        if (adapter.isWeb()) {
          await adapter.webDelete(WEB_TOKEN_FALLBACK_KEY);
          return;
        }
        await adapter.secureDelete(TOKEN_SECURE_KEY);
      } catch {
        // Ignore missing key errors during cleanup
      }
    },
  };
}

export const tokenStorage = createTokenStorage();
