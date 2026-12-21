import "server-only";
import type { AgentResponseView } from "@fal-ai/client";
import { toUserFacingError } from "./errors";
import type { Snapshot, StreamEvent } from "./types";

/** Copies the SDK's derived getters so they survive JSON.stringify. */
export function toSnapshot(view: AgentResponseView): Snapshot {
  return {
    ...view,
    output_text: view.output_text,
    artifacts: view.artifacts,
    pending_inputs: view.pending_inputs,
  };
}

/**
 * Turns an async source of events into a Server-Sent Events response.
 * `run` receives a `send` function and resolves when the stream should end.
 * If the browser disconnects, `signal` aborts; that only stops our
 * observation, the task keeps running on fal and can be reconnected.
 */
export function sseResponse(
  request: Request,
  run: (send: (event: StreamEvent) => void, signal: AbortSignal) => Promise<void>,
) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: StreamEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      try {
        await run(send, request.signal);
      } catch (error) {
        if (!request.signal.aborted) {
          console.error("[agent stream]", error);
          send({ type: "error", error: toUserFacingError(error) });
        }
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          // Already closed because the browser went away.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export function jsonError(error: unknown, fallbackStatus = 500) {
  const e = error as { status?: number; name?: string };
  const status =
    e?.name === "InvalidRequestError" ? 400 : e?.name === "RateLimitedError" ? 429 : e?.status ?? fallbackStatus;
  if (status >= 500) console.error("[api]", error);
  return Response.json({ error: toUserFacingError(error) }, { status });
}
