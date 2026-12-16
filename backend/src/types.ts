export const INTENTS = [
  "billing",
  "technical",
  "account",
  "shipping",
  "general",
] as const;
export type Intent = (typeof INTENTS)[number];

export interface Invoice {
  id: string;
  amount: number;
  date: string;
  status: "paid" | "unpaid" | "refunded";
}

export interface Account {
  id: string;
  name: string;
  email: string;
  plan: string;
  billingCycle: "monthly" | "yearly";
  paymentStatus: "paid" | "past_due" | "failed";
  lastInvoices: Invoice[];
}

export interface Ticket {
  id: string;
  customerId: string;
  intent: Intent;
  subject: string;
  summary: string;
  status: "open" | "resolved";
  createdAt: number; // epoch ms
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export type Mode = "assembled" | "baseline";

export interface ChatResult {
  reply: string;
  intent: string;
  metrics: {
    mode: Mode;
    contextTokens: number;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
  };
}

export interface Exchange {
  message: string;
  response: ChatResult;
}

export interface Summary {
  subject: string;
  summary: string;
  intent: Intent;
  resolved: boolean;
}

export interface SessionRecord {
  sessionId: string;
  customerId: string;
  mode: Mode;
  exchanges: Exchange[];
  closed: boolean;
  summary: Summary | null;
  createdAt: number;
  updatedAt: number;
}
