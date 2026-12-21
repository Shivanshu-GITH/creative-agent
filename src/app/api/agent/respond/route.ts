import { agent } from "@/lib/fal-server";
import { checkNewTask, visitorId } from "@/lib/limits";
import { parseRespondBody, toAgentRequest } from "@/lib/request";
import { jsonError, sseResponse, toSnapshot } from "@/lib/sse";

// Generations can take minutes. If the platform still cuts the connection,
// the browser reconnects to the same task through /responses/[id]/stream.
export const maxDuration = 300;

/** Starts a new agent task and streams its snapshots to the browser. */
export async function POST(request: Request) {
  let body;
  try {
    body = parseRespondBody(await request.json());
    checkNewTask(visitorId(request));
  } catch (error) {
    return jsonError(error);
  }

  return sseResponse(request, async (send, signal) => {
    const stream = agent().stream(toAgentRequest(body), {
      // Same key + same body on a retry means fal returns the existing task
      // instead of starting (and charging for) a second one.
      idempotencyKey: body.idempotencyKey,
      signal,
      onAccepted: (accepted) =>
        send({
          type: "accepted",
          responseId: accepted.id,
          conversationId: accepted.fal.conversation_id,
        }),
    });
    for await (const view of stream) {
      send({ type: "snapshot", snapshot: toSnapshot(view) });
    }
  });
}
