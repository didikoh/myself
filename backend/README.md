# Portfolio Chatbot Backend

The portfolio chatbot uses Express, TypeScript and [Gemini Helium](https://aistudio.google.com/docs/models/gemini-helium.md) through `@google/genai`.

## Setup

Use Node.js 22 or newer locally and on the server.

1. Install dependencies:
```bash
npm install
```

2. Create `.env` file:
```bash
cp .env.example .env
```

3. Add your Gemini API key and port to `.env`:
```
GEMINI_API_KEY=your_actual_api_key
GEMINI_MODEL=gemini-helium
GEMINI_REQUEST_TIMEOUT_MS=60000
PORT=3000
```

## Development

Run locally:
```bash
npm run dev
```

Run the test suite:

```bash
npm test
```

## Build & Production

Build the project:
```bash
npm run build
```

Run production build:
```bash
npm start
```

## API Usage

**Endpoint:** `POST /api/chat`

**Request Body:**
```json
{
  "messages": [
    { "role": "user", "content": "Hello!" },
    { "role": "assistant", "content": "Hi! How can I help you?" },
    { "role": "user", "content": "Tell me about your skills" }
  ]
}
```

**Response:** `200 application/x-ndjson`

The response is a newline-delimited stream. Append each `delta.text` value to
the current assistant message. The final `done` event contains request metadata.
`done.modelVersion` carries Google's `modelVersion` for GenerateContent or
`interaction.model` for Interactions. If Google omits the field, it is absent.
On a switch to Flash-Lite, `done.fallbackReason` is `rate_limit` for the turn
that encountered a 429 or `rate_limit_cooldown` for a subsequent turn during
the same instance's cooldown.

```ndjson
{"type":"delta","text":"I have skills in "}
{"type":"delta","text":"TypeScript, React, and Node.js..."}
{"type":"done","tokenInfo":{"promptTokenCount":120,"candidatesTokenCount":18,"totalTokenCount":138,"finishReason":"STOP"},"contextInfo":{"dataUpdatedAt":"2026-07-29","retrievedSections":["skills-2024-2025"]}}
```

If generation fails after streaming begins, the last event has `type: "error"`.
Request validation and setup errors that occur before streaming begins remain
regular JSON error responses with a non-2xx status.

## Customization

Portfolio facts are stored as small, searchable records in
`src/data/portfolioKnowledge.ts`. Update those records and
`portfolioDataUpdatedAt` when the public portfolio changes.

`src/retrieval/contextRetriever.ts` indexes portfolio records once per process.
It maps common Chinese queries to English keywords and uses recent visitor
questions to resolve follow-ups. The controller includes up to five records
in the system instruction, separate from the conversation. Adjust the limits
through `RetrievalOptions`. Run `npm test` from a checkout containing both
`backend` and `frontend` to check the published names, links and skills.

Edit `systemPrompt` in `src/controllers/chatController.ts` to change assistant
behaviour. An unset or blank `GEMINI_MODEL` selects `gemini-helium`. A nonempty
value overrides this default. Helium uses the [v1beta streaming endpoint](https://aistudio.google.com/docs/text-generation.md?generate-content=true)
and minimal thinking for low chat latency
and a 32,768-token generation budget. Flash-Lite uses its default minimal
thinking and 4,096 tokens. Other overrides retain the 1,000-token limit.

When Helium returns HTTP 429 before visible text, the server sends the
same conversation and portfolio facts once to
[`gemini-3.5-flash-lite`](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite.md).
Both models use the same API key and overall timeout. The submitted question
counts once toward the 25-turn limit. For 60 seconds the affected server
instance routes new turns directly to Flash-Lite, then tries Helium again.
Cold starts and other instances have separate cooldowns. A rate limit on
Flash-Lite returns HTTP 429. Custom primary models do not switch.

Gemini requests time out after 60 seconds by default. Set
`GEMINI_REQUEST_TIMEOUT_MS` to override it, up to 120 seconds. If Helium
has not started replying after 24 seconds at the default setting, the server
aborts that attempt. This also covers a connection that opens without sending text.
That stall or an initial 502, 503 or 504 allows one retry through v1 Interactions
with the same model, safety thresholds and overall deadline. The retry sets
`store: false`. A partially delivered answer is never retried or switched.

Edit CORS settings in `src/index.ts` to restrict origins if needed.

## Deployment to Vercel

1. 在 Vercel 中选择 `backend` 作为项目根目录，使用 Node.js 22 或更高版本。
2. 配置后端环境变量 `GEMINI_API_KEY`。如果已有 `GEMINI_MODEL`，将它改为 `gemini-helium` 或删除该覆盖项。
3. 重新部署后端，发送一条聊天请求，检查最终 `done.modelVersion` 中 Google 返回的模型版本。完成日志中的 `model` 是请求指定的名称。

## Project Structure

```
backend/
├── src/
│   ├── index.ts                 # Express app entry
│   ├── data/
│   │   └── portfolioKnowledge.ts # Dated portfolio knowledge records
│   ├── retrieval/
│   │   └── contextRetriever.ts  # On-demand context selection
│   ├── routes/
│   │   └── chat.ts             # Chat routes
│   └── controllers/
│       └── chatController.ts   # Chat logic & Gemini integration
├── package.json
├── tsconfig.json
└── .env
```

## Notes

- CORS is configured to allow all origins (restrict this in production)
- API key is read from `GEMINI_API_KEY`
- Each conversation allows 25 questions (up to 50 messages per request). The model history is capped at 12 prior messages and each message at 4,000 characters.
  If a reply exceeds that length, the server stops generation with
  `finishReason: "MAX_CHARACTERS"` so the browser can send it back on the next turn.
