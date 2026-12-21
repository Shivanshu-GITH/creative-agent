import { demoAgent } from "./demo-agent";
import { toUserFacingError } from "./errors";
import { buildTurns } from "./history";
import { InvalidRequestError, parseRespondBody, toAgentRequest } from "./request";
import type { AnswerBody, StreamEvent } from "./types";

/**
 * Demo mode's stand-in for the server: answers the same /api calls the app
 * makes, in the browser, using the simulated agent. Responses have the same
 * shape as the real routes (JSON, or Server-Sent Events for streams), so the
 * rest of the app runs unchanged.
 */

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

function failure(error: unknown) {
  const e = error as { status?: number; name?: string };
  const status = e?.name === "InvalidRequestError" ? 400 : e?.status ?? 500;
  return json({ error: toUserFacingError(error) }, status);
}

function sse(run: (send: (event: StreamEvent) => void) => Promise<void>) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: StreamEvent) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      try {
        await run(send);
      } catch (error) {
        send({ type: "error", error: toUserFacingError(error) });
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      }
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

export async function demoFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const path = new URL(url, window.location.origin).pathname;
  const signal = init.signal ?? undefined;

  try {
    if (path === "/api/agent/respond" && method === "POST") {
      const body = parseRespondBody(JSON.parse(String(init.body)));
      return sse(async (send) => {
        const stream = demoAgent.stream(toAgentRequest(body), {
          idempotencyKey: body.idempotencyKey,
          signal,
          onAccepted: (s) => send({ type: "accepted", responseId: s.id, conversationId: s.fal.conversation_id }),
        });
        for await (const snapshot of stream) send({ type: "snapshot", snapshot });
      });
    }

    let m = path.match(/^\/api\/agent\/responses\/([^/]+)\/(stream|answer|cancel)$/);
    if (m) {
      const [, id, action] = m;
      if (action === "stream") {
        const stream = demoAgent.responses.stream(id, { signal });
        return sse(async (send) => {
          for await (const snapshot of stream) send({ type: "snapshot", snapshot });
        });
      }
      if (action === "answer") {
        const body = JSON.parse(String(init.body)) as AnswerBody;
        if (!body.inputRequestId || !body.answer) throw new InvalidRequestError("Answer the question first.");
        const snapshot = await demoAgent.responses.answer(id, { input_request_id: body.inputRequestId, answer: body.answer });
        return json({ snapshot });
      }
      return json({ snapshot: await demoAgent.responses.cancel(id) });
    }

    m = path.match(/^\/api\/conversations\/([^/]+)(\/cost)?$/);
    if (m) {
      const [, id, cost] = m;
      if (cost) {
        const s = await demoAgent.conversations.generationSummary(id);
        const c = s.counts;
        return json({ generations: c.image + c.video + c.audio + c.model3d, usd: 0, unpriced: 0 });
      }
      if (method === "DELETE") return json(await demoAgent.conversations.delete(id));
      if (method === "PATCH") {
        const { title } = JSON.parse(String(init.body)) as { title: string };
        return json(await demoAgent.conversations.update(id, { title }));
      }
      const conversation = await demoAgent.conversations.retrieve(id);
      const items = await demoAgent.conversations.items.list(id);
      return json({
        id: conversation.id,
        title: conversation.title,
        activeResponseIds: conversation.active_response_ids,
        turns: buildTurns(items.data),
      });
    }

    if (path === "/api/upload" && method === "POST") {
      const file = (init.body as FormData).get("file");
      if (!(file instanceof File)) throw new InvalidRequestError("Choose a file to upload.");
      if (!/^(image|video)\//.test(file.type)) throw new InvalidRequestError("Upload an image or a video.");
      if (file.size > MAX_UPLOAD_BYTES) throw new InvalidRequestError("That file is over 4 MB.");
      // The file stays in this browser tab; nothing is sent anywhere.
      return json({ url: URL.createObjectURL(file), name: file.name, mimeType: file.type });
    }

    return json({ error: { title: "Not found", detail: "Unknown demo route.", retryable: false } }, 404);
  } catch (error) {
    return failure(error);
  }
}
