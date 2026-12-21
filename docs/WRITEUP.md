# Creative Agent: write-up

## Version 1

A chat that shows the agent working live, with Stop · results shown properly (full-size images, video player, download, **Edit this**) · questions and approvals as clickable cards · attach uploads or links · chat history that rebuilds from fal and reconnects to running tasks · plain-language errors with Try again · an empty screen with example prompts · a cost chip per chat.

## Version 2

Login and per-user history · shared rate limits (Redis) · direct browser-to-storage uploads for large videos · choosing the model · editable plans · saved recipes, audio and 3D, sharing.

## The user problems I focused on

**"I don't know what to type."** A first-time user faces an empty box. The empty screen offers four one-click examples, including "Not sure yet", which starts a conversation where the agent asks the questions.

**"Is it doing anything?"** Video takes minutes. A spinner with no detail feels broken. The chat shows the agent's current step in plain words and a progress card per generation, and the Stop button really cancels the task on fal, not just in the browser.

**"The agent asked me something and I can't answer."** fal pauses a task when it needs a choice or an approval. If the app doesn't show that, the user waits forever. Questions appear as option chips with a text box, and approvals as Approve/Decline.

**"Change just this part."** Creative work is iterative. Every result has Edit this, which attaches it to the next message, and users can bring their own photo, video or link.

**"Something went wrong and I lost everything."** Networks drop and tabs close. The task keeps running on fal; the app reconnects to it, and reopening a chat rebuilds it from fal. Errors say what happened in plain words, and retries reuse the request key, so a retry never pays twice.

## Why these features and not others

The brief judges the core flow working end to end, and a first-time user succeeding without help. So the time went into the loop every user hits (ask → watch → answer → see → refine) and into every way that loop can fail, rather than into breadth. Login, model pickers and sharing each help some users; a stuck task or an unanswerable question blocks all of them.

## Trade-offs

- **History in the browser, not a database.** fal already stores every conversation. Keeping only the list of IDs in the browser avoided building login and a database in a 1–2 day budget. The cost: history doesn't follow you across devices.
- **Server-side streaming over SSE.** The key must stay on the server, so the server streams snapshots to the browser. SSE is simpler than WebSockets and works through Vercel functions.
- **In-memory spending limits.** Good enough to stop a public demo being drained in one sitting; not exact across serverless instances. Called out in Version 2.
- **Uploads through the server, capped at 4 MB.** Simple and safe; bigger videos go in as links.

## What I learned

- **Check the platform before the code.** I built against the SDK docs, then found two things only a real call reveals: the dashboard has no "AGENT" key preset (a Full access key gets past that check), and fal locks API access at a zero balance even though the website gives free daily generations. Without credit I couldn't run real generations, so I added a demo mode that implements the same SDK methods. That kept every flow testable, and it's labelled so nobody mistakes it for AI output.
- Building against an alpha SDK means reading its type definitions, not just its docs: some details (for example, which fields a snapshot carries) were only clear from the types.
- A streaming agent needs a different mental model from a request/response API. Each event is the full state, the task outlives the connection, and "stop" is a server call, not closing the stream.
- Most of the real work in a "simple" chat was the failure paths: reconnecting, idempotent retries, and turning raw errors into messages a user can act on.
