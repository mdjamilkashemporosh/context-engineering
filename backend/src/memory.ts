import { z } from "zod";
import { fastModel } from "./llm.js";
import { addMemory, addTicket, clearChat, getFullChat } from "./stores.js";
import { INTENTS } from "./types.js";

const SummarySchema = z.object({
  subject: z.string().describe("Short ticket subject, max 10 words"),
  summary: z
    .string()
    .describe("Outcome of the conversation in at most 2 sentences"),
  intent: z.enum(INTENTS),
  resolved: z.boolean().describe("Was the customer's issue resolved?"),
});

/**
 * Called when a session ends. Compresses the whole transcript into one ticket
 * plus one memory note, so the next conversation starts with a few tokens of
 * history instead of the raw transcript.
 */
export async function closeSession(sessionId: string, customerId: string) {
  const turns = await getFullChat(sessionId);
  if (turns.length === 0) return null;

  const transcript = turns
    .map((t) => `${t.role.toUpperCase()}: ${t.content}`)
    .join("\n");
  const s = await fastModel
    .withStructuredOutput(SummarySchema, { method: "functionCalling" })
    .invoke(`Summarize this support conversation.\n\n${transcript}`);

  await addTicket({
    id: `T-${Date.now()}`,
    customerId,
    intent: s.intent,
    subject: s.subject,
    summary: s.summary,
    status: s.resolved ? "resolved" : "open",
    createdAt: Date.now(),
  });
  await addMemory(customerId, s.summary);
  await clearChat(sessionId);
  return s;
}
