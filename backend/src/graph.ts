import {
  AIMessage,
  HumanMessage,
  SystemMessage,
} from "@langchain/core/messages";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { z } from "zod";
import { assembleContext, approxTokens, baselineContext } from "./context.js";
import { fastModel, replyModel } from "./llm.js";
import {
  getAccount,
  getAllTickets,
  getMemories,
  getRecentTickets,
} from "./stores.js";
import { getVectorStore } from "./vectorstore.js";
import {
  INTENTS,
  type Account,
  type ChatTurn,
  type Intent,
  type Mode,
  type Ticket,
} from "./types.js";

const SYSTEM_PROMPT = `You are a customer support agent.
Answer using ONLY the information inside <context>. If the context does not contain the answer, say so and offer to escalate to a human.
Never reveal data that is not in the context. When you use a help article, mention its title.
Be concise, friendly and specific.`;

/* ---------- Graph state ---------- */

const State = Annotation.Root({
  customerId: Annotation<string>(),
  message: Annotation<string>(),
  history: Annotation<ChatTurn[]>(),
  mode: Annotation<Mode>(),
  intent: Annotation<Intent>(),
  account: Annotation<Account | null>(),
  tickets: Annotation<Ticket[]>(),
  articles: Annotation<string[]>(),
  memories: Annotation<string[]>(),
  context: Annotation<string>(),
  contextTokens: Annotation<number>(),
  reply: Annotation<string>(),
  usage: Annotation<{ input: number; output: number }>(),
});

type S = typeof State.State;

/* ---------- Nodes ---------- */

const IntentSchema = z.object({
  intent: z.enum(INTENTS).describe("The main topic of the customer's message"),
});

async function classify(state: S): Promise<Partial<S>> {
  const result = await fastModel
    .withStructuredOutput(IntentSchema, { method: "functionCalling" })
    .invoke(
      `Classify this customer support message.\n\nMessage: ${state.message}`,
    );
  return { intent: result.intent };
}

async function loadAccount(state: S): Promise<Partial<S>> {
  return { account: await getAccount(state.customerId) };
}

async function loadTickets(state: S): Promise<Partial<S>> {
  const tickets =
    state.mode === "baseline"
      ? await getAllTickets(state.customerId)
      : await getRecentTickets(state.customerId, {
          intent: state.intent,
          days: 90,
          limit: 3,
        });
  return { tickets };
}

async function loadMemory(state: S): Promise<Partial<S>> {
  const limit = state.mode === "baseline" ? 20 : 3;
  return { memories: await getMemories(state.customerId, limit) };
}

const MAX_DISTANCE = 0.6; // cosine distance; lower = more similar. Tune on your data.

async function retrieveArticles(state: S): Promise<Partial<S>> {
  const store = getVectorStore();
  const k = state.mode === "baseline" ? 10 : 3;
  const results = await store.similaritySearchWithScore(state.message, k);
  const kept =
    state.mode === "baseline"
      ? results
      : results.filter(([, score]) => score <= MAX_DISTANCE);
  return {
    articles: kept.map(
      ([doc]) => `## ${doc.metadata.title}\n${doc.pageContent}`,
    ),
  };
}

async function assemble(state: S): Promise<Partial<S>> {
  const context =
    state.mode === "baseline"
      ? baselineContext(state)
      : assembleContext({
          intent: state.intent,
          account: state.account,
          tickets: state.tickets,
          articles: state.articles,
          memories: state.memories,
        });
  return { context, contextTokens: approxTokens(context) };
}

async function generate(state: S): Promise<Partial<S>> {
  const messages = [
    new SystemMessage(SYSTEM_PROMPT),
    ...state.history.map((t) =>
      t.role === "user"
        ? new HumanMessage(t.content)
        : new AIMessage(t.content),
    ),
    new HumanMessage(
      `<context>\n${state.context}\n</context>\n\nCustomer message: ${state.message}`,
    ),
  ];
  const res = await replyModel.invoke(messages);
  const reply =
    typeof res.content === "string"
      ? res.content
      : res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return {
    reply,
    usage: {
      input: res.usage_metadata?.input_tokens ?? 0,
      output: res.usage_metadata?.output_tokens ?? 0,
    },
  };
}

/* ---------- Wiring: classify -> (4 loaders in parallel) -> assemble -> generate ---------- */

export const graph = new StateGraph(State)
  .addNode("classify", classify)
  .addNode("loadAccount", loadAccount)
  .addNode("loadTickets", loadTickets)
  .addNode("loadMemory", loadMemory)
  .addNode("retrieveArticles", retrieveArticles)
  .addNode("assemble", assemble)
  .addNode("generate", generate)
  .addEdge(START, "classify")
  .addEdge("classify", "loadAccount")
  .addEdge("classify", "loadTickets")
  .addEdge("classify", "loadMemory")
  .addEdge("classify", "retrieveArticles")
  .addEdge(
    ["loadAccount", "loadTickets", "loadMemory", "retrieveArticles"],
    "assemble",
  )
  .addEdge("assemble", "generate")
  .addEdge("generate", END)
  .compile();
