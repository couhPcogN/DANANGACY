import type { AuthTokenResponse, AuthUser } from '../../features/auth/types';
import { API_BASE_URL } from '../../config/api';

export type GoogleOAuthSession = {
  authorization_url: string;
  state: string;
  poll_token: string;
  expires_in: number;
};

type GoogleLinkRequired = {
  link_required: true;
  email: string;
};

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errorMessage = `Yêu cầu thất bại (mã ${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') {
        errorMessage = data.detail;
      } else if (Array.isArray(data?.detail)) {
        errorMessage = data.detail
          .map((d: { msg?: string }) => d.msg || 'Dữ liệu không hợp lệ')
          .join(', ');
      }
    } catch {
      // Dùng thông báo mặc định nếu không parse được JSON
    }
    throw new Error(errorMessage);
  }
  return res.json() as Promise<T>;
}

export const authService = {
  async startGoogle(signal: AbortSignal): Promise<GoogleOAuthSession> {
    if (
      !/^https:\/\//i.test(API_BASE_URL) &&
      !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/i.test(API_BASE_URL)
    ) {
      throw new Error(
        'Đăng nhập Google cần API qua HTTPS hoặc localhost. Hãy cấu hình EXPO_PUBLIC_API_URL.',
      );
    }
    const res = await fetch(`${API_BASE_URL}/api/auth/google/start`, {
      method: 'POST',
      signal,
    });
    return handleResponse<GoogleOAuthSession>(res);
  },

  async pollGoogle(
    session: GoogleOAuthSession,
    signal: AbortSignal,
    linkPassword?: string,
  ): Promise<AuthTokenResponse | GoogleLinkRequired | null> {
    const res = await fetch(`${API_BASE_URL}/api/auth/google/poll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        state: session.state,
        poll_token: session.poll_token,
        link_password: linkPassword,
      }),
      signal,
    });
    return handleResponse<AuthTokenResponse | GoogleLinkRequired | null>(res);
  },

  async login(email: string, password: string): Promise<AuthTokenResponse> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      return await handleResponse<AuthTokenResponse>(res);
    } catch (err: unknown) {
      if (
        err instanceof Error &&
        (err.message.includes('fetch') || err.message.includes('Network'))
      ) {
        throw new Error(`Không thể kết nối đến máy chủ API (${API_BASE_URL}).`);
      }
      throw err;
    }
  },

  async register(email: string, password: string, displayName: string): Promise<AuthTokenResponse> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          display_name: displayName,
        }),
      });
      return await handleResponse<AuthTokenResponse>(res);
    } catch (err: unknown) {
      if (
        err instanceof Error &&
        (err.message.includes('fetch') || err.message.includes('Network'))
      ) {
        throw new Error(`Không thể kết nối đến máy chủ API (${API_BASE_URL}).`);
      }
      throw err;
    }
  },

  async getMe(token: string): Promise<AuthUser> {
    const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    return await handleResponse<AuthUser>(res);
  },

  async updateProfile(displayName: string, token: string, phone?: string): Promise<AuthUser> {
    const body: { display_name: string; phone?: string } = { display_name: displayName };
    if (phone !== undefined) {
      body.phone = phone;
    }
    const res = await fetch(`${API_BASE_URL}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    return await handleResponse<AuthUser>(res);
  },
};
