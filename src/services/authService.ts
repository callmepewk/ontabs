// src/services/authService.ts
// Serviço de Autenticação e Entitlement do Ontabs
// Comunicação soberana com backend local (/api/auth e /api/entitlement).

import { User } from '@/types/domain';
import { hasSessionHint } from './sessionClient';

const VISITOR_KEY = 'ontabs_visitor_id';

export interface EntitlementInfo {
  accessState: string;
  isAuthorized: boolean;
  remainingTrialHours: number;
  reason: string | null;
  plan: {
    code: string;
    name: string;
    priceMonthly: number;
    analysesPerMonth: number;
    maxSongs: number;
    features: string[];
  };
}

export interface AuthService {
  /** RT-06: indício de sessão (cookie anti-CSRF presente). O segredo da sessão é HttpOnly e não é legível. */
  hasSession(): boolean;
  getVisitorId(): string;
  getCurrentUser(): Promise<User | null>;
  login(email: string, password: string): Promise<User>;
  register(email: string, password: string, name?: string, inviteCode?: string): Promise<User>;
  logout(): Promise<void>;
  updateSettings(settings: Partial<User['settings']>): Promise<User>;
  getEntitlementStatus(): Promise<EntitlementInfo>;
}

class SovereignAuthService implements AuthService {
  private cachedUser: User | null = null;

  hasSession(): boolean {
    return hasSessionHint();
  }

  getVisitorId(): string {
    try {
      let id = localStorage.getItem(VISITOR_KEY);
      if (!id) {
        id = `vis_${crypto.randomUUID().replace(/-/g, '')}`; // antes: Math.random (6 caracteres) — é a fronteira de autorização do visitante
        localStorage.setItem(VISITOR_KEY, id);
      }
      return id;
    } catch {
      return 'visitor_session';
    }
  }

  async getCurrentUser(): Promise<User | null> {
    if (!this.hasSession()) return null;

    try {
      const res = await fetch('/api/auth/me');
      if (!res.ok) {
        this.cachedUser = null;
        return null;
      }
      const data = await res.json();
      const user: User = {
        id: data.user.id,
        name: data.user.name,
        email: data.user.email,
        settings: {
          keyBindings: ['a', 's', 'd', 'f', 'g'],
          audioVolume: 0.8,
          reducedMotion: false,
        },
      };
      this.cachedUser = user;
      return user;
    } catch {
      return this.cachedUser;
    }
  }

  async login(email: string, password: string): Promise<User> {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      // V-07: o servidor transfere para a conta o que foi convertido como visitante neste navegador
      headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': this.getVisitorId() },
      body: JSON.stringify({ email, password }),
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Falha ao efetuar login.');
    }

    const data = await res.json();
    // RT-06: a sessão chega como cookie HttpOnly (Set-Cookie); nada é guardado pelo JavaScript
    const user: User = {
      id: data.user.id,
      name: data.user.name,
      email: data.user.email,
      settings: {
        keyBindings: ['a', 's', 'd', 'f', 'g'],
        audioVolume: 0.8,
        reducedMotion: false,
      },
    };
    this.cachedUser = user;
    return user;
  }

  async register(email: string, password: string, name?: string, inviteCode?: string): Promise<User> {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': this.getVisitorId() },
      body: JSON.stringify({ email, password, name, ...(inviteCode ? { inviteCode } : {}) }),
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Falha ao criar conta.');
    }

    const data = await res.json();
    // RT-06: a sessão chega como cookie HttpOnly (Set-Cookie); nada é guardado pelo JavaScript
    const user: User = {
      id: data.user.id,
      name: data.user.name,
      email: data.user.email,
      settings: {
        keyBindings: ['a', 's', 'd', 'f', 'g'],
        audioVolume: 0.8,
        reducedMotion: false,
      },
    };
    this.cachedUser = user;
    return user;
  }

  async logout(): Promise<void> {
    try {
      // o servidor encerra a sessão e apaga os cookies; o anti-CSRF é anexado por installCsrfFetch
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      void err;
    }
    this.cachedUser = null;
  }

  async updateSettings(settings: Partial<User['settings']>): Promise<User> {
    const user = (await this.getCurrentUser()) || {
      id: 'local_user',
      name: 'Você',
      email: 'local@ontabs.app',
      settings: {
        keyBindings: ['a', 's', 'd', 'f', 'g'],
        audioVolume: 0.8,
        reducedMotion: false,
      },
    };
    user.settings = { ...user.settings, ...settings };
    this.cachedUser = user;
    return user;
  }

  async getEntitlementStatus(): Promise<EntitlementInfo> {
    const visitorId = this.getVisitorId();
    const headers: Record<string, string> = { 'X-Visitor-Id': visitorId };

    const res = await fetch('/api/entitlement/status', { headers });
    if (!res.ok) {
      throw new Error('Falha ao consultar estado de entitlement.');
    }
    return await res.json();
  }
}

export const authService: AuthService = new SovereignAuthService();
