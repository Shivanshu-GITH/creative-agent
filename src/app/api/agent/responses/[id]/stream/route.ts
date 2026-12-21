import { agent } from "@/lib/fal-server";
import { sseResponse, toSnapshot } from "@/lib/sse";

export const maxDuration = 300;

/**
 * Re-attaches to a task that already exists: after a page reload, a dropped
 * connection, or after the user answers a question. Never starts new work.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return sseResponse(request, async (send, signal) => {
    for await (const view of agent().responses.stream(id, { signal })) {
      send({ type: "snapshot", snapshot: toSnapshot(view) });
    }
  });
}
