import { Redis } from '@upstash/redis';
import { getEnv } from '../config';
import { WhatsAppMessage } from './types';

export type SessionState =
  | 'idle'
  | 'awaiting_institution'
  | 'awaiting_counter'
  | 'awaiting_intake'
  | 'awaiting_name'
  | 'awaiting_confirmation'
  | 'in_queue'
  | 'checking_status'
  | 'support_escalated';

export interface SessionData {
  statusTokenIds?: number[];
  statusOffset?: number;
  statusHasMore?: boolean;
  statusFilter?: string;
  listRows?: Array<{ id: string; title: string; description?: string }>;
  listPage?: number;
  institutionId?: string;
  institutionName?: string;
  institutionCode?: string;
  counterId?: string;
  counterName?: string;
  counterPrefix?: string;
  customerName?: string;
  customerCnic?: string;
  referralSource?: 'website' | 'institution' | 'other';
  referralOrganization?: string;
  institutionType?: string;
  reuseIntake?: boolean;
  profileRef?: number;
  profileInstitutionId?: string;
  priorityReason?: 'elderly' | 'disability';
  tokenNumber?: string;
  tokenId?: string;
  lastMessageId?: string;
  flow?: 'join_queue' | 'check_status' | 'cancel_token' | 'support';
  step?: number;
  awaitingHuman?: boolean;
}

export interface UserSession {
  phone: string;
  state: SessionState;
  data: SessionData;
  updatedAt: number;
  createdAt: number;
}

const SESSION_PREFIX = 'wa:session:';
const SESSION_TTL_SECONDS = getEnv().SESSION_TTL_HOURS * 3600;

let redis: Redis | null = null;
let redisHealthy = true;
const memorySessions = new Map<string, UserSession>();

function getRedis(): Redis {
  if (!redis) {
    const env = getEnv();
    redis = new Redis({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return redis;
}

type RedisResult<T> = { ok: true; value: T } | { ok: false };

/**
 * Upstash is the preferred store, but a dead/removed database must not take
 * the whole bot down (every message reads a session). On the first failure we
 * disable Redis for this process and keep sessions in memory instead.
 */
async function tryRedis<T>(operation: (client: Redis) => Promise<T>): Promise<RedisResult<T>> {
  if (!redisHealthy) return { ok: false };
  try {
    return { ok: true, value: await operation(getRedis()) };
  } catch (error) {
    redisHealthy = false;
    console.warn(
      '⚠️  Session store unreachable — using in-memory sessions for this process. ' +
        'Fix UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN to restore restart-safe sessions.',
      error instanceof Error ? error.message : error
    );
    return { ok: false };
  }
}

function freshSession(phone: string): UserSession {
  const now = Date.now();
  return { phone, state: 'idle', data: {}, updatedAt: now, createdAt: now };
}

function readMemory(key: string): UserSession | null {
  const session = memorySessions.get(key);
  if (!session) return null;
  if (Date.now() - session.updatedAt > SESSION_TTL_SECONDS * 1000) {
    memorySessions.delete(key);
    return null;
  }
  return session;
}

async function readSession(
  key: string
): Promise<{ session: UserSession | null; redis: boolean }> {
  const cached = await tryRedis((client) => client.get<UserSession>(key));
  if (cached.ok) return { session: cached.value ?? null, redis: true };
  return { session: readMemory(key), redis: false };
}

async function writeSession(
  key: string,
  session: UserSession,
  toRedis: boolean
): Promise<void> {
  if (toRedis) {
    const written = await tryRedis((client) =>
      client.set(key, session, { ex: SESSION_TTL_SECONDS })
    );
    if (written.ok) return;
  }
  memorySessions.set(key, session);
}

export async function getSession(phone: string): Promise<UserSession> {
  const key = `${SESSION_PREFIX}${phone}`;
  const { session, redis: fromRedis } = await readSession(key);
  if (session) return session;

  const fresh = freshSession(phone);
  await writeSession(key, fresh, fromRedis);
  return fresh;
}

export async function updateSession(
  phone: string,
  updates: Partial<Pick<UserSession, 'state' | 'data'>> & { lastMessageId?: string }
): Promise<UserSession> {
  const key = `${SESSION_PREFIX}${phone}`;
  const { session, redis: fromRedis } = await readSession(key);

  const updated: UserSession = {
    ...(session ?? freshSession(phone)),
    ...updates,
    data: { ...(session?.data ?? {}), ...updates.data },
    updatedAt: Date.now(),
  };

  if (updates.lastMessageId) {
    updated.data = { ...updated.data, lastMessageId: updates.lastMessageId };
  }

  await writeSession(key, updated, fromRedis);
  return updated;
}

export async function clearSession(phone: string): Promise<void> {
  const key = `${SESSION_PREFIX}${phone}`;
  memorySessions.delete(key);
  await tryRedis((client) => client.del(key));
}

export async function resetSession(phone: string): Promise<UserSession> {
  const key = `${SESSION_PREFIX}${phone}`;
  const fresh = freshSession(phone);
  await writeSession(key, fresh, true);
  return fresh;
}

function pruneMemory(): number {
  let cleaned = 0;
  for (const [key, session] of memorySessions) {
    if (Date.now() - session.updatedAt > SESSION_TTL_SECONDS * 1000) {
      memorySessions.delete(key);
      cleaned++;
    }
  }
  return cleaned;
}

export async function cleanupExpiredSessions(): Promise<number> {
  let cleaned = pruneMemory();
  const pattern = `${SESSION_PREFIX}*`;

  const result = await tryRedis(async (client) => {
    let removed = 0;
    let cursor = 0;
    do {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const page: any = await client.scan(cursor, { match: pattern, count: 100 });
      cursor = page.cursor;
      for (const key of page.keys) {
        const session = await client.get<UserSession>(key);
        if (session && Date.now() - session.updatedAt > SESSION_TTL_SECONDS * 1000) {
          await client.del(key);
          removed++;
        }
      }
    } while (cursor !== 0);
    return removed;
  });

  if (result.ok) cleaned += result.value;
  return cleaned;
}

/** Verifies the configured session backend once at startup. */
export async function checkSessionStore(): Promise<'redis' | 'memory'> {
  const probeKey = `${SESSION_PREFIX}__probe__`;
  const result = await tryRedis(async (client) => {
    await client.set(probeKey, { at: Date.now() }, { ex: 60 });
    const value = await client.get<unknown>(probeKey);
    await client.del(probeKey);
    return value !== null;
  });
  return result.ok && result.value ? 'redis' : 'memory';
}

export function extractPhoneFromMessage(message: WhatsAppMessage): string {
  return message.from.replace(/\D/g, '');
}

export function isInteractiveListReply(message: WhatsAppMessage): message is WhatsAppMessage & { interactive: { type: 'list_reply'; list_reply: { id: string; title: string } } } {
  return message.type === 'interactive' && message.interactive?.type === 'list_reply';
}

export function isInteractiveButtonReply(message: WhatsAppMessage): message is WhatsAppMessage & { interactive: { type: 'button_reply'; button_reply: { id: string; title: string } } } {
  return message.type === 'interactive' && message.interactive?.type === 'button_reply';
}

export function getTextBody(message: WhatsAppMessage): string | null {
  if (message.type === 'text') return message.text?.body?.trim() ?? null;
  if (isInteractiveListReply(message)) return message.interactive.list_reply.id;
  if (isInteractiveButtonReply(message)) return message.interactive.button_reply.id;
  return null;
}

export const clearedIntake: Partial<SessionData> = {
  customerName: undefined, customerCnic: undefined, referralSource: undefined,
  referralOrganization: undefined, reuseIntake: undefined, priorityReason: undefined,
  profileRef: undefined, profileInstitutionId: undefined,
  institutionType: undefined, listRows: undefined, listPage: undefined,
};
