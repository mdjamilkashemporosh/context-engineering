import type { Account, Intent, Ticket } from "./types.js";

/** Rough estimate: ~4 characters per token. Good enough for budgeting. */
export const approxTokens = (s: string) => Math.ceil(s.length / 4);

/** Per-section token budgets. Tune these against your eval results. */
export const BUDGET = {
  account: 300,
  tickets: 400,
  articles: 600,
  memory: 150,
};

/** Keep items in priority order until the budget runs out. */
function fit(items: string[], budget: number): string {
  const kept: string[] = [];
  let used = 0;
  for (const item of items) {
    const cost = approxTokens(item);
    if (used + cost > budget) break;
    kept.push(item);
    used += cost;
  }
  return kept.join("\n");
}

/** Only expose the account fields the intent actually needs. */
function accountFacts(a: Account, intent: Intent): string[] {
  const lines = [`Customer: ${a.name}`, `Plan: ${a.plan} (${a.billingCycle})`];
  if (intent === "billing") {
    lines.push(`Payment status: ${a.paymentStatus}`);
    for (const inv of a.lastInvoices.slice(0, 2)) {
      lines.push(
        `Invoice ${inv.id}: $${inv.amount} on ${inv.date} (${inv.status})`,
      );
    }
  }
  if (intent === "account") {
    lines.push(
      `Email on file: ${a.email}`,
      `Payment status: ${a.paymentStatus}`,
    );
  }
  return lines;
}

const formatTicket = (t: Ticket) =>
  `- [${new Date(t.createdAt).toISOString().slice(0, 10)}] (${t.status}) ${t.subject}: ${t.summary}`;

export interface ContextInput {
  intent: Intent;
  account: Account | null;
  tickets: Ticket[];
  articles: string[];
  memories: string[];
}

export function assembleContext(input: ContextInput): string {
  const { intent, account, tickets, articles, memories } = input;
  const sections: string[] = [];

  if (account) {
    sections.push(
      `<account>\n${fit(accountFacts(account, intent), BUDGET.account)}\n</account>`,
    );
  }
  if (memories.length) {
    sections.push(
      `<customer_history>\n${fit(memories, BUDGET.memory)}\n</customer_history>`,
    );
  }
  if (tickets.length) {
    sections.push(
      `<recent_tickets>\n${fit(tickets.map(formatTicket), BUDGET.tickets)}\n</recent_tickets>`,
    );
  }
  if (articles.length) {
    sections.push(
      `<help_articles>\n${fit(articles, BUDGET.articles)}\n</help_articles>`,
    );
  }
  return sections.join("\n\n");
}

/** Naive baseline for evaluation: dump everything, no filtering, no budget. */
export function baselineContext(input: Omit<ContextInput, "intent">): string {
  const { account, tickets, articles, memories } = input;
  return [
    `<account>\n${JSON.stringify(account, null, 2)}\n</account>`,
    `<customer_history>\n${memories.join("\n")}\n</customer_history>`,
    `<recent_tickets>\n${tickets.map(formatTicket).join("\n")}\n</recent_tickets>`,
    `<help_articles>\n${articles.join("\n")}\n</help_articles>`,
  ].join("\n\n");
}
