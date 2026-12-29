import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import http from "node:http";
import test from "node:test";
import express from "express";
import {
  handleChat,
  resolveGeminiRequestTimeoutMs,
} from "./chatController.js";

interface TestHttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

const encoder = new TextEncoder();

function restoreEnvironmentValue(name: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

async function closeServer(server: http.Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

async function withChatServer<T>(
  upstreamFetch: typeof fetch,
  timeoutMs: number,
  run: (port: number) => Promise<T>,
): Promise<T> {
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalModel = process.env.GEMINI_MODEL;
  const originalTimeout = process.env.GEMINI_REQUEST_TIMEOUT_MS;
  const originalNodeEnv = process.env.NODE_ENV;
  const app = express();

  globalThis.fetch = upstreamFetch;
  process.env.GEMINI_API_KEY = "test-api-key";
  delete process.env.GEMINI_MODEL;
  process.env.GEMINI_REQUEST_TIMEOUT_MS = String(timeoutMs);
  process.env.NODE_ENV = "production";
  app.use(express.json());
  app.post("/chat", handleChat);

  const server = await new Promise<http.Server>((resolve) => {
    const listeningServer = app.listen(0, () => resolve(listeningServer));
  });
  const { port } = server.address() as AddressInfo;

  try {
    return await run(port);
  } finally {
    await closeServer(server);
    globalThis.fetch = originalFetch;
    restoreEnvironmentValue("GEMINI_API_KEY", originalApiKey);
    restoreEnvironmentValue("GEMINI_MODEL", originalModel);
    restoreEnvironmentValue("GEMINI_REQUEST_TIMEOUT_MS", originalTimeout);
    restoreEnvironmentValue("NODE_ENV", originalNodeEnv);
  }
}

function postChat(
  port: number,
  messages = [{ role: "user", content: "Hello" }],
): Promise<TestHttpResponse> {
  const body = JSON.stringify({ messages });

  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: "127.0.0.1",
      port,
      path: "/chat",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
      },
    }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => resolve({
        status: response.statusCode ?? 0,
        headers: response.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      }));
    });

    request.on("error", reject);
    request.end(body);
  });
}

function disconnectChatAfterFirstChunk(port: number): Promise<void> {
  const body = JSON.stringify({
    messages: [{ role: "user", content: "Hello" }],
  });

  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: "127.0.0.1",
      port,
      path: "/chat",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
      },
    }, (response) => {
      let receivedData = false;

      response.once("data", () => {
        receivedData = true;
        response.destroy();
        resolve();
      });
      response.on("error", (error) => {
        if (!receivedData) reject(error);
      });
    });

    request.on("error", reject);
    request.end(body);
  });
}

async function expectPromptResolution(promise: Promise<void>) {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    deadline = setTimeout(() => reject(new Error("Timed out waiting for cancellation")), 500);
  });

  try {
    await Promise.race([promise, timeout]);
  } finally {
    if (deadline !== undefined) clearTimeout(deadline);
  }
}

function sseData(data: unknown) {
  return `data: ${JSON.stringify(data)}\n\n`;
}

function streamResponse(events: string) {
  return new Response(events, { headers: { "Content-Type": "text/event-stream" } });
}

function geminiSseEvent(
  text: string,
  finishReason?: string,
) {
  return sseData({
    candidates: [{
      index: 0,
      content: { role: "model", parts: [{ text }] },
      finishReason,
    }],
  });
}

test("resolveGeminiRequestTimeoutMs uses a bounded positive timeout", () => {
  assert.equal(resolveGeminiRequestTimeoutMs(undefined), 60_000);
  assert.equal(resolveGeminiRequestTimeoutMs(""), 60_000);
  assert.equal(resolveGeminiRequestTimeoutMs("invalid"), 60_000);
  assert.equal(resolveGeminiRequestTimeoutMs("-1"), 60_000);
  assert.equal(resolveGeminiRequestTimeoutMs("0.5"), 60_000);
  assert.equal(resolveGeminiRequestTimeoutMs("2500.9"), 2_500);
  assert.equal(resolveGeminiRequestTimeoutMs("999999"), 120_000);
});

test("turn 25 reaches Gemini and turn 26 is refused before calling Gemini", async () => {
  let calls = 0;
  const upstreamFetch: typeof fetch = async () => {
    calls++;
    return streamResponse(geminiSseEvent("OK", "STOP"));
  };
  await withChatServer(upstreamFetch, 1_000, async (port) => {
    const user = { role: "user", content: "Hello" };
    const assistant = { role: "assistant", content: "Hi" };
    const messages = Array.from({ length: 25 }, () => [assistant, user]).flat();
    assert.equal((await postChat(port, messages)).status, 200);
    assert.equal((await postChat(port, [...messages, assistant, user])).status, 400);
    assert.equal((await postChat(port, Array(26).fill(user))).status, 400);
    assert.equal(calls, 1);
  });
});

const quotaError = { error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exhausted" } };
const limited = () => Response.json(quotaError, { status: 429 });
const heliumPath = "/v1beta/models/gemini-helium:streamGenerateContent";
const flashLitePath = "/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent";

function parseEvents(response: TestHttpResponse) {
  return response.body.trim().split("\n").map(line => JSON.parse(line));
}

test("Helium 429 switches the same bilingual turn, cools down and returns to Helium", async t => {
  const paths: string[] = [];
  const bodies: string[] = [];
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const upstreamFetch: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    paths.push(path);
    bodies.push(String(init?.body));
    if (paths.length === 1) return limited();
    const modelVersion = path === flashLitePath ? "gemini-3.5-flash-lite-001" : "gemini-helium";
    return streamResponse(sseData({ modelVersion }) + geminiSseEvent("MySQL", "STOP"));
  };
  await withChatServer(upstreamFetch, 2_000, async port => {
    const messages = [
      { role: "user", content: "What is MeowBook?" },
      { role: "assistant", content: "A community yearbook for cats." },
      { role: "user", content: "它用了什么数据库？" },
    ];
    const response = await postChat(port, messages);
    assert.equal(response.status, 200);
    assert.deepEqual(paths, [heliumPath, flashLitePath]);
    const [primary, backup] = bodies.map(body => JSON.parse(body));
    assert.deepEqual(backup.contents, primary.contents);
    assert.deepEqual(backup.systemInstruction, primary.systemInstruction);
    assert.deepEqual(backup.safetySettings, primary.safetySettings);
    assert.equal(backup.generationConfig.maxOutputTokens, 4_096);
    const [delta, done] = parseEvents(response);
    assert.deepEqual(delta, { type: "delta", text: "MySQL" });
    assert.equal(done.fallbackReason, "rate_limit");
    assert.equal(done.modelVersion, "gemini-3.5-flash-lite-001");
    assert.deepEqual(done.contextInfo.retrievedSections, ["project-meow-book"]);

    const during = parseEvents(await postChat(port, messages)).at(-1);
    assert.equal(during.fallbackReason, "rate_limit_cooldown");
    assert.deepEqual(paths, [heliumPath, flashLitePath, flashLitePath]);
    now += 60_001;
    const restored = parseEvents(await postChat(port, messages)).at(-1);
    assert.equal(restored.fallbackReason, undefined);
    assert.equal(restored.modelVersion, "gemini-helium");
    assert.equal(paths.at(-1), heliumPath);
  });
});

test("a 429 on the Interactions retry also switches once before any text", async () => {
  const paths: string[] = [];
  await withChatServer(async input => {
    paths.push(new URL(input instanceof Request ? input.url : String(input)).pathname);
    if (paths.length === 1) return Response.json({ error: { code: 503 } }, { status: 503 });
    if (paths.length === 2) return limited();
    return streamResponse(geminiSseEvent("OK", "STOP"));
  }, 3_000, async port => {
    const response = await postChat(port);
    assert.equal(response.status, 200);
    assert.deepEqual(paths, [heliumPath, "/v1/interactions", flashLitePath]);
    assert.equal(parseEvents(response).at(-1).fallbackReason, "rate_limit");
  });
});

test("a quota error before text discards primary metadata, after text it never mixes replies", async t => {
  t.mock.method(console, "error", () => {});
  for (const partial of [false, true]) {
    let calls = 0;
    await withChatServer(async () => {
      if (++calls > 1) return streamResponse(geminiSseEvent("Backup", "STOP"));
      const prefix = partial ? geminiSseEvent("Started") :
        sseData({ modelVersion: "gemini-helium", usageMetadata: { totalTokenCount: 99 } });
      return streamResponse(prefix + sseData(quotaError));
    }, 2_000, async port => {
      const events = parseEvents(await postChat(port));
      if (partial) {
        assert.equal(calls, 1);
        assert.equal(events[0].text, "Started");
        assert.equal(events.at(-1).type, "error");
      } else {
        assert.equal(calls, 2);
        assert.equal(events[0].text, "Backup");
        assert.equal(events.at(-1).modelVersion, undefined);
        assert.equal(events.at(-1).tokenInfo.totalTokenCount, 0);
      }
    });
  }
});

test("both models limited returns 429 without loops and cannot bypass turn 26", async t => {
  t.mock.method(console, "error", () => {});
  const paths: string[] = [];
  await withChatServer(async input => {
    paths.push(new URL(String(input)).pathname);
    return limited();
  }, 2_000, async port => {
    const user = { role: "user", content: "Hello" };
    assert.equal((await postChat(port, Array(25).fill(user))).status, 429);
    assert.equal((await postChat(port, Array(26).fill(user))).status, 400);
    assert.deepEqual(paths, [heliumPath, flashLitePath]);
    process.env.GEMINI_MODEL = "custom-model";
    assert.equal((await postChat(port)).status, 429);
    assert.equal(paths.length, 3);
    assert.match(paths[2], /\/models\/custom-model:streamGenerateContent$/);
  });
});

test("one temporary 503 before streaming can recover without duplicate text", async () => {
  let calls = 0;
  const upstreamFetch: typeof fetch = async (input) => {
    if (++calls === 1) {
      return Response.json({ error: { code: 503, message: "Busy" } }, { status: 503 });
    }
    assert.ok(input instanceof Request);
    assert.equal(new URL(input.url).pathname, "/v1/interactions");
    const body = JSON.parse(await input.text());
    assert.equal(body.store, false);
    assert.equal(body.model, "gemini-helium");
    assert.equal(body.generation_config.thinking_level, "minimal");
    assert.deepEqual(body.input.map((item: { type: string }) => item.type),
      ["user_input", "model_output", "user_input"]);
    assert.equal(body.safety_settings.length, 4);
    assert.equal(body.safety_settings[0].type, "harassment");
    const events = [
      { event_type: "step.delta", index: 0, delta: { type: "thought_signature", signature: "skip" } },
      { event_type: "step.delta", index: 1, delta: { type: "text", text: "OK" } },
      { event_type: "interaction.completed", interaction: {
        id: "id", model: "gemini-helium", status: "completed",
        usage: { total_input_tokens: 17, total_output_tokens: 1, total_tokens: 18 },
      } },
    ];
    return streamResponse(events.map(event => `event: ${event.event_type}\n${sseData(event)}`).join(""));
  };
  await withChatServer(upstreamFetch, 3_000, async (port) => {
    const response = await postChat(port, [
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi" },
      { role: "user", content: "Tell me about his projects" },
    ]);
    assert.equal(response.status, 200);
    assert.equal(calls, 2);
    const events = response.body.trim().split("\n").map(line => JSON.parse(line));
    assert.deepEqual(events.map(event => event.type), ["delta", "done"]);
    assert.equal(events[0].text, "OK");
    assert.equal(events[1].modelVersion, "gemini-helium");
    assert.equal(events[1].tokenInfo.totalTokenCount, 18);
  });
});

test("a stalled connection before any text retries once, even after upstream headers", async () => {
  for (const opened of [false, true]) {
    let calls = 0;
    let cancelled = false;
    const upstreamFetch: typeof fetch = async (input, init) => {
      if (++calls === 1) {
        const signal = init!.signal!;
        signal.addEventListener("abort", () => { cancelled = true; }, { once: true });
        if (!opened) {
          return new Promise<Response>((_, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          });
        }
        return new Response(new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(sseData({ candidates: [] })));
            signal.addEventListener("abort", () => controller.error(signal.reason), { once: true });
          },
        }), { headers: { "Content-Type": "text/event-stream" } });
      }
      assert.ok(input instanceof Request);
      assert.equal(new URL(input.url).pathname, "/v1/interactions");
      assert.equal(cancelled, true);
      return streamResponse(
        "event: step.delta\n" + sseData({ event_type: "step.delta", delta: { type: "text", text: "恢复" } }) +
        "event: interaction.completed\n" + sseData({ event_type: "interaction.completed",
          interaction: { id: "test", model: "gemini-helium", status: "completed" } }),
      );
    };
    await withChatServer(upstreamFetch, 1_500, async (port) => {
      const response = await postChat(port);
      assert.equal(response.status, 200);
      assert.equal(calls, 2);
      const events = response.body.trim().split("\n").map(line => JSON.parse(line));
      assert.deepEqual(events.map(event => event.type), ["delta", "done"]);
      assert.equal(events[0].text, "恢复");
      assert.equal(events[1].modelVersion, "gemini-helium");
    });
  }
});

test("unanswered questions can supply a topic without being merged into a model turn", async () => {
  let body = "";
  await withChatServer(async (_input, init) => {
    body = String(init?.body);
    return streamResponse(geminiSseEvent("OK", "STOP"));
  }, 1_000, async port => {
    const response = await postChat(port, [
      { role: "user", content: "介绍一下 MeowBook" },
      { role: "user", content: "它用的什么技术？" },
      { role: "assistant", content: "React, TypeScript, PHP, MySQL" },
      { role: "user", content: "链接呢？" },
    ]);
    assert.equal(response.status, 200);
    const request = JSON.parse(body);
    assert.match(request.systemInstruction.parts[0].text, /kooteefamily\.com\/meow-book/);
    assert.deepEqual(request.contents.map((c: { parts: { text: string }[] }) => c.parts[0].text),
      ["它用的什么技术？", "React, TypeScript, PHP, MySQL", "链接呢？"]);
  });
});

test("handleChat sends recent turns and retrieved facts to Helium by default", async () => {
  let url = "";
  let body = "";
  const upstreamFetch: typeof fetch = async (input, init) => {
    url = String(input);
    body = String(init?.body);
    return streamResponse(geminiSseEvent("Yes", "STOP"));
  };

  await withChatServer(upstreamFetch, 1_000, async (port) => {
    const response = await postChat(port, [
      { role: "assistant", content: "Local welcome" },
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
      { role: "user", content: "Does he use TypeScript?" },
    ]);
    assert.equal(response.status, 200);
    assert.equal(new URL(url).pathname, "/v1beta/models/gemini-helium:streamGenerateContent");
    const request = JSON.parse(body);
    assert.match(request.systemInstruction.parts[0].text, /portfolio and opportunity assistant/);
    assert.deepEqual(request.contents.slice(0, -1), [
      { role: "user", parts: [{ text: "Hi" }] },
      { role: "model", parts: [{ text: "Hello" }] },
    ]);
    const current = request.contents.at(-1);
    assert.equal(current.role, "user");
    assert.equal(request.systemInstruction.parts.length, 1);
    assert.match(request.systemInstruction.parts[0].text, /\nRETRIEVED PORTFOLIO DATA[\s\S]*TypeScript/);
    assert.deepEqual(current.parts, [{ text: "Does he use TypeScript?" }]);
    assert.deepEqual(request.generationConfig, {
      thinkingConfig: { thinkingLevel: "MINIMAL" },
      maxOutputTokens: 32_768,
    });
    assert.equal(request.safetySettings.length, 4);
    for (const setting of request.safetySettings) {
      assert.equal(setting.threshold, "BLOCK_ONLY_HIGH");
    }
  });
});

test("GEMINI_MODEL overrides the default without inheriting Helium settings", async () => {
  let url = "";
  let body = "";
  const upstreamFetch: typeof fetch = async (input, init) => {
    url = String(input);
    body = String(init?.body);
    return streamResponse(geminiSseEvent("Hello", "STOP"));
  };

  await withChatServer(upstreamFetch, 1_000, async (port) => {
    process.env.GEMINI_MODEL = "  custom-model  ";
    const response = await postChat(port);
    assert.equal(response.status, 200);
    assert.match(new URL(url).pathname, /\/models\/custom-model:streamGenerateContent$/);
    assert.deepEqual(JSON.parse(body).generationConfig, { maxOutputTokens: 1_000 });
    assert.equal(JSON.parse(response.body.trim().split("\n").at(-1)!).modelVersion, undefined);
  });
});

test("handleChat streams only visible text and combines split completion metadata", async () => {
  const firstEvent = geminiSseEvent("Hello ");
  const thought = sseData({
    modelVersion: "gemini-helium-version-from-provider",
    candidates: [{ content: { parts: [{ text: "Internal", thought: true }] } }],
  });
  const usage = sseData({
    usageMetadata: {
      promptTokenCount: 10,
      candidatesTokenCount: 2,
      thoughtsTokenCount: 3,
      totalTokenCount: 15,
    },
  });
  const bytes = encoder.encode(firstEvent + thought + geminiSseEvent("world", "STOP") + usage);
  const upstreamFetch: typeof fetch = async () => new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 17));
        controller.enqueue(bytes.slice(17, firstEvent.length + 5));
        controller.enqueue(bytes.slice(firstEvent.length + 5));
        controller.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );

  await withChatServer(upstreamFetch, 1_000, async (port) => {
    const response = await postChat(port);
    const events = response.body.trim().split("\n").map((line) => JSON.parse(line));

    assert.equal(response.status, 200);
    assert.match(response.headers["content-type"] ?? "", /application\/x-ndjson/);
    assert.deepEqual(events.map((event) => event.type), ["delta", "delta", "done"]);
    assert.equal(events[0].text, "Hello ");
    assert.equal(events[1].text, "world");
    assert.equal(events[2].modelVersion, "gemini-helium-version-from-provider");
    assert.deepEqual(events[2].tokenInfo, {
      promptTokenCount: 10,
      candidatesTokenCount: 2,
      totalTokenCount: 15,
      finishReason: "STOP",
    });
  });
});

test("handleChat returns the safety fallback when the prompt is blocked", async () => {
  const blocked = sseData({ promptFeedback: { blockReason: "SAFETY" } });
  await withChatServer(async () => streamResponse(blocked), 1_000, async (port) => {
    const response = await postChat(port);
    const [delta, done] = response.body.trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(delta.type, "delta");
    assert.match(delta.text, /couldn't answer that as phrased/);
    assert.equal(done.tokenInfo.finishReason, "SAFETY");
  });
});

test("long Helium replies remain valid history for a follow-up", async () => {
  const prefix = "a".repeat(3_998);
  let calls = 0;
  const upstreamFetch: typeof fetch = async () => {
    calls += 1;
    return streamResponse(calls === 1
      ? geminiSseEvent(prefix) + geminiSseEvent("😀 and more")
      : geminiSseEvent("OK", "STOP"));
  };
  await withChatServer(upstreamFetch, 1_000, async (port) => {
    const response = await postChat(port);
    const [start, end, done] = response.body.trim().split("\n").map((line) => JSON.parse(line));
    const reply = start.text + end.text;
    assert.equal(reply, prefix + "…");
    assert.equal(done.tokenInfo.finishReason, "MAX_CHARACTERS");
    const followUp = await postChat(port, [
      { role: "user", content: "Hello" },
      { role: "assistant", content: reply },
      { role: "user", content: "Continue" },
    ]);
    assert.equal(followUp.status, 200);
    assert.equal(calls, 2);
  });
});

test("handleChat returns 504 JSON when Gemini times out before streaming", async () => {
  const upstreamFetch: typeof fetch = async (_input, init) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => {
      reject(new DOMException("The operation was aborted", "AbortError"));
    }, { once: true });
  });

  await withChatServer(upstreamFetch, 20, async (port) => {
    const originalError = console.error;
    console.error = () => undefined;
    try {
      const response = await postChat(port);
      assert.equal(response.status, 504);
      assert.match(response.headers["content-type"] ?? "", /application\/json/);
      assert.deepEqual(JSON.parse(response.body), {
        error: "The response timed out. Please try again.",
      });
    } finally {
      console.error = originalError;
    }
  });
});

test("handleChat ends an active stream with an error event on timeout", async () => {
  const firstEvent = geminiSseEvent("partial response");
  const upstreamFetch: typeof fetch = async (_input, init) => new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(firstEvent));
        init?.signal?.addEventListener("abort", () => {
          controller.error(new DOMException("The operation was aborted", "AbortError"));
        }, { once: true });
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );

  await withChatServer(upstreamFetch, 20, async (port) => {
    const originalError = console.error;
    console.error = () => undefined;
    try {
      const response = await postChat(port);
      const events = response.body.trim().split("\n").map((line) => JSON.parse(line));

      assert.equal(response.status, 200);
      assert.deepEqual(events, [
        { type: "delta", text: "partial response" },
        { type: "error", error: "The response timed out. Please try again." },
      ]);
    } finally {
      console.error = originalError;
    }
  });
});

test("handleChat aborts the Gemini stream after the client disconnects", async () => {
  const firstEvent = geminiSseEvent("partial response");
  let resolveUpstreamAbort: (() => void) | undefined;
  const upstreamAborted = new Promise<void>((resolve) => {
    resolveUpstreamAbort = resolve;
  });
  const upstreamFetch: typeof fetch = async (_input, init) => new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(firstEvent));
        init?.signal?.addEventListener("abort", () => {
          resolveUpstreamAbort?.();
          controller.close();
        }, { once: true });
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );

  await withChatServer(upstreamFetch, 1_000, async (port) => {
    await disconnectChatAfterFirstChunk(port);
    await expectPromptResolution(upstreamAborted);
  });
});
