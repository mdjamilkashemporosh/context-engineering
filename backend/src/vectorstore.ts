import "dotenv/config";
import { OllamaEmbeddings } from "@langchain/ollama";
import { RedisVectorStore } from "@langchain/redis";
import { redis } from "./redis.js";

/**
 * Local embeddings via Ollama (run `ollama pull nomic-embed-text` once).
 * nomic-embed-text works best with task prefixes, so they are added here.
 * Output size is 768 dimensions.
 */
class NomicEmbeddings extends OllamaEmbeddings {
  override embedDocuments(texts: string[]) {
    return super.embedDocuments(texts.map((t) => `search_document: ${t}`));
  }
  override embedQuery(text: string) {
    return super.embedQuery(`search_query: ${text}`);
  }
}

export const embeddings = new NomicEmbeddings({
  model: process.env.OLLAMA_EMBED_MODEL ?? "nomic-embed-text",
  baseUrl: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434",
});

export const vectorStoreConfig = {
  redisClient: redis,
  indexName: "help_articles",
  keyPrefix: "article:",
};

export function getVectorStore() {
  return new RedisVectorStore(embeddings, vectorStoreConfig);
}
