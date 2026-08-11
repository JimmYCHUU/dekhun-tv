import type { ApiResponse } from './types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

/**
 * Core API client for Dekhun TV.
 * All methods follow the { data, error, meta } response shape.
 */
class ApiClient {
  private accessToken: string | null = null;
  private refreshing: Promise<boolean> | null = null;

  setToken(token: string) {
    this.accessToken = token;
    if (typeof window !== 'undefined') {
      localStorage.setItem('dekhun_access_token', token);
    }
  }

  getToken(): string | null {
    if (this.accessToken) return this.accessToken;
    if (typeof window !== 'undefined') {
      return localStorage.getItem('dekhun_access_token');
    }
    return null;
  }

  clearToken() {
    this.accessToken = null;
    if (typeof window !== 'undefined') {
      localStorage.removeItem('dekhun_access_token');
      localStorage.removeItem('dekhun_refresh_token');
      localStorage.removeItem('dekhun_user');
      // The edge guard in middleware.ts gates /admin on this cookie. Leaving it
      // behind when the session dies means the guard keeps waving requests
      // through to a shell that has no token, which bounces to sign-in again —
      // a redirect loop that looks like the CMS is broken rather than logged
      // out. logout() clears it too; this covers the failed-refresh path, which
      // cannot go through logout().
      document.cookie = 'dekhun_session=; Path=/; Max-Age=0; SameSite=Lax';
    }
  }

  /**
   * Attempt to refresh the access token using the stored refresh token.
   * Returns true if successful, false otherwise.
   */
  private async tryRefreshToken(): Promise<boolean> {
    if (typeof window === 'undefined') return false;

    const refreshToken = localStorage.getItem('dekhun_refresh_token');
    if (!refreshToken) return false;

    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (!response.ok) return false;

      const json = (await response.json()) as ApiResponse<{
        accessToken: string;
        refreshToken: string;
      }>;

      this.setToken(json.data.accessToken);
      localStorage.setItem('dekhun_refresh_token', json.data.refreshToken);
      return true;
    } catch {
      return false;
    }
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
    retried = false,
  ): Promise<ApiResponse<T>> {
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string>),
    };

    // Don't set Content-Type for FormData (multipart)
    if (!(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      // Auto-refresh on 401 (expired token) — once only
      if (response.status === 401 && !retried && this.getToken()) {
        // Deduplicate concurrent refresh attempts
        if (!this.refreshing) {
          this.refreshing = this.tryRefreshToken().finally(() => {
            this.refreshing = null;
          });
        }
        const refreshed = await this.refreshing;
        if (refreshed) {
          return this.request<T>(endpoint, options, true);
        }
        // Refresh failed — redirect to login
        this.clearToken();
        if (typeof window !== 'undefined') {
          // Carry the destination so an expired session returns the editor to
          // the story they were on rather than dumping them at the dashboard.
          const next = encodeURIComponent(
            window.location.pathname + window.location.search,
          );
          window.location.href = `/admin/login?next=${next}`;
        }
      }

      const errorBody = await response.json().catch(() => ({}));
      throw new ApiError(
        (errorBody as Record<string, string>).message || response.statusText,
        response.status,
      );
    }

    return response.json() as Promise<ApiResponse<T>>;
  }

  // ─── PUBLIC ENDPOINTS ────────────────────────────────

  get<T>(endpoint: string) {
    return this.request<T>(endpoint, { method: 'GET' });
  }

  post<T>(endpoint: string, body?: unknown) {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
  }

  put<T>(endpoint: string, body?: unknown) {
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }

  patch<T>(endpoint: string, body?: unknown) {
    return this.request<T>(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  delete<T>(endpoint: string, body?: unknown) {
    return this.request<T>(endpoint, {
      method: 'DELETE',
      body: body ? JSON.stringify(body) : undefined,
    });
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const api = new ApiClient();
