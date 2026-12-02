// ============================================================================
// AGX Client-Side API Bridge
// Connects React UI to Hostinger Node.js Express REST API (/api/crm/* & /api/partner/*)
// Surfaces real HTTP/network errors honestly without faking success.
// ============================================================================

const API_BASE = (typeof window !== 'undefined' && window.location.origin)
  ? `${window.location.origin}/api`
  : '/api';

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  count?: number;
  id?: string;
  number?: string;
  error?: string;
  notice?: string;
  deferred?: boolean;
  offline?: boolean;
  statusCode?: number;
  message?: string;
  mysqlConnected?: boolean;
  storageEngine?: string;
}

const getStoredStaffToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('agx_crm_token') || sessionStorage.getItem('agx_crm_token');
};

const getStoredPartnerToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('agx_crm_partner_token') || sessionStorage.getItem('agx_crm_partner_token');
};

const isPartnerBrowserRoute = (): boolean => {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname || '';
  const h = window.location.hash || '';
  return p.startsWith('/partner') || h.startsWith('#partner');
};

const getAuthHeaders = (extraHeaders: Record<string, string> = {}, explicitToken?: string | null): Record<string, string> => {
  const { ['x-auth-scope']: _ignoredScope, ...safeExtra } = extraHeaders;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...safeExtra
  };
  if (typeof window !== 'undefined' && !headers['Authorization'] && explicitToken) {
    headers['Authorization'] = `Bearer ${explicitToken}`;
  }
  return headers;
};

const getTokenForEndpoint = (endpoint: string, explicitScope?: string): string | null => {
  if (typeof window === 'undefined') return null;
  if (explicitScope === 'partner') return getStoredPartnerToken();
  if (explicitScope === 'staff') return getStoredStaffToken();

  if (endpoint.startsWith('/crm') || endpoint === '/auth/me' || endpoint === '/auth/update-password' || endpoint === '/auth/logout') {
    return getStoredStaffToken();
  }
  if (endpoint === '/auth/partner/update-password') {
    return isPartnerBrowserRoute()
      ? getStoredPartnerToken()
      : (getStoredStaffToken() || getStoredPartnerToken());
  }
  if (endpoint.startsWith('/partner') || endpoint.startsWith('/auth/partner/')) {
    return getStoredPartnerToken();
  }
  return isPartnerBrowserRoute()
    ? getStoredPartnerToken()
    : (getStoredStaffToken() || getStoredPartnerToken());
};

async function parseErrorResponse(res: Response): Promise<string> {
  try {
    const json = await res.json();
    if (json && json.error) return String(json.error);
    if (json && json.message) return String(json.message);
  } catch {}
  return `HTTP error ${res.status}`;
}

export const apiClient = {
  async checkHealth() {
    try {
      const res = await fetch(`${API_BASE}/health`, { method: 'GET', credentials: 'omit' });
      if (!res.ok) return { online: false, error: `HTTP ${res.status}` };
      const data = await res.json();
      return { online: true, ...data };
    } catch (err: any) {
      return { online: false, error: err.message };
    }
  },

  async get<T = any>(endpoint: string, extraHeaders: Record<string, string> = {}, options: { signal?: AbortSignal } = {}): Promise<ApiResponse<T>> {
    const normalized = endpoint.startsWith('/') ? endpoint : '/' + endpoint;
    const token = getTokenForEndpoint(normalized, extraHeaders['x-auth-scope']);
    const headers = getAuthHeaders(extraHeaders, token);
    try {
      const res = await fetch(`${API_BASE}${normalized}`, { headers, signal: options.signal });
      if (!res.ok) {
        const errMsg = await parseErrorResponse(res);
        return { success: false, statusCode: res.status, offline: res.status === 503, error: errMsg };
      }
      return await res.json();
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { success: false, offline: false, error: 'Request aborted' };
      }
      console.warn(`[apiClient GET ${endpoint}]`, err.message);
      return { success: false, offline: true, error: err.message };
    }
  },

  async post<T = any>(endpoint: string, payload: any, extraHeaders: Record<string, string> = {}): Promise<ApiResponse<T>> {
    const normalized = endpoint.startsWith('/') ? endpoint : '/' + endpoint;
    const token = getTokenForEndpoint(normalized, extraHeaders['x-auth-scope']);
    const headers = getAuthHeaders(extraHeaders, token);
    try {
      const res = await fetch(`${API_BASE}${normalized}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const errMsg = await parseErrorResponse(res);
        return {
          success: false,
          statusCode: res.status,
          deferred: res.status >= 500,
          offline: res.status === 503,
          error: errMsg
        };
      }
      return await res.json();
    } catch (err: any) {
      console.warn(`[apiClient POST ${endpoint}]`, err.message);
      return { success: false, deferred: true, offline: true, error: err.message };
    }
  },

  async put<T = any>(endpoint: string, payload: any, extraHeaders: Record<string, string> = {}): Promise<ApiResponse<T>> {
    const normalized = endpoint.startsWith('/') ? endpoint : '/' + endpoint;
    const token = getTokenForEndpoint(normalized, extraHeaders['x-auth-scope']);
    const headers = getAuthHeaders(extraHeaders, token);
    try {
      const res = await fetch(`${API_BASE}${normalized}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const errMsg = await parseErrorResponse(res);
        return {
          success: false,
          statusCode: res.status,
          deferred: res.status >= 500,
          offline: res.status === 503,
          error: errMsg
        };
      }
      return await res.json();
    } catch (err: any) {
      console.warn(`[apiClient PUT ${endpoint}]`, err.message);
      return { success: false, deferred: true, offline: true, error: err.message };
    }
  },

  async delete<T = any>(endpoint: string, extraHeaders: Record<string, string> = {}): Promise<ApiResponse<T>> {
    const normalized = endpoint.startsWith('/') ? endpoint : '/' + endpoint;
    const token = getTokenForEndpoint(normalized, extraHeaders['x-auth-scope']);
    const headers = getAuthHeaders(extraHeaders, token);
    try {
      const res = await fetch(`${API_BASE}${normalized}`, { method: 'DELETE', headers });
      if (!res.ok) {
        const errMsg = await parseErrorResponse(res);
        return {
          success: false,
          statusCode: res.status,
          deferred: res.status >= 500,
          offline: res.status === 503,
          error: errMsg
        };
      }
      return await res.json();
    } catch (err: any) {
      console.warn(`[apiClient DELETE ${endpoint}]`, err.message);
      return { success: false, deferred: true, offline: true, error: err.message };
    }
  },

  async upload(
    bucket: string,
    file: File,
    customPath?: string,
    extraHeaders: Record<string, string> = {}
  ): Promise<{ publicUrl: string | null; error: Error | null }> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('bucket', bucket);
      if (customPath) formData.append('customPath', customPath);
      if (extraHeaders['x-portal-token']) {
        formData.append('portalToken', extraHeaders['x-portal-token']);
      }

      const { ['x-auth-scope']: authScope, ...safeExtra } = extraHeaders;
      const headers: Record<string, string> = { ...safeExtra };
      if (typeof window !== 'undefined' && !headers['x-portal-token'] && !headers['Authorization']) {
        const token = authScope === 'partner'
          ? getStoredPartnerToken()
          : (authScope === 'staff' ? getStoredStaffToken() : (isPartnerBrowserRoute() ? getStoredPartnerToken() : getStoredStaffToken()));
        if (token) headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(`${API_BASE}/upload`, {
        method: 'POST',
        headers,
        body: formData
      });
      if (!res.ok) {
        const errMsg = await parseErrorResponse(res);
        throw new Error(errMsg || `Upload failed HTTP ${res.status}`);
      }
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Upload failed');
      return { publicUrl: data.publicUrl, error: null };
    } catch (err: any) {
      console.warn('[apiClient upload]', err.message);
      return { publicUrl: null, error: err };
    }
  }
};

export default apiClient;
