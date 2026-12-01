import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createTriageServer } from "./server.mjs";

const server = createTriageServer();
let baseUrl;

before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

async function postRaw(body) {
  return fetch(`${baseUrl}/api/triage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

test("valid request returns a topic and draft", async () => {
  const response = await postRaw(JSON.stringify({ text: "Подскажите стоимость доставки" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ready",
    topic: "pricing",
    draft: "Спасибо за обращение. Уточним детали заявки.",
  });
});

test("provider failures and invalid model output request manual review", async () => {
  for (const marker of ["[error]", "[timeout]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
    const response = await postRaw(JSON.stringify({ text: marker }));
    assert.equal(response.status, 200, marker);
    assert.deepEqual(await response.json(), {
      status: "manual_review",
      topic: null,
      draft: null,
    }, marker);
  }
});

test("empty, missing, non-string, and malformed input return 400", async () => {
  for (const body of ["{}", JSON.stringify({ text: "  " }), JSON.stringify({ text: 42 }), "{"]) {
    const response = await postRaw(body);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { status: "invalid_input" });
  }
});

test("home page is served", async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Входящие заявки/);
});
