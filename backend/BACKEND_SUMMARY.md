# Backend System Documentation - Detailed Summary

## Table of Contents
1. [Project Overview](#project-overview)
2. [Architecture](#architecture)
3. [Technology Stack](#technology-stack)
4. [Project Structure](#project-structure)
5. [Core Components](#core-components)
6. [API Documentation](#api-documentation)
7. [Configuration Files](#configuration-files)
8. [Environment Setup](#environment-setup)
9. [Development Workflow](#development-workflow)
10. [Deployment](#deployment)
11. [Security Considerations](#security-considerations)
12. [Performance & Optimization](#performance--optimization)
13. [Troubleshooting](#troubleshooting)
14. [Future Enhancements](#future-enhancements)

---

## Project Overview

### Purpose
This backend serves as an AI-powered chatbot API for a portfolio website. It provides an intelligent conversational interface that helps visitors learn about the portfolio owner's skills, projects, experience, and other professional information.

### Key Features
- **AI-Powered Chat** uses Gemini Helium by default and streams replies to the browser.
- **Context-Aware Responses**: Maintains conversation history and portfolio context
- **RESTful API**: Simple POST endpoint for chat interactions
- **Serverless Architecture**: Optimized for Vercel serverless deployment
- **CORS Support**: Configured for cross-origin requests from frontend applications
- **Health Monitoring**: Built-in health check endpoint

### Target Use Case
The backend is designed to enhance portfolio websites by providing an interactive AI assistant that can:
- Answer questions about the portfolio owner's background
- Discuss specific projects and technical skills
- Provide detailed information about work experience
- Engage visitors in meaningful conversation about the portfolio content

---

## Architecture

### System Design

```
┌─────────────────┐
│   Frontend      │
│   (Portfolio)   │
└────────┬────────┘
         │ HTTP POST
         ▼
┌─────────────────┐
│   API Layer     │
│   (Express.js)  │
│                 │
│  ┌──────────┐  │
│  │  CORS    │  │
│  └──────────┘  │
│  ┌──────────┐  │
│  │  Router  │  │
│  └──────────┘  │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│   Controller    │
│   Layer         │
│                 │
│  - Validation   │
│  - Processing   │
│  - Error Handle │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│   Gemini AI     │
│   Service       │
│                 │
│  - System       │
│    Prompt       │
│  - Context      │
│  - History      │
└─────────────────┘
```

### Architectural Patterns
1. **MVC Pattern**: Separation of routes, controllers, and business logic
2. **Serverless Functions**: Stateless request handling
3. **Middleware Chain**: CORS → JSON Parser → Router → Controller
4. **Environment-Based Configuration**: Separation of dev and production settings

### Deployment Architecture
- **Development**: Local Express server with hot-reload (via tsx)
- **Production**: Vercel serverless functions with global CDN distribution

---

## Technology Stack

### Core Dependencies

#### Runtime & Framework
- **Node.js 22 or newer** runs the backend and the Google Gen AI SDK.
- **Express.js** v4.18.2: Web application framework
  - Fast, unopinionated, minimalist web framework
  - Robust routing and middleware support

#### AI Integration
- `@google/genai` provides the [Gemini Helium](https://aistudio.google.com/docs/models/gemini-helium.md) integration through `GoogleGenAI.models.generateContentStream`.

#### Middleware & Utilities
- **cors** v2.8.5: Cross-Origin Resource Sharing middleware
  - Enables controlled access from frontend domains
  - Configurable origin, methods, and headers
  
- **dotenv** v16.3.1: Environment variable management
  - Loads configuration from .env files
  - Keeps secrets out of codebase

#### Language & Type Safety
- **TypeScript** v5.3.3: Typed superset of JavaScript
  - Static type checking
  - Enhanced IDE support
  - Better code maintainability

### Development Dependencies

- **@types/node** v20.11.0: Node.js type definitions
- **@types/express** v4.17.21: Express type definitions
- **@types/cors** v2.8.17: CORS type definitions
- **tsx** v4.7.0: TypeScript execution engine for development
  - Fast hot-reload during development
  - Direct TypeScript execution without pre-compilation

### TypeScript Configuration
- **Target**: ES2020 for modern JavaScript features
- **Module System**: ES2020 modules (import/export)
- **Strict Mode**: Enabled for type safety
- **Source Maps**: Generated for debugging
- **Declaration Files**: Generated for type definitions

---

## Project Structure

### Directory Layout

```
backend/
├── api/                          # Vercel serverless entry point
│   └── index.ts                  # Serverless function wrapper
│
├── src/                          # Source code (development)
│   ├── index.ts                  # Express app initialization
│   ├── routes/                   # Route definitions
│   │   └── chat.ts              # Chat endpoint routes
│   └── controllers/              # Business logic
│       └── chatController.ts     # Chat processing & AI integration
│
├── docs/                         # Documentation
│   └── vercel-deployment.md      # Deployment guide
│
├── dist/                         # Compiled JavaScript (git-ignored)
│   └── [compiled files]          # TypeScript compilation output
│
├── node_modules/                 # Dependencies (git-ignored)
│
├── package.json                  # Project metadata & dependencies
├── tsconfig.json                 # TypeScript compiler configuration
├── vercel.json                   # Vercel deployment configuration
├── .env                          # Environment variables (git-ignored)
├── .env.example                  # Environment template
└── README.md                     # Project documentation
```

### File Purposes

#### **api/index.ts** (Vercel Entry Point)
- Exports the Express app as a serverless function
- Configures middleware for serverless environment
- Handles all incoming requests in production

#### **src/index.ts** (Development Entry Point)
- Initializes Express application
- Configures CORS middleware
- Sets up JSON body parsing
- Registers route handlers
- Starts HTTP server for local development

#### **src/routes/chat.ts** (Route Definition)
- Defines API endpoints
- Maps routes to controller functions
- Currently defines: `POST /api/chat`

#### **src/controllers/chatController.ts** (Core Logic)
- Processes chat requests
- Validates input data
- Integrates with Gemini AI
- Manages conversation history
- Handles error scenarios

---

## Core Components

### 1. Express Application (src/index.ts)

```typescript
Key Features:
- Port configuration via environment variable (default: 3000)
- CORS configuration for cross-origin requests
- JSON body parser middleware
- API route mounting at /api prefix
- Health check endpoint at root /
- Error handling middleware
```

**CORS Configuration:**
- **Origin**: `*` (allows all origins - should be restricted in production)
- **Methods**: GET, POST
- **Allowed Headers**: Content-Type

**Endpoints:**
- `GET /` - Health check endpoint
  - Returns: `{ status: 'ok', message: 'Portfolio chatbot API is running' }`
- `POST /api/chat` - Chat interaction endpoint

### 2. Chat Controller (src/controllers/chatController.ts)

#### Request Processing Flow

1. `handleChat` checks for `GEMINI_API_KEY` and validates up to 50 messages with at most 25 visitor questions. The final turn must be from the user.
2. `buildGeminiHistory` keeps up to 12 prior messages and skips unanswered questions. All questions count toward the turn limit and remain available to `retrieveRelevantContext` for follow-ups.
3. The SDK sends `systemPrompt` and up to five retrieved portfolio records as the system instruction, followed by the conversation history and the visitor question.
4. Helium uses minimal thinking and a generation budget of 32,768 tokens. The controller limits visible replies to 4,000 characters so they fit the next request's message limit. It aborts generation on overflow, timeout or client disconnect.
5. The controller streams visible text as `delta` events and sends token usage, finish reason and retrieval metadata in the final `done` event. The latest usage values may arrive separately from the final text.

#### Error Handling
- API key not configured: 500 error
- Invalid request format: 400 error
- Missing messages array: 400 error
- Last message not from user: 400 error
- Before streaming, upstream errors return HTTP 502, 503 or 429, and timeouts return HTTP 504. An initial 502, 503, 504 or a Helium stall before the first text allows one retry within the original deadline.
- On a Helium 429 before the first text, `handleChat` switches the same turn to `gemini-3.5-flash-lite` once. That instance uses Flash-Lite for 60 seconds and then tries Helium again. See [the backend README](README.md#customization) for the stream metadata and limits.
- After streaming starts, failures produce a final `error` event.

### 3. Chat Routes (src/routes/chat.ts)

Simple route definition that:
- Creates Express Router instance
- Maps POST requests to `/chat` endpoint
- Delegates handling to `handleChat` controller function

### 4. Serverless Entry Point (api/index.ts)

Adapts the Express app for Vercel serverless:
- Imports and configures Express app
- Sets up middleware (CORS, JSON parsing)
- Registers routes
- Exports app as default for Vercel to consume
- No port listening (handled by Vercel)

---

## API Documentation

### Endpoint: POST /api/chat

#### Description
Processes chat messages and returns AI-generated responses based on portfolio context.

#### Request

**URL**: `/api/chat`  
**Method**: `POST`  
**Content-Type**: `application/json`

**Request Body Schema**:
```json
{
  "messages": [
    {
      "role": "user" | "assistant",
      "content": "string"
    }
  ]
}
```

**Field Descriptions**:
- `messages` (array, required): Array of conversation messages
  - `role` (string, required): Either "user" or "assistant"
  - `content` (string, required): The message text

#### Example Request

**Basic Query**:
```json
{
  "messages": [
    {
      "role": "user",
      "content": "Tell me about your skills"
    }
  ]
}
```

**Conversation with History**:
```json
{
  "messages": [
    {
      "role": "user",
      "content": "What technologies do you work with?"
    },
    {
      "role": "assistant",
      "content": "I work with TypeScript, React, Node.js, and Python."
    },
    {
      "role": "user",
      "content": "Can you tell me more about your React projects?"
    }
  ]
}
```

#### Response

**Success Response (200 OK)**
```ndjson
{"type":"delta","text":"Hello!"}
{"type":"done","tokenInfo":{"promptTokenCount":120,"candidatesTokenCount":2,"totalTokenCount":122,"finishReason":"STOP"},"contextInfo":{"dataUpdatedAt":"2026-07-29","retrievedSections":[]}}
```

**Error Responses**:

**400 Bad Request** - Invalid input:
```json
{
  "error": "Invalid request: a non-empty messages array is required"
}
```

**400 Bad Request** - Last message not from user:
```json
{
  "error": "Invalid request: the last message must be from the user"
}
```

**500 Internal Server Error** - API key not configured:
```json
{
  "error": "API key not configured"
}
```

**500 Internal Server Error** - Processing error:
```json
{
  "error": "Internal server error"
}
```

#### Successful Response Headers
```
Content-Type: application/x-ndjson; charset=utf-8
Access-Control-Allow-Origin: * (configurable)
```

### Endpoint: GET /

#### Description
Health check endpoint to verify API is running.

#### Request
**URL**: `/`  
**Method**: `GET`

#### Response
**Success Response (200 OK)**:
```json
{
  "status": "ok",
  "message": "Portfolio chatbot API is running"
}
```

---

## Configuration Files

### 1. package.json

**Project Metadata**:
- **name**: portfolio-backend
- **version**: 1.0.0
- **description**: Portfolio chatbot backend using Gemini Helium
- **type**: module (ES modules)
- **main**: dist/index.js (production entry)

**Scripts**:
- `npm run dev`: Runs TypeScript directly with tsx for development
- `npm run build`: Compiles TypeScript to JavaScript (dist/)
- `npm start`: Runs compiled JavaScript from dist/
- `npm run vercel-build`: Build command for Vercel (minimal)

**Key Dependencies**:
- Production: Express, CORS, dotenv, Gemini AI SDK
- Development: TypeScript, type definitions, tsx

### 2. tsconfig.json

**Compiler Options**:
- **target**: ES2020 - Modern JavaScript features
- **module**: ES2020 - ES module system
- **lib**: ES2020 - Standard library
- **outDir**: ./dist - Compilation output directory
- **rootDir**: ./src - Source code directory
- **strict**: true - Strict type checking enabled
- **esModuleInterop**: true - CommonJS/ES module compatibility
- **skipLibCheck**: true - Skip type checking of declaration files
- **forceConsistentCasingInFileNames**: true - Case-sensitive imports
- **moduleResolution**: bundler - Module resolution strategy
- **resolveJsonModule**: true - Allow JSON imports
- **declaration**: true - Generate .d.ts files
- **declarationMap**: true - Source maps for declarations
- **sourceMap**: true - Generate source maps for debugging

**Include/Exclude**:
- Include: All files in src/
- Exclude: node_modules, dist

### 3. vercel.json

**Configuration for Vercel Deployment**:

```json
{
  "version": 2,
  "builds": [
    {
      "src": "api/index.ts",
      "use": "@vercel/node"
    }
  ],
  "routes": [
    {
      "src": "/(.*)",
      "dest": "api/index.ts"
    }
  ],
  "env": {
    "NODE_ENV": "production"
  }
}
```

**Explanation**:
- **version**: 2 - Vercel platform version
- **builds**: Defines how to build the project
  - Uses @vercel/node builder for TypeScript
  - Entry point: api/index.ts
- **routes**: All requests routed to api/index.ts
- **env**: Sets NODE_ENV to production

---

## Environment Setup

### Required Environment Variables

#### GEMINI_API_KEY
- **Purpose**: Authentication for Google Gemini API
- **Required**: Yes
- **Format**: String (API key from Google AI Studio)
- **Example**: `AIzaSyD...`
- **How to obtain**:
  1. Visit [Google AI Studio](https://makersuite.google.com/app/apikey)
  2. Sign in with Google account
  3. Click "Get API Key"
  4. Copy the generated key

#### GEMINI_MODEL

Defaults to `gemini-helium` when unset or blank. A value in Vercel overrides the source default. Remove a stale override or set it to `gemini-helium` and redeploy the backend.

#### GEMINI_REQUEST_TIMEOUT_MS

The default is 60,000 ms and the maximum is 120,000 ms. The timer covers the full stream.

#### PORT
- **Purpose**: Defines the port for local development server
- **Required**: No (defaults to 3000)
- **Format**: Number
- **Example**: `3000`, `8080`
- **Usage**: Only for local development (ignored by Vercel)

#### NODE_ENV
- **Purpose**: Identifies the runtime environment
- **Required**: No (auto-set by Vercel)
- **Values**: `development`, `production`
- **Usage**: Can be used for conditional logic

### .env File Structure

**.env** (not committed to git):
```env
GEMINI_API_KEY=your_actual_api_key_here
GEMINI_MODEL=gemini-helium
GEMINI_REQUEST_TIMEOUT_MS=60000
PORT=3000
```

**.env.example** (committed as template):
```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-helium
GEMINI_REQUEST_TIMEOUT_MS=60000
PORT=3000
```

### Environment Setup Steps

**Local Development**:
1. Copy `.env.example` to `.env`
2. Replace placeholder with actual API key
3. Optionally change PORT if 3000 is in use

**Vercel Production**:
1. Go to project settings in Vercel Dashboard
2. Navigate to Environment Variables
3. Add `GEMINI_API_KEY` with actual value
4. Select environment: Production, Preview, Development
5. Save changes

---

## Development Workflow

### Initial Setup

1. **Clone/Navigate to Backend**:
   ```powershell
   cd backend
   ```

2. **Install Dependencies**:
   ```powershell
   npm install
   ```

3. **Configure Environment**:
   ```powershell
   cp .env.example .env
   # Edit .env with your API key
   ```

### Running Development Server

```powershell
npm run dev
```

**What happens**:
- tsx executes TypeScript directly without compilation
- Server starts on configured PORT (default 3000)
- Hot-reload enabled (changes trigger restart)
- Console shows: "Server is running on port 3000"

**Access**:
- API: http://localhost:3000
- Health: http://localhost:3000/
- Chat: http://localhost:3000/api/chat (POST)

### Building for Production

```powershell
npm run build
```

**What happens**:
- TypeScript compiler (tsc) runs
- Source files compiled to JavaScript
- Output written to dist/ directory
- Declaration files (.d.ts) generated
- Source maps created for debugging

### Running Production Build Locally

```powershell
npm start
```

**What happens**:
- Runs compiled JavaScript from dist/index.js
- No hot-reload (requires rebuild for changes)
- Production-like environment locally

### Testing the API

**Using curl** (in PowerShell):
```powershell
# Health check
curl http://localhost:3000/

# Chat request
curl -Method POST -Uri "http://localhost:3000/api/chat" `
  -Headers @{"Content-Type"="application/json"} `
  -Body '{"messages":[{"role":"user","content":"Hello"}]}'
```

**Using VS Code REST Client Extension**:
Create a file `test.http`:
```http
### Health Check
GET http://localhost:3000/

### Chat Request
POST http://localhost:3000/api/chat
Content-Type: application/json

{
  "messages": [
    {
      "role": "user",
      "content": "Tell me about your skills"
    }
  ]
}
```

### Code Modification Workflow

1. **Make Changes**: Edit files in src/
2. **Auto-Reload**: tsx automatically restarts server
3. **Test**: Send requests to verify changes
4. **Commit**: Git commit when satisfied
5. **Deploy**: Push to trigger Vercel deployment

### Customizing Portfolio Information

**Update System Prompt** (chatController.ts):
```typescript
const systemPrompt = `Your custom behavior description...`;
```

Update portfolio facts and `portfolioDataUpdatedAt` in `src/data/portfolioKnowledge.ts`. Restart the development server to load changes.

---

## Deployment

### Vercel Deployment Overview

The backend is configured for serverless deployment on Vercel, which provides:
- Global CDN distribution
- Automatic HTTPS
- Zero-configuration deployment
- Automatic scaling
- Built-in monitoring

### Deployment Method 1: Via Vercel Dashboard

**Step 1: Prepare Repository**
```powershell
git add .
git commit -m "Ready for deployment"
git push origin main
```

**Step 2: Import to Vercel**
1. Visit [Vercel Dashboard](https://vercel.com/dashboard)
2. Click "Add New..." → "Project"
3. Connect Git provider (GitHub/GitLab/Bitbucket)
4. Select repository
5. Select `backend` folder as root directory

**Step 3: Configure Project**
- Framework Preset: Other
- Root Directory: backend
- Build Command: (leave empty or use `npm run vercel-build`)
- Output Directory: (leave empty)
- Install Command: npm install

**Step 4: Set Environment Variables**
1. Go to project Settings → Environment Variables
2. Add:
   - Name: `GEMINI_API_KEY`
   - Value: Your actual API key
   - Environments: Production, Preview, Development
3. Click Save

**Step 5: Deploy**
1. Click "Deploy"
2. Wait for deployment (usually 1-2 minutes)
3. Receive deployment URL: `https://your-project.vercel.app`

### Deployment Method 2: Via Vercel CLI

**Step 1: Install CLI**
```powershell
npm install -g vercel
```

**Step 2: Login**
```powershell
vercel login
```

**Step 3: Initial Deployment**
```powershell
cd backend
vercel
```

Follow prompts:
- Setup and deploy? Y
- Which scope? [Select your account]
- Link to existing project? N
- Project name? [Enter name or press Enter]
- Code directory? ./
- Override settings? N

**Step 4: Add Environment Variables**
```powershell
vercel env add GEMINI_API_KEY
```

Paste API key, select all environments

**Step 5: Production Deployment**
```powershell
vercel --prod
```

### Post-Deployment

**Verify Deployment**:
```powershell
# Health check
curl https://your-project.vercel.app/

# Chat test
curl -Method POST -Uri "https://your-project.vercel.app/api/chat" `
  -Headers @{"Content-Type"="application/json"} `
  -Body '{"messages":[{"role":"user","content":"Hello"}]}'
```

**Update CORS** (Recommended for Production):
Edit `api/index.ts`:
```typescript
app.use(cors({
  origin: 'https://yourusername.github.io', // Your frontend domain
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type']
}));
```

Commit and push to auto-deploy, or run `vercel --prod`

### Continuous Deployment

With Git integration:
- Every push to main branch triggers production deployment
- Pull requests create preview deployments
- Automatic rollback capability
- Deployment history maintained

### Monitoring Deployment

**Via Dashboard**:
- View deployment status
- Check function logs
- Monitor analytics
- Review error rates

**Via CLI**:
```powershell
# View logs
vercel logs

# List deployments
vercel ls

# View deployment info
vercel inspect [deployment-url]
```

---

## Security Considerations

### API Key Management

**Best Practices**:
- ✅ Store API keys in environment variables
- ✅ Use .env files for local development
- ✅ Never commit .env files to git
- ✅ Use .env.example as template
- ✅ Rotate keys periodically
- ❌ Never hardcode API keys in source code
- ❌ Never share API keys publicly

**Vercel Environment Variables**:
- Encrypted at rest
- Not visible in logs
- Separate for each environment
- Can be updated without redeployment

### CORS Configuration

**Current Configuration** (Development):
```typescript
origin: '*' // Allows all origins
```

**Recommended for Production**:
```typescript
origin: 'https://yourusername.github.io' // Specific domain
```

**Multiple Origins**:
```typescript
origin: [
  'https://yourusername.github.io',
  'https://custom-domain.com'
]
```

### Input Validation

**Current Validations**:
- Messages array exists
- Messages array is properly formatted
- Last message is from user
- Content is string type

**Potential Enhancements**:
- Message length limits
- Rate limiting per IP
- Request size limits
- Content sanitization

### Rate Limiting

**Recommended Implementation**:
```typescript
import rateLimit from 'express-rate-limit';

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Max 100 requests per windowMs
  message: 'Too many requests, please try again later.'
});

app.use('/api/chat', limiter);
```

### Error Handling

**Current Approach**:
- Detailed error messages in development
- Generic errors in responses
- Stack traces logged server-side
- No sensitive data exposed

**Improvements**:
- Error tracking service (e.g., Sentry)
- Structured logging
- Error rate monitoring

### Dependencies Security

**Maintenance**:
```powershell
# Check for vulnerabilities
npm audit

# Fix vulnerabilities
npm audit fix

# Update dependencies
npm update
```

### HTTPS

- Vercel provides automatic HTTPS
- TLS 1.2+ enforced
- Certificates auto-renewed
- HTTP redirects to HTTPS

---

## Performance & Optimization

### Response Time Optimization

Measure time to the first `delta` separately from time to `done`. Helium uses `ThinkingLevel.MINIMAL` for interactive chat. The backend retrieves relevant facts for each turn and forwards text as it arrives.

### Cold Start Mitigation

**Issue**: Serverless functions may have cold starts (1-3 seconds)

**Strategies**:
- Keep functions small and focused
- Minimize dependencies
- Use Vercel's edge functions for critical paths
- Implement health check pings

### Memory Optimization

**Current Configuration**:
- Default Vercel function memory: 1024 MB
- Typical usage: < 100 MB

**Optimization**:
- Remove unused dependencies
- Avoid large data structures
- Stream large responses
- Use efficient data formats

### Request Size Limits

**Vercel Limits**:
- Request body: 4.5 MB (Hobby), 5 MB (Pro)
- Response body: 4.5 MB (Hobby), 5 MB (Pro)

**Optimization**:
- Limit conversation history length
- Implement message truncation
- Paginate long conversations

### Monitoring Performance

**Key Metrics**:
- Response time (p50, p95, p99)
- Error rate
- Function invocations
- Cold start frequency

**Tools**:
- Vercel Analytics (built-in)
- Custom logging
- APM tools (New Relic, Datadog)

---

## Troubleshooting

### Common Issues & Solutions

#### Issue: "API key not configured" Error

**Symptoms**:
- 500 error from API
- Console log: "API key not configured"

**Solutions**:
1. Check .env file exists and has GEMINI_API_KEY
2. Verify .env is in backend/ directory
3. Restart development server after adding .env
4. For Vercel: Check environment variables in dashboard

**Verification**:
```powershell
# Check if .env exists
ls .env

# Check environment variable is loaded
npm run dev
# Look for successful API initialization
```

#### Issue: CORS Errors

**Symptoms**:
- Browser console: "CORS policy blocked"
- Network tab shows failed preflight request

**Solutions**:
1. Verify CORS middleware is configured
2. Check frontend domain is in allowed origins
3. Ensure correct headers are set

**Fix**:
```typescript
app.use(cors({
  origin: 'https://your-frontend-domain.com',
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type'],
  credentials: true // If using cookies
}));
```

#### Issue: Module Not Found Errors

**Symptoms**:
- Error: "Cannot find module '@google/genai'"
- Import errors during deployment

**Solutions**:
1. Ensure dependencies in package.json dependencies (not devDependencies)
2. Run npm install
3. Delete node_modules and reinstall
4. Check TypeScript paths configuration

**Commands**:
```powershell
rm -r node_modules
rm package-lock.json
npm install
```

#### Issue: Deployment Timeout

**Symptoms**:
- Vercel deployment times out
- Function exceeds execution time limit

**Solutions**:
1. Check the deployed function's execution limit and set `GEMINI_REQUEST_TIMEOUT_MS` below it.
2. Check whether the request timed out before or after the first streamed text.
3. Review the selected model and the size of the retrieved context in the backend logs.

#### Issue: Invalid Response Format

**Symptoms**:
- 400 error: "Invalid request"
- Frontend receives unexpected data

**Solutions**:
1. Verify request body matches schema
2. Check messages array structure
3. Ensure role values are "user" or "assistant"
4. Validate JSON formatting

**Correct Format**:
```json
{
  "messages": [
    {"role": "user", "content": "text"}
  ]
}
```

#### Issue: Gemini API Errors

**Symptoms**:
- 500 error from backend
- "API request failed" in logs

**Solutions**:
1. Verify API key is valid
2. Check API quota limits
3. Review Google AI Studio console
4. Check the deployed `GEMINI_MODEL` override and the model reported in the completion log. The default is `gemini-helium`.

**Verification**:
- Test API key at [Google AI Studio](https://makersuite.google.com)
- Check quota usage
- Review error messages in Gemini dashboard

### Debugging Techniques

**Local Development Debugging**:
```typescript
// Add detailed logging
console.log('Request body:', req.body);
console.log('Messages:', messages);
console.log('AI response:', response);
```

**Vercel Logs**:
```powershell
# View real-time logs
vercel logs --follow

# View logs for specific deployment
vercel logs [deployment-url]
```

**Network Debugging**:
- Use browser DevTools Network tab
- Check request/response headers
- Verify payload format
- Review status codes

---

## Future Enhancements

### Potential Features

#### 1. Streaming performance metrics
Track time to the first visible text and the share of requests that time out.

#### 2. Conversation Persistence
**Benefit**: Resume conversations across sessions
**Implementation**:
- Use database (PostgreSQL, MongoDB)
- Store conversation history per session ID
- Implement session management

#### 3. Rate Limiting
**Benefit**: Prevent API abuse
**Implementation**:
```typescript
import rateLimit from 'express-rate-limit';
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100
});
app.use('/api/chat', limiter);
```

#### 4. Analytics & Logging
**Benefit**: Usage insights and debugging
**Implementation**:
- Integrate Winston or Pino for logging
- Add request/response logging
- Track conversation metrics
- Monitor popular queries

#### 5. Multi-Language Support
**Benefit**: International audience
**Implementation**:
- Detect user language
- Translate portfolio context
- Respond in user's language

#### 6. Context Enhancement
**Benefit**: More accurate responses
**Implementation**:
- Pull data from external sources
- Integrate with GitHub API for project details
- Link to live project demos
- Include project screenshots/videos

#### 7. Authentication
**Benefit**: Secure API access
**Implementation**:
- API key authentication
- JWT tokens
- OAuth integration

#### 8. Advanced Error Handling
**Benefit**: Better user experience
**Implementation**:
- Retry logic for failed requests
- Fallback responses
- Graceful degradation
- User-friendly error messages

#### 9. Testing Suite
**Benefit**: Code reliability
**Implementation**:
- Unit tests (Jest)
- Integration tests
- E2E tests
- CI/CD pipeline

#### 10. WebSocket Support
**Benefit**: Real-time bidirectional communication
**Implementation**:
```typescript
import { WebSocketServer } from 'ws';
const wss = new WebSocketServer({ server });
// Real-time chat updates
```

### Scaling Considerations

**Current Capacity**:
- Vercel Hobby: Good for personal portfolios
- 100 GB bandwidth/month
- 100 hours function execution/month

**Scaling Path**:
1. Vercel Pro ($20/month)
   - 1000 hours execution
   - 60s function timeout
   - Advanced analytics

2. Database Integration
   - Conversation persistence
   - User analytics
   - Query caching

3. CDN Optimization
   - Cache common responses
   - Edge functions for low latency

4. Microservices Architecture
   - Separate AI service
   - Dedicated database service
   - Queue for async processing

---

## Summary

### Project Highlights

✅ **Modern Tech Stack**: TypeScript, Express, Gemini AI  
✅ **Serverless Architecture**: Optimized for Vercel deployment  
✅ **Type-Safe**: Full TypeScript with strict mode  
✅ **AI-Powered** with Google Gemini Helium
✅ **Developer-Friendly**: Hot-reload, clear structure  
✅ **Production-Ready**: Error handling, CORS, environment config  
✅ **Well-Documented**: Comprehensive README and deployment guide  

### Key Metrics

- **Lines of Code**: ~250 (excluding configs)
- **Dependencies**: 4 production, 4 development
- **API Endpoints**: 2 (health check, chat)
- **Deployment Time**: 1-2 minutes
- **Cold Start**: < 1 second
- **Average Response**: 1-3 seconds

### Development Status

**Completed**:
- ✅ Core chat functionality
- ✅ AI integration
- ✅ Error handling
- ✅ CORS configuration
- ✅ Environment management
- ✅ Vercel deployment setup
- ✅ Documentation

**Recommended Next Steps**:
- 🔄 Keep portfolio records current
- 🔄 Restrict CORS to production domain
- 🔄 Implement rate limiting
- 🔄 Add analytics tracking
- 🔄 Set up monitoring alerts

### Contact & Support

**Repository**: [Your GitHub repo]  
**Deployment**: Vercel Platform  
**AI Service**: Google Gemini API  
**Documentation**: This file + README.md + vercel-deployment.md

---

**Document Version**: 1.0  
**Last Updated**: December 4, 2025  
**Author**: Portfolio Backend Development Team  
**Status**: Production Ready
