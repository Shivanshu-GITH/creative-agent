# Creative Agent

A chat app where you describe an image or video and an AI agent makes it. The agent runs on the [fal Agent SDK](https://fal.ai/docs/documentation/agent/sdk/index). It asks you questions when something is unclear, shows its progress while it works, and puts the results in the chat. You can attach your own photos, videos or links, edit a result by replying to it, and come back to earlier chats.

Built for the GoStudio.ai Product Engineering Intern assignment.

**Live demo:** https://creative-agent-three.vercel.app. Open it in any browser; there is no login. Try one of the four example prompts, or type `not sure` to see the agent ask questions, or ask for a video to see the approval step.

> **About the live demo.** The fal account behind this project has no credit, and fal locks API access at a zero balance (`User is locked. Reason: Exhausted balance`), so the live link runs in **demo mode**: a simulated agent with the same interface as the fal SDK, clearly labelled in the app. To run it against real fal, set `FAL_KEY` and leave `DEMO_MODE` unset (see below).

## Version 1: what's in it

1. **A chat that shows the agent working.** The agent's reply streams in as it's written, each generation gets a progress card, and a **Stop** button cancels the task on fal.
2. **Results in the chat.** Images open full size and can be downloaded. Videos play in the chat. Every result has **Edit this**, which attaches it to your next message ("make the background blue").
3. **Questions and approvals as cards.** When the agent needs a choice (shape, style, which option) it shows clickable options plus a text box. When fal asks for approval (for example before a costly video), you get Approve and Decline buttons. The agent never stalls silently.
4. **Attach your own media.** Upload an image or video (up to 4 MB), paste a link, or drag and drop. Each attachment shows as a preview chip before you send.
5. **Chat history.** A sidebar lists your chats. Reopening one rebuilds the whole thread from fal, results included. If a task was still running when you closed the tab, it reconnects and carries on.
6. **Failures explained in plain words.** Every error says what happened and what to do, with **Try again** when retrying can help. A dropped connection reconnects on its own, and retries reuse the same request key, so fal never runs (or charges for) the same task twice.
7. **An empty screen that gets you started.** Four example prompts (product shot, poster, short video, and "not sure yet") so a first-time user gets a result with one click.
8. **Cost per chat.** A small chip shows how many generations a chat has made and what fal charged for them.

## Version 2: what I left out, in priority order

1. **Login and per-user history.** Version 1 keeps the chat list in the browser, so it doesn't follow you to another device.
2. **Shared rate limits.** The demo's limits are counted in server memory. On a serverless host each instance counts separately; a shared store such as Redis would make them exact.
3. **Direct uploads to storage.** Uploads go through the server, which caps them at about 4 MB on Vercel. Uploading straight from the browser to fal storage with a short-lived token would allow large videos.
4. **Choosing the model.** Power users want a specific model. First-time users don't need to choose, so the agent picks for now.
5. **Editable plans.** The agent's plan is shown, but you can't reorder or change steps before a costly multi-step video runs.
6. **Saved recipes, audio and 3D, sharing a chat.** Useful, but each serves fewer people than the features above.

## Run it locally

You need Node.js 22 or newer and a fal account.

1. Create a fal API key at [fal.ai/dashboard/keys](https://fal.ai/dashboard/keys). The SDK docs ask for an **AGENT** preset, but the dashboard doesn't offer one, and an API-preset key is refused with "requires the AGENT preset permissions". A **Full access** key gets past that check. The account also needs a positive balance. Or skip the key and use demo mode.
2. Install and configure:

   ```bash
   git clone <this repo>
   cd creative-agent
   npm install
   cp .env.example .env.local   # then put your key after FAL_KEY=
   ```

3. Start it:

   ```bash
   npm run dev
   ```

   Open http://localhost:3000.

### Environment variables

| Name | Required | What it does |
| - | - | - |
| `FAL_KEY` | Yes, unless demo mode | The fal API key. Used only on the server; it never reaches the browser. |
| `DEMO_MODE` | No | `1` runs the simulated agent instead of fal. No key or credit needed. |
| `TASKS_PER_VISITOR_PER_HOUR` | No (default 10) | New tasks one visitor can start per hour. |
| `TASKS_PER_DAY` | No (default 60) | New tasks the whole site can start per day. |
| `UPLOADS_PER_VISITOR_PER_HOUR` | No (default 20) | Uploads one visitor can make per hour. |

### Scripts

| Command | What it does |
| - | - |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generates Next.js route types, then runs `tsc` |

## Demo mode

`DEMO_MODE=1` swaps the fal agent for `src/lib/demo-agent.ts`, a scripted agent that implements the same SDK methods this app calls (`stream`, `responses.stream/answer/cancel`, `conversations.*`). It runs in the browser: `src/lib/demo-api.ts` answers the same `/api` calls with the same JSON and SSE responses, so the rest of the app doesn't know which one it's talking to. A banner says it's a demo, and results are sample media, not AI output.

What it does, so every flow can be tried:

| You type | The demo agent |
| - | - |
| A clear image request | Streams progress and returns a sample image |
| Something vague ("not sure", "help me…", under 3 words) | Asks two questions with options and a text box |
| A video request | Asks for approval first (Approve or Decline), then returns a sample clip |
| A message with an attachment or **Edit this** | Returns an "edited" sample |
| Anything containing `[fail]` | Fails mid-generation, to show the error card and Try again |

Demo chats are saved in the browser's localStorage, so they survive a reload and the demo works on any host, including serverless. Uploaded files stay in the browser tab and are never sent anywhere. The fal key is not needed and not used.

## How it works

```
Browser (React)                      Next.js server                    fal
───────────────                      ──────────────                    ───
Composer ── POST /api/agent/respond ──▶ agent.stream(request) ─────────▶ new task
   ◀──────────── Server-Sent Events: "accepted", then full snapshots ◀──
Question card ── POST …/[id]/answer ──▶ responses.answer()
             ── GET  …/[id]/stream  ──▶ responses.stream(id)  (resume or reconnect)
Stop ───────── POST …/[id]/cancel  ──▶ responses.cancel(id)
Sidebar ────── GET /api/conversations/[id] ─▶ conversations.retrieve + items.list
Attach ─────── POST /api/upload ────────────▶ storage.upload()
```

- **The key stays on the server.** The browser only talks to this app's `/api` routes. The fal SDK is imported only by server code; the browser imports its types only.
- **Snapshots replace, never append.** Each streamed event is the complete state of the task so far, so the UI swaps in the new snapshot. This keeps reconnects and replays simple.
- **One renderer for live and past chats.** `src/lib/history.ts` turns a conversation's stored items back into the same turns the live chat uses.
- **Closing the tab doesn't stop work.** The task keeps running on fal. Reopening the chat finds its `active_response_ids` and reconnects.

### Project layout

```
src/
  app/api/agent/respond            start a task (SSE)
  app/api/agent/responses/[id]/    stream · answer · cancel
  app/api/conversations/[id]/      history · rename · delete · cost
  app/api/upload                   attach a file
  components/                      Studio, Composer, AgentTurnView, MediaCard, InputRequestCard
  hooks/useStudio.ts               all chat state: send, stream, reconnect, answer, stop, history
  lib/                             request checks, limits, error messages, history rebuild, SSE
  lib/demo-agent.ts                simulated agent for demo mode
  lib/demo-api.ts                  answers the app's /api calls in the browser in demo mode
scripts/record.mts                 saves a real task's snapshots, for building UI without spending credits
```

## Limits to know about

- The fal Agent SDK is in alpha. The version is pinned exactly (`1.11.0-alpha.4`), and unknown block kinds fall back to fal's readable text.
- Chat history is stored per browser (see Version 2).
- On Vercel, one stream can stay open for up to 5 minutes. Longer videos keep running on fal, and the app reconnects to them.
