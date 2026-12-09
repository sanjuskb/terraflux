// =============================================================================
// TerraFlux API Client — Typed functions for all backend endpoints
// =============================================================================
import {
  WeatherSource,
  PollResponse,
  HealthResponse,
  SimulationRequest,
  SimulationResponse,
  PolicyResponse,
  WalletResponse,
  PayoutResponse,
  AuditListResponse,
  IdentityResponse,
  PaymentOrderResponse,
  PaymentVerifyRequest,
  PaymentVerifyResponse,
  NotificationListResponse,
  AcknowledgeResponse,
  ApiError,
} from './types';

import { createClient } from './supabase';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

const getAuthHeader = async (): Promise<Record<string, string>> => {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.access_token) {
    return { Authorization: `Bearer ${session.access_token}` };
  }
  return {};
};

/**
 * Generic fetch wrapper with typed error handling.
 * Throws ApiError for non-2xx responses, or a generic Error for network failures.
 */
async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  let res: Response;
  try {
    const authHeader = await getAuthHeader();
    const headers = new Headers(options?.headers);
    headers.set('Content-Type', 'application/json');
    if (authHeader.Authorization) {
      headers.set('Authorization', authHeader.Authorization);
    }

    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch (err) {
    throw new Error(
      `Network error: Unable to reach backend at ${API_BASE}. ` +
      `Is the backend running? (${err instanceof Error ? err.message : String(err)})`
    );
  }

  if (!res.ok) {
    let detail = null;
    try {
      detail = await res.json();
    } catch {
      // Response may not be JSON
    }
    throw new ApiError(res.status, detail, `API ${res.status}: ${path}`);
  }

  return res.json() as Promise<T>;
}

export const api = {
  // ── Health ──────────────────────────────────────────────────────────────
  async getHealth(): Promise<HealthResponse> {
    return apiFetch<HealthResponse>('/health', { cache: 'no-store' });
  },

  // ── Identity ────────────────────────────────────────────────────────────
  async getMe(): Promise<IdentityResponse> {
    return apiFetch<IdentityResponse>('/me', { cache: 'no-store' });
  },

  // ── Weather ─────────────────────────────────────────────────────────────
  async getProvidersHealth(): Promise<WeatherSource[]> {
    return apiFetch<WeatherSource[]>('/weather/sources', { cache: 'no-store' });
  },

  async triggerWeatherPoll(): Promise<PollResponse> {
    return apiFetch<PollResponse>('/weather/poll', { method: 'POST' });
  },

  // ── Simulation ──────────────────────────────────────────────────────────
  async runSimulation(request: SimulationRequest): Promise<SimulationResponse> {
    return apiFetch<SimulationResponse>('/simulations', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  },

  // ── Policy ──────────────────────────────────────────────────────────────
  async getPolicy(policyId: string): Promise<PolicyResponse> {
    return apiFetch<PolicyResponse>(`/policies/${encodeURIComponent(policyId)}`, {
      cache: 'no-store',
    });
  },

  // ── Wallet ──────────────────────────────────────────────────────────────
  async getWallet(_walletId?: string): Promise<WalletResponse> {
    // Uses the authenticated /wallets/me endpoint — ownership derived from JWT
    return apiFetch<WalletResponse>('/wallets/me', {
      cache: 'no-store',
    });
  },

  // ── Payout ──────────────────────────────────────────────────────────────
  async getPayout(payoutId: string): Promise<PayoutResponse> {
    return apiFetch<PayoutResponse>(`/payouts/${encodeURIComponent(payoutId)}`, {
      cache: 'no-store',
    });
  },

  // ── Audit ───────────────────────────────────────────────────────────────
  async getAuditEvents(policyId: string, limit: number = 50): Promise<AuditListResponse> {
    return apiFetch<AuditListResponse>(
      `/policies/${encodeURIComponent(policyId)}/audit?limit=${limit}`,
      { cache: 'no-store' }
    );
  },

  // ── Payments (Phase 3C) ─────────────────────────────────────────────────
  async createPaymentOrder(policyId: string): Promise<PaymentOrderResponse> {
    return apiFetch<PaymentOrderResponse>(
      `/policies/${encodeURIComponent(policyId)}/payments/order`,
      { method: 'POST' }
    );
  },

  async verifyPayment(policyId: string, data: PaymentVerifyRequest): Promise<PaymentVerifyResponse> {
    return apiFetch<PaymentVerifyResponse>(
      `/policies/${encodeURIComponent(policyId)}/payments/verify`,
      { method: 'POST', body: JSON.stringify(data) }
    );
  },

  // ── Notifications (Phase 4) ─────────────────────────────────────────────
  async getNotifications(): Promise<NotificationListResponse> {
    return apiFetch<NotificationListResponse>('/notifications', { cache: 'no-store' });
  },

  async acknowledgeNotification(notificationId: string): Promise<AcknowledgeResponse> {
    return apiFetch<AcknowledgeResponse>(
      `/notifications/${encodeURIComponent(notificationId)}/acknowledge`,
      { method: 'POST' }
    );
  },

  // ── Policy Creation ─────────────────────────────────────────────────────
  async createPolicy(data: {
    name: string;
    region_id: string;
    start_at: string;
    end_at: string;
    premium_amount_paise: number;
    coverage_amount_paise: number;
    currency?: string;
  }): Promise<PolicyResponse> {
    return apiFetch<PolicyResponse>('/policies', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // ── AI Assistance ───────────────────────────────────────────────────────
  async getAiExplanation(policyId: string, eventType?: string): Promise<Record<string, unknown>> {
    const params = eventType ? `?event_type=${encodeURIComponent(eventType)}` : '';
    return apiFetch<Record<string, unknown>>(
      `/ai/explain/${encodeURIComponent(policyId)}${params}`,
      { cache: 'no-store' }
    );
  },

  // ── Voice ───────────────────────────────────────────────────────────────
  async getVoiceJobs(): Promise<Record<string, unknown>[]> {
    return apiFetch<Record<string, unknown>[]>('/voice/jobs', { cache: 'no-store' });
  },

  // ── Evidence/Audit (all policies) ───────────────────────────────────────
  async getAllAuditEvents(policyId: string, limit: number = 100): Promise<AuditListResponse> {
    return apiFetch<AuditListResponse>(
      `/policies/${encodeURIComponent(policyId)}/audit?limit=${limit}`,
      { cache: 'no-store' }
    );
  },
};
