import { describe, it, expect, vi } from 'vitest';

// Set env vars before any imports.
vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.WHATSAPP_TOKEN = 'test-token';
  process.env.WHATSAPP_APP_SECRET = 'test-app-secret';
  process.env.PHONE_NUMBER_ID = '123456789';
  process.env.WEBHOOK_VERIFY_TOKEN = 'test-verify-token-min-32-chars-long';
  process.env.UPSTASH_REDIS_REST_URL = 'https://test.upstash.io';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
  process.env.INTERNAL_API_KEY = 'test-internal-key';
  process.env.BACKEND_API_URL = 'http://localhost:8000/api/v1';
});

vi.mock('../config', () => ({
  getEnv: () => ({
    NODE_ENV: 'test' as const,
    PORT: 3000,
    WHATSAPP_TOKEN: 'test-token',
    PHONE_NUMBER_ID: '123456789',
    WEBHOOK_VERIFY_TOKEN: 'test-verify-token-min-32-chars-long',
    WHATSAPP_API_VERSION: 'v20.0',
    UPSTASH_REDIS_REST_URL: 'https://test.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'test-token',
    BACKEND_API_URL: 'http://localhost:8000/api/v1',
    INTERNAL_API_KEY: 'test-internal-key',
    SESSION_TTL_HOURS: 24,
    SESSION_CLEANUP_INTERVAL_MS: 3_600_000,
    LOG_LEVEL: 'info' as const,
  }),
  validateEnv: vi.fn(),
}));

// Simulate a removed/unreachable Upstash database: every command rejects.
vi.mock('@upstash/redis', () => ({
  Redis: class {
    get() {
      return Promise.reject(new Error('fetch failed'));
    }
    set() {
      return Promise.reject(new Error('fetch failed'));
    }
    del() {
      return Promise.reject(new Error('fetch failed'));
    }
    scan() {
      return Promise.reject(new Error('fetch failed'));
    }
  },
}));

import {
  checkSessionStore,
  clearSession,
  cleanupExpiredSessions,
  getSession,
  updateSession,
} from './whatsapp/session';

describe('session store fallback', () => {
  it('reports the in-memory backend when Redis is unreachable', async () => {
    expect(await checkSessionStore()).toBe('memory');
  });

  it('serves and updates sessions from memory instead of failing', async () => {
    const phone = '923001234567';

    const first = await getSession(phone);
    expect(first.state).toBe('idle');
    expect(first.data).toEqual({});

    const updated = await updateSession(phone, {
      state: 'awaiting_name',
      data: { customerName: 'Ada' },
    });
    expect(updated.state).toBe('awaiting_name');
    expect(updated.data.customerName).toBe('Ada');

    const reread = await getSession(phone);
    expect(reread.state).toBe('awaiting_name');
    expect(reread.data.customerName).toBe('Ada');

    await clearSession(phone);
    const cleared = await getSession(phone);
    expect(cleared.state).toBe('idle');
    expect(cleared.data).toEqual({});
  });

  it('does not throw during cleanup', async () => {
    await expect(cleanupExpiredSessions()).resolves.toBeGreaterThanOrEqual(0);
  });
});
