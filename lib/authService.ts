// ============================================================================
// AGX Native Authentication Service & Session Lifecycle
// 100% Native MySQL Database & Node.js Express Backend
// Zero Hardcoded Passwords or Unverified OAuth Spoofing
// ============================================================================
import { UserProfile, UserRole } from '../types/crm';
import { apiClient } from './apiClient';

function isTokenUnexpired(token: string | null): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    let padded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4) padded += '=';
    const payload = JSON.parse(atob(padded));
    if (payload?.exp && payload.exp * 1000 <= Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getStaffAuthItem(key: string): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(key) || sessionStorage.getItem(key);
}

export const authService = {
  async getSession() {
    const staff = this.getStaffSession();
    if (staff) {
      return { user: { id: staff.id, email: staff.email, user_metadata: { role: staff.role, full_name: staff.fullName } } };
    }
    const partner = this.getCurrentPartner();
    if (partner) {
      return { user: { id: partner.id, email: partner.email, user_metadata: { role: 'Partner', full_name: partner.name } } };
    }
    return null;
  },

  async getCurrentUserProfile(): Promise<UserProfile | null> {
    const local = this.getStaffSession();
    try {
      const res = (await apiClient.get<any>('/auth/me')) as any;
      if (res && res.success && res.user) {
        if (!local || res.user.email?.toLowerCase() === local.email?.toLowerCase() || res.user.id === local.id) {
          const profile: UserProfile = {
            id: res.user.id,
            email: res.user.email,
            fullName: res.user.fullName || res.user.full_name,
            role: res.user.role as UserRole,
            avatarUrl: res.user.avatarUrl || res.user.avatar_url,
            department: res.user.department,
            phone: res.user.phone,
            isActive: true,
            twoFactorEnabled: Boolean(res.user.totpEnabled),
            permissions: res.user.permissions || {}
          };
          this.setStaffSession(profile);
          return profile;
        }
      }
    } catch {}
    return local;
  },

  // Staff Sign In with Email & Password (MySQL PBKDF2 + JWT)
  async signIn(
    email: string,
    password: string,
    rememberMe: boolean = true,
    options?: { totpCode?: string; challengeToken?: string }
  ): Promise<{ profile: UserProfile | null; requiresTotp?: boolean; challengeToken?: string; error: Error | null }> {
    try {
      const trimmedEmail = email.trim().toLowerCase();
      const trimmedPass = password.trim();

      if (!options?.challengeToken && (!trimmedEmail || !trimmedPass)) {
        return { profile: null, error: new Error('Please enter both email and password.') };
      }

      let networkUnreachable = false;
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            options?.challengeToken
              ? { challengeToken: options.challengeToken, totpCode: options.totpCode }
              : { email: trimmedEmail, password: trimmedPass, totpCode: options?.totpCode }
          )
        });
        const backendData = await res.json().catch(() => null);

        if (backendData && backendData.requiresTotp && backendData.challengeToken) {
          return {
            profile: null,
            requiresTotp: true,
            challengeToken: backendData.challengeToken,
            error: null
          };
        }

        if (res.ok && backendData && backendData.success && backendData.user) {
          const staffProfile: UserProfile = {
            id: backendData.user.id,
            email: backendData.user.email,
            fullName: backendData.user.fullName,
            role: backendData.user.role as UserRole,
            department: backendData.user.department,
            phone: backendData.user.phone,
            avatarUrl: backendData.user.avatarUrl,
            isActive: true,
            twoFactorEnabled: Boolean(backendData.user.totpEnabled),
            permissions: backendData.user.permissions || {},
            lastActiveAt: new Date().toISOString()
          };
          this.setStaffSession(staffProfile, backendData.token, rememberMe);
          this.notifyAuthChange('SIGNED_IN', staffProfile);
          return { profile: staffProfile, error: null };
        }

        if (res.status === 503 && backendData?.offline) {
          networkUnreachable = true;
        } else {
          return {
            profile: null,
            error: new Error(backendData?.error || 'Invalid email or password.')
          };
        }
      } catch {
        networkUnreachable = true;
      }

      return {
        profile: null,
        error: new Error(networkUnreachable ? 'Authentication server is offline. Please verify MySQL and backend server are running.' : 'Invalid email or password.')
      };
    } catch (err: any) {
      return { profile: null, error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  // Staff Profile Creation in MySQL (Super Admin only)
  async signUp(
    email: string,
    password: string,
    fullName: string,
    role: UserRole = 'Developer',
    department: string = 'Engineering',
    phone?: string,
    permissions?: any
  ): Promise<{ profile: UserProfile | null; error: Error | null }> {
    try {
      const trimmedEmail = email.trim().toLowerCase();
      if (!password || password.trim().length < 8) {
        return { profile: null, error: new Error('Staff password must be at least 8 characters long.') };
      }
      const avatarUrl = `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(fullName)}`;
      const userId = crypto.randomUUID ? crypto.randomUUID() : `user-${Date.now()}`;

      const res = await apiClient.post('/crm/profiles', {
        id: userId,
        email: trimmedEmail,
        full_name: fullName,
        role,
        department,
        phone: phone || null,
        password_hash: password.trim(),
        is_active: 1,
        permissions: permissions || {},
        avatar_url: avatarUrl
      });

      if (!res.success) {
        return { profile: null, error: new Error(res.error || 'Failed to create staff profile') };
      }

      const newProfile: UserProfile = {
        id: res.id || userId,
        email: trimmedEmail,
        fullName,
        role,
        department,
        phone,
        avatarUrl,
        lastActiveAt: new Date().toISOString()
      };

      return { profile: newProfile, error: null };
    } catch (err: any) {
      return { profile: null, error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  getStaffSession(): UserProfile | null {
    if (typeof window === 'undefined') return null;
    try {
      const isAuth = getStaffAuthItem('agx_crm_authenticated') === 'true';
      const raw = getStaffAuthItem('agx_crm_current_user');
      const token = getStaffAuthItem('agx_crm_token');
      if (isAuth && raw && isTokenUnexpired(token)) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.role && parsed.email) {
          return parsed as UserProfile;
        }
      }
      if (isAuth && token && !isTokenUnexpired(token)) {
        localStorage.removeItem('agx_crm_authenticated');
        localStorage.removeItem('agx_crm_current_user');
        localStorage.removeItem('agx_crm_token');
        sessionStorage.removeItem('agx_crm_authenticated');
        sessionStorage.removeItem('agx_crm_current_user');
        sessionStorage.removeItem('agx_crm_token');
      }
    } catch (e) {
      console.warn('Error reading staff session:', e);
    }
    return null;
  },

  setStaffSession(profile: UserProfile, token?: string, rememberMe?: boolean): void {
    if (typeof window === 'undefined') return;
    try {
      const sanitizedProfile = { ...profile };
      delete sanitizedProfile.passwordHash;
      const existingToken = token || getStaffAuthItem('agx_crm_token');
      const useSessionStorage = rememberMe === false || (rememberMe === undefined && Boolean(sessionStorage.getItem('agx_crm_token')) && !localStorage.getItem('agx_crm_token'));
      const targetStorage = useSessionStorage ? sessionStorage : localStorage;
      const otherStorage = useSessionStorage ? localStorage : sessionStorage;

      otherStorage.removeItem('agx_crm_authenticated');
      otherStorage.removeItem('agx_crm_current_user');
      otherStorage.removeItem('agx_crm_token');

      targetStorage.setItem('agx_crm_authenticated', 'true');
      targetStorage.setItem('agx_crm_current_user', JSON.stringify(sanitizedProfile));
      if (existingToken) {
        targetStorage.setItem('agx_crm_token', existingToken);
      }
    } catch (e) {
      console.warn('Error saving staff session:', e);
    }
  },

  clearStaffSession(): void {
    if (typeof window === 'undefined') return;
    try {
      const token = getStaffAuthItem('agx_crm_token');
      if (token) {
        fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          keepalive: true
        }).catch(() => {});
      }
      localStorage.removeItem('agx_crm_authenticated');
      localStorage.removeItem('agx_crm_current_user');
      localStorage.removeItem('agx_crm_token');
      sessionStorage.removeItem('agx_crm_authenticated');
      sessionStorage.removeItem('agx_crm_current_user');
      sessionStorage.removeItem('agx_crm_token');
      this.notifyAuthChange('SIGNED_OUT', null);
    } catch (e) {
      console.warn('Error clearing staff session:', e);
    }
  },

  async signOut(): Promise<void> {
    this.clearStaffSession();
  },

  getCurrentPartner(): any | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem('agx_crm_current_partner');
      const token = localStorage.getItem('agx_crm_partner_token');
      if (raw && isTokenUnexpired(token)) {
        const parsed = JSON.parse(raw);
        if (parsed?.id === 'demo-partner-001' || parsed?.email === 'alex@apexdesign.studio') {
          localStorage.removeItem('agx_crm_current_partner');
          localStorage.removeItem('agx_crm_partner_token');
          return null;
        }
        return parsed;
      }
      if (raw && token && !isTokenUnexpired(token)) {
        localStorage.removeItem('agx_crm_current_partner');
        localStorage.removeItem('agx_crm_partner_token');
      }
    } catch (e) {
      console.warn(e);
    }
    return null;
  },

  setPartnerSession(partner: any, token?: string) {
    if (typeof window === 'undefined' || !partner) return;
    if (partner.id === 'demo-partner-001' || partner.email === 'alex@apexdesign.studio') {
      localStorage.removeItem('agx_crm_current_partner');
      return;
    }
    try {
      const sanitized = { ...partner };
      delete sanitized.passwordHash;
      delete sanitized.password_hash;
      localStorage.setItem('agx_crm_current_partner', JSON.stringify(sanitized));
      if (token) {
        localStorage.setItem('agx_crm_partner_token', token);
      }
      this.notifyAuthChange('PARTNER_UPDATED', sanitized);
    } catch (e) {
      console.warn(e);
    }
  },

  signOutPartner() {
    if (typeof window === 'undefined') return;
    const partnerToken = localStorage.getItem('agx_crm_partner_token');
    if (partnerToken) {
      fetch('/api/auth/partner/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${partnerToken}` },
        keepalive: true
      }).catch(() => {});
    }
    localStorage.removeItem('agx_crm_current_partner');
    localStorage.removeItem('agx_crm_partner_token');
    localStorage.removeItem('agx_crm_partner_passwords');
    this.notifyAuthChange('PARTNER_SIGNED_OUT', null);
  },

  clearPartnerSession() {
    this.signOutPartner();
  },

  async partnerSignIn(email: string, password: string): Promise<{ partner: any | null; error: Error | null }> {
    try {
      const trimmedEmail = email.trim().toLowerCase();
      const trimmedPass = password.trim();

      if (!trimmedEmail || !trimmedPass) {
        return { partner: null, error: new Error('Please enter both email and password.') };
      }

      const res = await fetch('/api/auth/partner/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, password: trimmedPass })
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data && data.success && data.partner) {
        this.setPartnerSession(data.partner, data.token);
        return { partner: data.partner, error: null };
      }

      return { partner: null, error: new Error(data?.error || 'Invalid partner email or password.') };
    } catch (err: any) {
      return { partner: null, error: err instanceof Error ? err : new Error('Partner authentication server unreachable.') };
    }
  },

  async partnerSignUp(data: {
    name: string;
    email: string;
    password?: string;
    company?: string;
    phone?: string;
    payoutMethod?: string;
    payoutDetails?: any;
  }): Promise<{ partner: any | null; error: Error | null }> {
    try {
      const trimmedEmail = data.email.trim().toLowerCase();
      const trimmedName = data.name.trim();
      const cleanPassword = (data.password || '').trim();

      if (!trimmedEmail || !trimmedName) {
        return { partner: null, error: new Error('Name and email are required.') };
      }
      if (cleanPassword.length < 8) {
        return { partner: null, error: new Error('Password must be at least 8 characters long.') };
      }

      const res = await fetch('/api/auth/partner/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          password: cleanPassword,
          company: data.company || '',
          phone: data.phone || '',
          payoutMethod: data.payoutMethod || 'UPI',
          payoutDetails: data.payoutDetails || {}
        })
      });

      const resData = await res.json().catch(() => null);
      if (res.ok && resData && resData.success && resData.partner) {
        this.setPartnerSession(resData.partner, resData.token);
        return { partner: resData.partner, error: null };
      }

      return { partner: null, error: new Error(resData?.error || 'Partner registration failed') };
    } catch (err: any) {
      return { partner: null, error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  // Google Sign-In for Partner Portal — sends verified idToken OR accessToken to backend
  async signInWithGooglePartner(): Promise<{ partner: any | null; error: Error | null }> {
    try {
      const googleClientId =
        (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID) ||
        (typeof window !== 'undefined' && (window as any).VITE_GOOGLE_CLIENT_ID) ||
        '25737906643-4838dv0vq39m33j3p7m8cclk194d4dqu.apps.googleusercontent.com';

      if (typeof window === 'undefined' || !(window as any).google?.accounts?.id || !googleClientId) {
        return {
          partner: null,
          error: new Error('Google Identity Services failed to load. Please sign in with email and password or disable ad blockers.')
        };
      }

      return new Promise((resolve) => {
        let hasResolved = false;

        const finish = (result: { partner: any | null; error: Error | null }) => {
          if (hasResolved) return;
          hasResolved = true;
          clearTimeout(safetyTimer);
          resolve(result);
        };

        const safetyTimer = setTimeout(() => {
          finish({ partner: null, error: new Error('Google sign-in timed out or popup was closed.') });
        }, 120000);

        const exchangeToken = async (payload: { idToken?: string; accessToken?: string }) => {
          try {
            const res = await fetch('/api/auth/google/partner', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
            const data = await res.json().catch(() => null);
            if (res.ok && data && data.success && data.partner) {
              this.setPartnerSession(data.partner, data.token);
              finish({ partner: data.partner, error: null });
              return;
            }
            finish({ partner: null, error: new Error(data?.error || 'Google authentication failed') });
          } catch (err: any) {
            finish({ partner: null, error: err instanceof Error ? err : new Error(String(err)) });
          }
        };

        const handleCredential = async (response: any) => {
          if (!response?.credential) {
            finish({ partner: null, error: new Error('Google credential was empty') });
            return;
          }
          await exchangeToken({ idToken: response.credential });
        };

        (window as any).google.accounts.id.initialize({
          client_id: googleClientId,
          callback: handleCredential,
          auto_select: false,
          cancel_on_tap_outside: true
        });

        (window as any).google.accounts.id.prompt((notification: any) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            try {
              const tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
                client_id: googleClientId,
                scope: 'email profile openid',
                callback: async (tokenRes: any) => {
                  if (tokenRes.error || !tokenRes.access_token) {
                    finish({ partner: null, error: new Error(tokenRes.error_description || tokenRes.error || 'Google popup sign-in cancelled') });
                    return;
                  }
                  await exchangeToken({ accessToken: tokenRes.access_token });
                },
                error_callback: (err: any) => {
                  finish({ partner: null, error: new Error(err?.message || 'Google sign-in popup was closed.') });
                }
              });
              tokenClient.requestAccessToken({ prompt: 'select_account' });
            } catch (popupErr: any) {
              finish({ partner: null, error: popupErr instanceof Error ? popupErr : new Error(String(popupErr)) });
            }
          } else if (notification.isDismissedMoment && notification.isDismissedMoment()) {
            finish({ partner: null, error: null });
          }
        });
      });
    } catch (err: any) {
      return { partner: null, error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  async signInWithGoogle(_redirectPath?: string): Promise<{ partner?: any; error: Error | null }> {
    const result = await this.signInWithGooglePartner();
    return { partner: result.partner, error: result.error };
  },

  async updatePartnerPassword(
    partnerId: string,
    email: string,
    currentPassword: string | null | undefined,
    newPassword: string
  ): Promise<{ success: boolean; error: Error | null }> {
    try {
      const trimmedEmail = email.trim().toLowerCase();
      const trimmedCurrent = currentPassword ? currentPassword.trim() : '';
      const trimmedNew = newPassword.trim();

      if (!trimmedNew || trimmedNew.length < 8) {
        return { success: false, error: new Error('New password must be at least 8 characters long.') };
      }

      const isPartnerContext = typeof window !== 'undefined' && (window.location.pathname.startsWith('/partner') || window.location.hash.startsWith('#partner'));
      const token = typeof window !== 'undefined'
        ? (isPartnerContext
            ? localStorage.getItem('agx_crm_partner_token')
            : (getStaffAuthItem('agx_crm_token') || localStorage.getItem('agx_crm_partner_token')))
        : null;

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/auth/partner/update-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          partnerId,
          email: trimmedEmail,
          oldPassword: trimmedCurrent,
          newPassword: trimmedNew
        })
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data && data.success) {
        const session = this.getCurrentPartner();
        if (session && session.email?.toLowerCase() === trimmedEmail) {
          session.hasPassword = true;
          this.setPartnerSession(session, data.token || undefined);
        }
        return { success: true, error: null };
      }

      return { success: false, error: new Error(data?.error || 'Failed to update password') };
    } catch (err: any) {
      return { success: false, error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  async updateStaffPassword(
    userId: string,
    email: string,
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; error: Error | null }> {
    try {
      const token = typeof window !== 'undefined' ? getStaffAuthItem('agx_crm_token') : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/auth/update-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userId,
          email: email.trim().toLowerCase(),
          oldPassword: currentPassword.trim(),
          newPassword: newPassword.trim()
        })
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && data.success) {
        if (data.token && typeof window !== 'undefined') {
          if (localStorage.getItem('agx_crm_token')) {
            localStorage.setItem('agx_crm_token', data.token);
          } else if (sessionStorage.getItem('agx_crm_token')) {
            sessionStorage.setItem('agx_crm_token', data.token);
          }
        }
        return { success: true, error: null };
      }
      return { success: false, error: new Error(data?.error || 'Failed to update password') };
    } catch (err: any) {
      return { success: false, error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  async setupTotp(currentPassword: string): Promise<{ success: boolean; secret?: string; otpauthUrl?: string; setupToken?: string; error?: string }> {
    try {
      const token = typeof window !== 'undefined' ? getStaffAuthItem('agx_crm_token') : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/auth/totp/setup', {
        method: 'POST',
        headers,
        body: JSON.stringify({ currentPassword })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Failed to initiate 2FA setup' };
      }
      return { success: true, secret: data.secret, otpauthUrl: data.otpauthUrl, setupToken: data.setupToken };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error starting 2FA setup' };
    }
  },

  async enableTotp(setupToken: string, code: string): Promise<{ success: boolean; error?: string }> {
    try {
      const token = typeof window !== 'undefined' ? getStaffAuthItem('agx_crm_token') : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/auth/totp/enable', {
        method: 'POST',
        headers,
        body: JSON.stringify({ setupToken, code })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Failed to verify authenticator code' };
      }
      const existing = this.getStaffSession();
      if (existing) {
        const updated = { ...existing, twoFactorEnabled: true };
        this.setStaffSession(updated, token || undefined, Boolean(typeof window !== 'undefined' && localStorage.getItem('agx_crm_token')));
        this.notifyAuthChange('USER_UPDATED', updated);
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error enabling 2FA' };
    }
  },

  async disableTotp(currentPassword: string, code?: string): Promise<{ success: boolean; error?: string }> {
    try {
      const token = typeof window !== 'undefined' ? getStaffAuthItem('agx_crm_token') : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/auth/totp/disable', {
        method: 'POST',
        headers,
        body: JSON.stringify({ currentPassword, code })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Failed to disable 2FA' };
      }
      const existing = this.getStaffSession();
      if (existing) {
        const updated = { ...existing, twoFactorEnabled: false };
        this.setStaffSession(updated, token || undefined, Boolean(typeof window !== 'undefined' && localStorage.getItem('agx_crm_token')));
        this.notifyAuthChange('USER_UPDATED', updated);
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error disabling 2FA' };
    }
  },

  async logoutOtherDevices(): Promise<{ success: boolean; error?: string }> {
    try {
      const token = typeof window !== 'undefined' ? getStaffAuthItem('agx_crm_token') : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/auth/logout-all', { method: 'POST', headers });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || 'Failed to revoke other sessions' };
      }
      if (data.token && typeof window !== 'undefined') {
        if (localStorage.getItem('agx_crm_token')) {
          localStorage.setItem('agx_crm_token', data.token);
        } else if (sessionStorage.getItem('agx_crm_token')) {
          sessionStorage.setItem('agx_crm_token', data.token);
        }
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error revoking other sessions' };
    }
  },

  notifyAuthChange(event: string, data: any) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('agx_auth_state_change', { detail: { event, data } }));
      if (event.includes('PARTNER')) {
        window.dispatchEvent(new CustomEvent('agx_crm_partner_updated', { detail: data }));
      }
    }
  },

  onAuthStateChange(callback: (event: string, session: any) => void) {
    if (typeof window === 'undefined') return () => {};
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      callback(detail?.event || 'USER_UPDATED', detail?.data || null);
    };
    window.addEventListener('agx_auth_state_change', handler);
    return () => {
      window.removeEventListener('agx_auth_state_change', handler);
    };
  }
};

export default authService;
