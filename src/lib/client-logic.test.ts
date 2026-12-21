import { describe, expect, it } from "vitest";
import { isStopped, readEvents } from "./sse-client";
import { applySnapshot, currentActivity, emptyAgentTurn } from "./turns";
import type { Snapshot } from "./types";

function snapshot(over: Partial<Snapshot> & { phase?: Snapshot["fal"]["phase"] } = {}): Snapshot {
  const { phase = "running", ...rest } = over;
  return {
    id: "r1",
    status: "in_progress",
    output: [],
    error: null,
    usage: null,
    output_text: "",
    artifacts: [],
    pending_inputs: [],
    fal: { conversation_id: "c1", phase, sequence_number: 1, pending_input_ids: [], final_artifact_ids: [] },
    ...rest,
  };
}

describe("readEvents", () => {
  it("parses events split across chunks", async () => {
    const enc = new TextEncoder();
    const body = new ReadableStream({
      start(c) {
        c.enqueue(enc.encode('data: {"type":"accepted","responseId":"r1",'));
        c.enqueue(enc.encode('"conversationId":"c1"}\n\ndata: {"type":"error","error":{"title":"t","detail":"d","retryable":true}}\n\n'));
        c.close();
      },
    });
    const events = [];
    for await (const e of readEvents(new Response(body))) events.push(e.type);
    expect(events).toEqual(["accepted", "error"]);
  });
});

describe("isStopped", () => {
  it("is false while running and true when waiting for the user or done", () => {
    expect(isStopped(snapshot())).toBe(false);
    expect(isStopped(snapshot({ phase: "waiting_for_input" }))).toBe(true);
    expect(isStopped(snapshot({ status: "completed", phase: "finished" }))).toBe(true);
  });
});

describe("applySnapshot", () => {
  it("replaces output instead of appending", () => {
    const msg = (text: string) => ({
      id: "m1",
      type: "message" as const,
      role: "assistant" as const,
      status: "in_progress" as const,
      content: [{ type: "output_text" as const, text, annotations: [] }],
    });
    let turn = emptyAgentTurn("t1");
    turn = applySnapshot(turn, snapshot({ output: [msg("Hel")] }));
    turn = applySnapshot(turn, snapshot({ output: [msg("Hello")] }));
    expect(turn.output).toHaveLength(1);
    expect(turn.responseId).toBe("r1");
  });

  it("turns a failed response into a readable error", () => {
    const turn = applySnapshot(
      emptyAgentTurn("t1"),
      snapshot({ status: "failed", phase: "finished", error: { code: "model_error", message: "The model timed out." } }),
    );
    expect(turn.error?.detail).toBe("The model timed out.");
    expect(turn.error?.retryable).toBe(true);
  });
});

describe("currentActivity", () => {
  it("shows the newest running activity", () => {
    const turn = applySnapshot(
      emptyAgentTurn("t1"),
      snapshot({
        fal: {
          conversation_id: "c1",
          phase: "running",
          sequence_number: 2,
          pending_input_ids: [],
          final_artifact_ids: [],
          activities: [
            { id: "a1", turn_id: "x", label: "Planning", status: "completed", started_at: 1, kind: "reasoning", content: "" },
            { id: "a2", turn_id: "x", label: "Generating image", status: "running", started_at: 2, kind: "tool", node: "n" },
          ],
        },
      }),
    );
    expect(currentActivity(turn)).toBe("Generating image");
  });
});
