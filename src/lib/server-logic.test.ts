import { beforeEach, describe, expect, it } from "vitest";
import { toUserFacingError } from "./errors";
import { checkNewTask, RateLimitedError, resetLimits } from "./limits";
import { InvalidRequestError, parseRespondBody, toAgentRequest } from "./request";

describe("parseRespondBody", () => {
  const base = { text: "a cat", idempotencyKey: "k1" };

  it("accepts a plain prompt", () => {
    expect(parseRespondBody(base)).toMatchObject({ text: "a cat", attachments: [] });
  });
  it("rejects an empty message", () => {
    expect(() => parseRespondBody({ ...base, text: "  " })).toThrow(InvalidRequestError);
  });
  it("rejects http links and too many attachments", () => {
    expect(() =>
      parseRespondBody({ ...base, attachments: [{ kind: "image", url: "http://x/a.png", name: "a" }] }),
    ).toThrow(/https/);
    const many = Array.from({ length: 5 }, () => ({ kind: "image", url: "https://x/a.png", name: "a" }));
    expect(() => parseRespondBody({ ...base, attachments: many })).toThrow(/at most 4/);
  });
  it("requires an idempotency key", () => {
    expect(() => parseRespondBody({ text: "a cat" })).toThrow(/key/);
  });
});

describe("toAgentRequest", () => {
  it("sends plain text as a string and asks when unclear", () => {
    expect(toAgentRequest({ text: "a cat", idempotencyKey: "k" })).toEqual({
      input: "a cat",
      fal: { on_ambiguity: "ask" },
    });
  });
  it("continues an existing conversation", () => {
    expect(toAgentRequest({ text: "again", idempotencyKey: "k", conversationId: "c1" })).toMatchObject({
      conversation: "c1",
    });
  });
  it("builds structured content for attachments", () => {
    const req = toAgentRequest({
      text: "",
      idempotencyKey: "k",
      attachments: [
        { kind: "image", url: "https://x/a.png", name: "a" },
        { kind: "artifact", artifactId: "art1", name: "b" },
      ],
    });
    expect(req.input).toEqual([
      {
        role: "user",
        content: [
          { type: "input_text", text: "Here is my reference." },
          { type: "input_image", image_url: "https://x/a.png" },
          { type: "fal.input_artifact", artifact_id: "art1" },
        ],
      },
    ]);
  });
});

describe("checkNewTask", () => {
  beforeEach(() => resetLimits());

  it("allows up to the hourly limit per visitor, then refuses", () => {
    const now = 1_000_000;
    for (let i = 0; i < 10; i++) checkNewTask("v1", now + i);
    expect(() => checkNewTask("v1", now + 20)).toThrow(RateLimitedError);
    // A different visitor is unaffected.
    expect(() => checkNewTask("v2", now + 20)).not.toThrow();
  });
  it("lets the visitor in again after an hour", () => {
    const now = 1_000_000;
    for (let i = 0; i < 10; i++) checkNewTask("v1", now);
    expect(() => checkNewTask("v1", now + 60 * 60 * 1000 + 1)).not.toThrow();
  });
});

describe("toUserFacingError", () => {
  it("explains a used-up account without technical words", () => {
    const e = toUserFacingError({ status: 403 });
    expect(e.retryable).toBe(false);
    expect(e.detail).toMatch(/out of credit/);
    expect(e.detail).not.toMatch(/free daily/);
  });
  it("treats server errors as retryable", () => {
    expect(toUserFacingError({ status: 503 }).retryable).toBe(true);
  });
  it("falls back to a connection message", () => {
    expect(toUserFacingError(new TypeError("fetch failed")).code).toBe("network");
  });
});
