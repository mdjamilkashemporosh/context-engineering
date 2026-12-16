import { redis } from "./redis.js";
import type {
  Account,
  ChatTurn,
  Exchange,
  Intent,
  Mode,
  SessionRecord,
  Summary,
  Ticket,
} from "./types.js";

const DAY_MS = 86_400_000;

/* ---------- Accounts: exact structured data, stored as JSON ---------- */

export async function saveAccount(account: Account) {
  await redis.set(`account:${account.id}`, JSON.stringify(account));
}

export async function getAccount(id: string): Promise<Account | null> {
  const raw = await redis.get(`account:${id}`);
  return raw ? (JSON.parse(raw) as Account) : null;
}

export async function listCustomers(): Promise<Pick<Account, "id" | "name">[]> {
  const customers = new Map<string, Pick<Account, "id" | "name">>();

  for await (const keys of redis.scanIterator({
    MATCH: "account:*",
    COUNT: 100,
  })) {
    if (!keys.length) continue;
    const accounts = await redis.mGet(keys);
    for (const raw of accounts) {
      if (raw === null) continue;
      const { id, name } = JSON.parse(raw) as Account;
      customers.set(id, { id, name });
    }
  }

  return [...customers.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
}

/* ---------- Tickets: sorted set per customer, scored by timestamp ---------- */

export async function addTicket(ticket: Ticket) {
  await redis.zAdd(`tickets:${ticket.customerId}`, {
    score: ticket.createdAt,
    value: JSON.stringify(ticket),
  });
}

export async function getRecentTickets(
  customerId: string,
  opts: { intent?: Intent; days?: number; limit?: number } = {},
): Promise<Ticket[]> {
  const { intent, days = 90, limit = 3 } = opts;
  const since = Date.now() - days * DAY_MS;
  const raw = await redis.zRangeByScore(`tickets:${customerId}`, since, "+inf");
  return raw
    .map((r) => JSON.parse(r) as Ticket)
    .filter((t) => !intent || intent === "general" || t.intent === intent)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit);
}

export async function getAllTickets(customerId: string): Promise<Ticket[]> {
  const raw = await redis.zRange(`tickets:${customerId}`, 0, -1);
  return raw.map((r) => JSON.parse(r) as Ticket);
}

/* ---------- Long-term memory: short outcome summaries per customer ---------- */

export async function addMemory(customerId: string, note: string) {
  const key = `memory:${customerId}`;
  await redis.lPush(key, JSON.stringify({ note, at: Date.now() }));
  await redis.lTrim(key, 0, 19); // keep the 20 most recent
}

export async function getMemories(
  customerId: string,
  limit = 3,
): Promise<string[]> {
  const raw = await redis.lRange(`memory:${customerId}`, 0, limit - 1);
  return raw.map((r) => {
    const m = JSON.parse(r) as { note: string; at: number };
    return `[${new Date(m.at).toISOString().slice(0, 10)}] ${m.note}`;
  });
}

/* ---------- Short-term memory: current chat session ---------- */

const CHAT_TTL_SECONDS = 60 * 60 * 24;

export async function appendChat(sessionId: string, ...turns: ChatTurn[]) {
  const key = `chat:${sessionId}`;
  await redis.rPush(
    key,
    turns.map((t) => JSON.stringify(t)),
  );
  await redis.expire(key, CHAT_TTL_SECONDS);
}

export async function getChat(
  sessionId: string,
  lastN = 6,
): Promise<ChatTurn[]> {
  const raw = await redis.lRange(`chat:${sessionId}`, -lastN, -1);
  return raw.map((r) => JSON.parse(r) as ChatTurn);
}

export async function getFullChat(sessionId: string): Promise<ChatTurn[]> {
  const raw = await redis.lRange(`chat:${sessionId}`, 0, -1);
  return raw.map((r) => JSON.parse(r) as ChatTurn);
}

export async function clearChat(sessionId: string) {
  await redis.del(`chat:${sessionId}`);
}

/* ---------- Conversations: persisted transcript + summary by session ID ---------- */

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

function sessionKey(sessionId: string) {
  return `session:${sessionId}`;
}

export async function getSessionRecord(
  sessionId: string,
): Promise<SessionRecord | null> {
  const raw = await redis.get(sessionKey(sessionId));
  return raw ? (JSON.parse(raw) as SessionRecord) : null;
}

export async function appendExchange(
  sessionId: string,
  customerId: string,
  mode: Mode,
  exchange: Exchange,
): Promise<SessionRecord> {
  const now = Date.now();
  const record: SessionRecord = (await getSessionRecord(sessionId)) ?? {
    sessionId,
    customerId,
    mode,
    exchanges: [],
    closed: false,
    summary: null,
    createdAt: now,
    updatedAt: now,
  };
  record.customerId = customerId;
  record.mode = mode;
  record.exchanges.push(exchange);
  record.updatedAt = now;
  await redis.set(sessionKey(sessionId), JSON.stringify(record), {
    EX: SESSION_TTL_SECONDS,
  });
  return record;
}

export async function markSessionClosed(
  sessionId: string,
  summary: Summary,
): Promise<SessionRecord | null> {
  const record = await getSessionRecord(sessionId);
  if (!record) return null;
  record.closed = true;
  record.summary = summary;
  record.updatedAt = Date.now();
  await redis.set(sessionKey(sessionId), JSON.stringify(record), {
    EX: SESSION_TTL_SECONDS,
  });
  return record;
}
