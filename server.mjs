import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { classify } from "./mock-ai.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));
const validTopics = new Set(["delivery", "pricing", "other"]);
const manualReview = { status: "manual_review", topic: null, draft: null };

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readRequestText(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);

  const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!input || typeof input !== "object" || typeof input.text !== "string" || !input.text.trim()) {
    return null;
  }
  return input.text;
}

async function handleTriage(request, response) {
  let text;
  try {
    text = await readRequestText(request);
  } catch {
    return json(response, 400, { status: "invalid_input" });
  }

  if (text === null) return json(response, 400, { status: "invalid_input" });

  try {
    const output = await classify(text, { signal: AbortSignal.timeout(300) });
    const result = JSON.parse(output);
    if (
      !result ||
      !validTopics.has(result.topic) ||
      typeof result.draft !== "string" ||
      !result.draft.trim()
    ) {
      return json(response, 200, manualReview);
    }
    return json(response, 200, { status: "ready", topic: result.topic, draft: result.draft });
  } catch {
    return json(response, 200, manualReview);
  }
}

export function createTriageServer() {
  return createServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }
    if (request.method !== "POST" || request.url !== "/api/triage") {
      return json(response, 404, { status: "not_found" });
    }
    await handleTriage(request, response);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  createTriageServer().listen(Number(process.env.PORT || 3000), "127.0.0.1");
}
