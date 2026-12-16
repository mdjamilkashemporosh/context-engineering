import "dotenv/config";
import { ChatDeepSeek } from "@langchain/deepseek";

// Model names change over time, so they can be overridden from .env.
const FAST_MODEL = process.env.DEEPSEEK_FAST_MODEL ?? "deepseek-flash";
const REPLY_MODEL = process.env.DEEPSEEK_REPLY_MODEL ?? "deepseek-flash";

function makeModel(model: string, temperature: number) {
  return new ChatDeepSeek({
    model,
    temperature,
    apiKey: process.env.DEEPSEEK_API_KEY,
    // DeepSeek enables thinking mode by default. For classification, summaries and
    // short support replies it only adds latency and cost, and it ignores temperature.
    modelKwargs: { thinking: { type: "disabled" } },
  });
}

/** Cheap, deterministic model for routing and summaries. */
export const fastModel = makeModel(FAST_MODEL, 0);

/** Model that writes the customer-facing reply. */
export const replyModel = makeModel(REPLY_MODEL, 0.2);
