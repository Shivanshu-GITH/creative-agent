import { describe, expect, it } from "vitest";
import type { AgentConversationItem } from "@fal-ai/client";
import { buildTurns, titleFromText } from "./history";

const message = (id: string, text: string) => ({
  id,
  type: "message" as const,
  role: "assistant" as const,
  status: "completed" as const,
  content: [{ type: "output_text" as const, text, annotations: [] }],
});

describe("buildTurns", () => {
  it("rebuilds a simple text-to-image chat in order", () => {
    const items: AgentConversationItem[] = [
      { id: "i1", response_id: "r1", sequence_number: 1, type: "input", input: "a red apple" },
      {
        id: "o2",
        response_id: "r1",
        sequence_number: 3,
        type: "output",
        item: {
          id: "a1",
          type: "fal.artifact",
          kind: "media",
          media_type: "image",
          revision: 1,
          files: [{ role: "primary", url: "https://x/a.png", mime_type: "image/png" }],
        },
      },
      { id: "o1", response_id: "r1", sequence_number: 2, type: "output", item: message("m1", "Here you go") },
    ];
    const turns = buildTurns(items);
    expect(turns.map((t) => t.role)).toEqual(["user", "agent"]);
    const agent = turns[1];
    expect(agent.role === "agent" && agent.output.map((o) => o.id)).toEqual(["m1", "a1"]);
  });

  it("puts an answer between the question and the agent's follow-up", () => {
    const items: AgentConversationItem[] = [
      { id: "i1", response_id: "r1", sequence_number: 1, type: "input", input: "a poster" },
      {
        id: "o1",
        response_id: "r1",
        sequence_number: 2,
        type: "output",
        item: {
          id: "q1",
          type: "fal.input_request",
          kind: "clarification",
          status: "pending",
          prompt: "",
          questions: [
            { id: "shape", text: "Which shape?", multiple: false, allow_text: true, options: [{ id: "sq", label: "Square" }] },
          ],
        },
      },
      {
        id: "a1",
        response_id: "r1",
        sequence_number: 3,
        type: "answer",
        input_request_id: "q1",
        answer: { kind: "answers", answers: [{ question_id: "shape", selected_option_ids: ["sq"], text: "for Instagram" }] },
      },
      { id: "o2", response_id: "r1", sequence_number: 4, type: "output", item: message("m2", "Done") },
    ];
    const turns = buildTurns(items);
    expect(turns.map((t) => t.role)).toEqual(["user", "agent", "answer", "agent"]);
    expect(turns[2].role === "answer" && turns[2].summary).toBe("Square, for Instagram");
    // Stored as pending, but the saved answer marks it answered.
    const question = turns[1].role === "agent" ? turns[1].output[0] : null;
    expect(question?.type === "fal.input_request" && question.status).toBe("answered");
  });

  it("keeps only the newest revision of an item", () => {
    const items: AgentConversationItem[] = [
      { id: "i1", response_id: "r1", sequence_number: 1, type: "input", input: "hi" },
      { id: "o1", response_id: "r1", sequence_number: 2, type: "output", item: message("m1", "Draft") },
      { id: "o2", response_id: "r1", sequence_number: 3, type: "output", item: message("m1", "Final") },
    ];
    const agent = buildTurns(items)[1];
    expect(agent.role === "agent" && agent.output).toHaveLength(1);
    const first = agent.role === "agent" ? agent.output[0] : null;
    expect(first?.type === "message" && first.content[0].type === "output_text" && first.content[0].text).toBe("Final");
  });

  it("restores attachments from a structured input", () => {
    const items: AgentConversationItem[] = [
      {
        id: "i1",
        response_id: "r1",
        sequence_number: 1,
        type: "input",
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: "make it blue" },
              { type: "input_image", image_url: "https://cdn/x/photo%201.png" },
              { type: "fal.input_artifact", artifact_id: "art_9" },
            ],
          },
        ],
      },
    ];
    const user = buildTurns(items)[0];
    expect(user.role === "user" && user.text).toBe("make it blue");
    expect(user.role === "user" && user.attachments.map((a) => a.kind)).toEqual(["image", "artifact"]);
    expect(user.role === "user" && user.attachments[0].name).toBe("photo 1.png");
  });
});

describe("titleFromText", () => {
  it("shortens long prompts", () => {
    expect(titleFromText("x".repeat(100))).toHaveLength(46);
  });
  it("handles empty text", () => {
    expect(titleFromText("   ")).toBe("Untitled chat");
  });
});
