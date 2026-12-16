import { RedisVectorStore } from "@langchain/redis";
import { Document } from "@langchain/core/documents";
import { connectRedis, redis } from "./redis.js";
import { addMemory, addTicket, saveAccount } from "./stores.js";
import type { Account, Ticket } from "./types.js";
import { embeddings, vectorStoreConfig } from "./vectorstore.js";

const day = 86_400_000;
const daysAgo = (days: number) => Date.now() - days * day;

const accounts: Account[] = [
  {
    id: "cust_1",
    name: "Aisha Rahman",
    email: "aisha@example.com",
    plan: "Pro",
    billingCycle: "monthly",
    paymentStatus: "paid",
    lastInvoices: [
      { id: "INV-1042", amount: 49, date: "2026-12-01", status: "paid" },
      { id: "INV-1031", amount: 29, date: "2026-11-01", status: "paid" },
    ],
  },
  {
    id: "cust_2",
    name: "Tanvir Hasan",
    email: "tanvir@example.com",
    plan: "Free",
    billingCycle: "monthly",
    paymentStatus: "paid",
    lastInvoices: [],
  },
  {
    id: "cust_3",
    name: "Maya Chen",
    email: "maya.chen@example.com",
    plan: "Enterprise",
    billingCycle: "yearly",
    paymentStatus: "paid",
    lastInvoices: [
      { id: "INV-2015", amount: 588, date: "2026-12-01", status: "paid" },
      { id: "INV-1988", amount: 588, date: "2025-12-01", status: "paid" },
    ],
  },
  {
    id: "cust_4",
    name: "Omar Farouk",
    email: "omar.farouk@example.com",
    plan: "Starter",
    billingCycle: "monthly",
    paymentStatus: "past_due",
    lastInvoices: [
      { id: "INV-2077", amount: 19, date: "2026-12-01", status: "unpaid" },
      { id: "INV-2061", amount: 19, date: "2026-11-01", status: "paid" },
    ],
  },
  {
    id: "cust_5",
    name: "Priya Nair",
    email: "priya.nair@example.com",
    plan: "Pro",
    billingCycle: "yearly",
    paymentStatus: "paid",
    lastInvoices: [
      { id: "INV-3011", amount: 490, date: "2026-11-15", status: "paid" },
      { id: "INV-3002", amount: 490, date: "2025-11-15", status: "paid" },
    ],
  },
  {
    id: "cust_6",
    name: "Lucas Meyer",
    email: "lucas.meyer@example.com",
    plan: "Free",
    billingCycle: "monthly",
    paymentStatus: "paid",
    lastInvoices: [],
  },
  {
    id: "cust_7",
    name: "Sofia Alvarez",
    email: "sofia.alvarez@example.com",
    plan: "Starter",
    billingCycle: "monthly",
    paymentStatus: "paid",
    lastInvoices: [
      { id: "INV-4009", amount: 19, date: "2026-12-01", status: "paid" },
      { id: "INV-4001", amount: 19, date: "2026-11-01", status: "paid" },
    ],
  },
  {
    id: "cust_8",
    name: "Kenji Watanabe",
    email: "kenji.watanabe@example.com",
    plan: "Pro",
    billingCycle: "monthly",
    paymentStatus: "failed",
    lastInvoices: [
      { id: "INV-5004", amount: 49, date: "2026-12-05", status: "unpaid" },
      { id: "INV-4998", amount: 49, date: "2026-11-05", status: "paid" },
    ],
  },
  {
    id: "cust_9",
    name: "Grace Okafor",
    email: "grace.okafor@example.com",
    plan: "Enterprise",
    billingCycle: "yearly",
    paymentStatus: "paid",
    lastInvoices: [
      { id: "INV-6010", amount: 588, date: "2026-10-01", status: "paid" },
      { id: "INV-6004", amount: 588, date: "2025-10-01", status: "paid" },
    ],
  },
  {
    id: "cust_10",
    name: "Noah Williams",
    email: "noah.williams@example.com",
    plan: "Starter",
    billingCycle: "monthly",
    paymentStatus: "paid",
    lastInvoices: [
      { id: "INV-7003", amount: 19, date: "2026-12-02", status: "paid" },
      { id: "INV-6990", amount: 19, date: "2026-11-02", status: "refunded" },
    ],
  },
  {
    id: "cust_11",
    name: "Hana Sato",
    email: "hana.sato@example.com",
    plan: "Free",
    billingCycle: "monthly",
    paymentStatus: "paid",
    lastInvoices: [],
  },
  {
    id: "cust_12",
    name: "Mateo Rossi",
    email: "mateo.rossi@example.com",
    plan: "Pro",
    billingCycle: "monthly",
    paymentStatus: "paid",
    lastInvoices: [
      { id: "INV-8012", amount: 49, date: "2026-12-10", status: "paid" },
      { id: "INV-8007", amount: 49, date: "2026-11-10", status: "paid" },
    ],
  },
];

const tickets: Ticket[] = [
  {
    id: "T-1",
    customerId: "cust_1",
    intent: "billing",
    subject: "Upgrade to Pro",
    summary:
      "Customer upgraded from Starter to Pro mid-cycle; prorated charge explained.",
    status: "resolved",
    createdAt: daysAgo(20),
  },
  {
    id: "T-2",
    customerId: "cust_1",
    intent: "technical",
    subject: "API 429 errors",
    summary: "Hit rate limits on the API; advised exponential backoff.",
    status: "resolved",
    createdAt: daysAgo(45),
  },
  {
    id: "T-3",
    customerId: "cust_1",
    intent: "account",
    subject: "Password reset link expired",
    summary: "Requested a fresh password reset link; advised to retry quickly.",
    status: "open",
    createdAt: daysAgo(8),
  },
  {
    id: "T-4",
    customerId: "cust_2",
    intent: "general",
    subject: "Getting started with the dashboard",
    summary: "Walked customer through the main dashboard and first project.",
    status: "resolved",
    createdAt: daysAgo(12),
  },
  {
    id: "T-5",
    customerId: "cust_2",
    intent: "technical",
    subject: "SDK setup question",
    summary:
      "Clarified installation steps and API key configuration for the SDK.",
    status: "resolved",
    createdAt: daysAgo(30),
  },
  {
    id: "T-6",
    customerId: "cust_3",
    intent: "billing",
    subject: "Purchase order on annual invoice",
    summary:
      "Added customer PO number as a reference to the upcoming annual invoice.",
    status: "resolved",
    createdAt: daysAgo(15),
  },
  {
    id: "T-7",
    customerId: "cust_3",
    intent: "shipping",
    subject: "Priority shipment delayed",
    summary:
      "Carrier delayed a priority hardware shipment; tracking check requested.",
    status: "open",
    createdAt: daysAgo(5),
  },
  {
    id: "T-8",
    customerId: "cust_3",
    intent: "technical",
    subject: "SSO configuration",
    summary: "Guided admin through SAML metadata setup for single sign-on.",
    status: "resolved",
    createdAt: daysAgo(60),
  },
  {
    id: "T-9",
    customerId: "cust_4",
    intent: "billing",
    subject: "Card declined on Starter renewal",
    summary:
      "Renewal payment failed; customer needs to update the card on file.",
    status: "open",
    createdAt: daysAgo(2),
  },
  {
    id: "T-10",
    customerId: "cust_4",
    intent: "account",
    subject: "Update billing email",
    summary: "Updated the account email used for receipts and billing notices.",
    status: "resolved",
    createdAt: daysAgo(25),
  },
  {
    id: "T-11",
    customerId: "cust_5",
    intent: "billing",
    subject: "Duplicate charge refund",
    summary:
      "Confirmed duplicate annual charge and issued a refund to the card.",
    status: "resolved",
    createdAt: daysAgo(40),
  },
  {
    id: "T-12",
    customerId: "cust_5",
    intent: "technical",
    subject: "Webhook signature verification",
    summary: "Provided signing secret rotation steps and verification example.",
    status: "resolved",
    createdAt: daysAgo(18),
  },
  {
    id: "T-13",
    customerId: "cust_6",
    intent: "general",
    subject: "Question about usage limits",
    summary: "Explained Free plan quotas and when usage resets each month.",
    status: "resolved",
    createdAt: daysAgo(10),
  },
  {
    id: "T-14",
    customerId: "cust_6",
    intent: "technical",
    subject: "Rate limit headers missing",
    summary:
      "Checked response headers; explained which limits apply on the Free plan.",
    status: "resolved",
    createdAt: daysAgo(35),
  },
  {
    id: "T-15",
    customerId: "cust_7",
    intent: "shipping",
    subject: "Order shipped to wrong address",
    summary:
      "Customer reported a misdelivered order; address correction case opened.",
    status: "open",
    createdAt: daysAgo(4),
  },
  {
    id: "T-16",
    customerId: "cust_7",
    intent: "account",
    subject: "Change account owner",
    summary:
      "Transferred workspace ownership to the primary account administrator.",
    status: "resolved",
    createdAt: daysAgo(22),
  },
  {
    id: "T-17",
    customerId: "cust_8",
    intent: "billing",
    subject: "Card declined on Pro renewal",
    summary:
      "Latest Pro renewal failed; customer advised to update payment method.",
    status: "open",
    createdAt: daysAgo(1),
  },
  {
    id: "T-18",
    customerId: "cust_8",
    intent: "technical",
    subject: "API latency spike",
    summary: "Investigated elevated latency; traced to large batch requests.",
    status: "resolved",
    createdAt: daysAgo(50),
  },
  {
    id: "T-19",
    customerId: "cust_9",
    intent: "account",
    subject: "Add teammates to workspace",
    summary: "Added two team members and assigned workspace admin roles.",
    status: "resolved",
    createdAt: daysAgo(28),
  },
  {
    id: "T-20",
    customerId: "cust_9",
    intent: "billing",
    subject: "Upgrade to Enterprise annual",
    summary: "Completed upgrade from Pro to Enterprise on yearly billing.",
    status: "resolved",
    createdAt: daysAgo(70),
  },
  {
    id: "T-21",
    customerId: "cust_10",
    intent: "billing",
    subject: "Refund for accidental upgrade",
    summary: "Customer upgraded by mistake; refund issued and plan restored.",
    status: "resolved",
    createdAt: daysAgo(9),
  },
  {
    id: "T-22",
    customerId: "cust_10",
    intent: "shipping",
    subject: "Tracking number not updating",
    summary:
      "Provided corrected carrier tracking link after status stalled in transit.",
    status: "resolved",
    createdAt: daysAgo(16),
  },
  {
    id: "T-23",
    customerId: "cust_11",
    intent: "account",
    subject: "Verify email after address change",
    summary: "Resent verification email after customer updated their address.",
    status: "resolved",
    createdAt: daysAgo(14),
  },
  {
    id: "T-24",
    customerId: "cust_11",
    intent: "general",
    subject: "Feature request for exports",
    summary: "Logged a request for CSV exports on the Free plan.",
    status: "open",
    createdAt: daysAgo(55),
  },
  {
    id: "T-25",
    customerId: "cust_12",
    intent: "technical",
    subject: "Webhook endpoint timing out",
    summary:
      "Customer webhook handler times out after 10 seconds; retry guidance given.",
    status: "open",
    createdAt: daysAgo(3),
  },
  {
    id: "T-26",
    customerId: "cust_12",
    intent: "billing",
    subject: "Add VAT details to invoices",
    summary: "Updated billing profile with VAT number for future invoices.",
    status: "resolved",
    createdAt: daysAgo(27),
  },
];

const memories: [string, string][] = [
  [
    "cust_1",
    "Prefers short answers. Upgraded to Pro in November, so the first invoice was prorated.",
  ],
  ["cust_2", "New Free plan user; still setting up the first project."],
  [
    "cust_3",
    "Enterprise yearly customer; requires a PO number on invoices and uses SSO for all admins.",
  ],
  [
    "cust_4",
    "Starter monthly plan; recent card payment failed and the account is past due.",
  ],
  [
    "cust_5",
    "Prefers yearly billing; had a duplicate charge refunded in November.",
  ],
  [
    "cust_6",
    "Free plan user evaluating an upgrade; frequently asks about API limits.",
  ],
  ["cust_7", "Starter plan; opened a misdelivered shipment case in December."],
  [
    "cust_8",
    "Pro monthly customer; latest renewal payment failed and needs a new card.",
  ],
  [
    "cust_9",
    "Enterprise workspace admin; prefers email contact and annual billing.",
  ],
  [
    "cust_10",
    "Starter customer; received a refund after an accidental upgrade in November.",
  ],
  ["cust_11", "Free plan; updated email address in December."],
  [
    "cust_12",
    "Pro monthly customer; integrating webhooks and requires VAT details on invoices.",
  ],
];

const docs = [
  new Document({
    pageContent:
      "Plan changes are prorated. When you upgrade mid-cycle you are charged only for the remaining days at the new price, and the next invoice may differ from your regular monthly amount.",
    metadata: { title: "Understanding proration" },
  }),
  new Document({
    pageContent:
      "To get a refund, contact support within 14 days of the charge. Refunds go back to the original payment method in 5-10 business days.",
    metadata: { title: "Refund policy" },
  }),
  new Document({
    pageContent:
      "The API allows 60 requests per minute on Pro and 10 per minute on Free. A 429 response means you exceeded the limit; retry with exponential backoff.",
    metadata: { title: "API rate limits" },
  }),
  new Document({
    pageContent:
      "To reset your password, open Settings > Security > Reset password. A reset link is emailed to the address on your account and expires after 30 minutes.",
    metadata: { title: "Reset your password" },
  }),
  new Document({
    pageContent:
      "Standard shipping arrives in 3-5 business days, while priority shipping arrives in 1-2 business days. Hardware orders include carrier tracking once the package leaves the warehouse.",
    metadata: { title: "Shipping and delivery timelines" },
  }),
  new Document({
    pageContent:
      "Shipping addresses can be updated from the Orders page before an order enters fulfillment. Once an order has shipped, contact support to request a carrier reroute or investigation for a misdelivered package.",
    metadata: { title: "Update a shipping address" },
  }),
  new Document({
    pageContent:
      "If a payment fails, update the card under Settings > Billing > Payment method. Failed payments enter past-due status, and a new charge is attempted automatically within 3 days.",
    metadata: { title: "Fix a failed payment" },
  }),
  new Document({
    pageContent:
      "You can change your plan at any time from Settings > Billing. Downgrades take effect at the end of the current billing cycle, while upgrades apply immediately and are prorated for the remaining days.",
    metadata: { title: "Change or cancel your plan" },
  }),
  new Document({
    pageContent:
      "Workspace owners can invite teammates under Settings > Members and choose Admin or Member roles. Only the current owner can transfer ownership to another member from the Workspace settings page.",
    metadata: { title: "Team access and account ownership" },
  }),
  new Document({
    pageContent:
      "Two-factor authentication can be enabled under Settings > Security > Two-factor authentication. After enabling it, save the recovery codes in a safe place; support cannot view them.",
    metadata: { title: "Enable two-factor authentication" },
  }),
  new Document({
    pageContent:
      "Webhook deliveries time out after 10 seconds. Failed deliveries are retried up to 5 times with exponential backoff. Verify the signature header using the signing secret shown in Settings > Developers.",
    metadata: { title: "Webhooks and retries" },
  }),
  new Document({
    pageContent:
      "The Free plan includes 10 API requests per minute and 1 project. The Starter plan includes 30 requests per minute and 5 projects. Usage limits reset on the first day of each billing cycle.",
    metadata: { title: "Plan usage limits" },
  }),
  new Document({
    pageContent:
      "Invoices are emailed to the billing address on file after each successful charge. You can add a purchase order number or VAT details under Settings > Billing > Billing profile.",
    metadata: { title: "Invoices and billing details" },
  }),
  new Document({
    pageContent:
      "To reach a human agent, reply to any support thread or use the Contact support button in the help center. Include the workspace ID and any relevant invoice or order number to speed up escalation.",
    metadata: { title: "Contacting support" },
  }),
];

async function clearSeedData() {
  for (const pattern of ["account:*", "tickets:*", "memory:*"]) {
    for await (const keys of redis.scanIterator({
      MATCH: pattern,
      COUNT: 100,
    })) {
      if (keys.length) await redis.del(keys);
    }
  }
}

async function main() {
  await connectRedis();
  await clearSeedData();

  for (const account of accounts) await saveAccount(account);
  for (const ticket of tickets) await addTicket(ticket);
  for (const [customerId, note] of memories) await addMemory(customerId, note);

  // Drop any old index first: its vector size must match the embedding model (768 for nomic).
  try {
    await new RedisVectorStore(embeddings, vectorStoreConfig).dropIndex(true);
  } catch {
    /* no existing index */
  }
  await RedisVectorStore.fromDocuments(docs, embeddings, vectorStoreConfig);
  console.log(
    `Seeded ${accounts.length} accounts, ${tickets.length} tickets, ${memories.length} memory notes and ${docs.length} help articles.`,
  );
  await redis.quit();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
