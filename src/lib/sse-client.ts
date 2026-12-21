import type { Snapshot, StreamEvent, UserFacingError } from "./types";

/**
 * Reads our Server-Sent Events stream from a fetch() response. EventSource
 * can't send a POST body, so the stream is parsed by hand: events are
 * separated by a blank line and each data line starts with "data: ".
 */
export async function* readEvents(response: Response): AsyncGenerator<StreamEvent> {
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let boundary: number;
    while ((boundary = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const data = chunk
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => line.slice(6))
        .join("\n");
      if (data) yield JSON.parse(data) as StreamEvent;
    }
  }
}

/** True when the task has stopped: finished, failed, or waiting for the user. */
export function isStopped(s: Snapshot) {
  return (
    s.status === "completed" ||
    s.status === "incomplete" ||
    s.status === "failed" ||
    s.status === "cancelled" ||
    s.fal.phase === "waiting_for_input" ||
    Boolean(s.fal.pending_submission)
  );
}

/** Reads the error body our API routes return for non-stream failures. */
export async function errorFrom(response: Response): Promise<UserFacingError> {
  try {
    const body = (await response.json()) as { error?: UserFacingError };
    if (body.error) return body.error;
  } catch {
    // Not JSON: fall through.
  }
  return {
    title: "Something went wrong",
    detail: `The server answered with status ${response.status}. Try again in a moment.`,
    retryable: response.status >= 500 || response.status === 429,
  };
}

export const NETWORK_ERROR: UserFacingError = {
  title: "We lost the connection",
  detail: "Check your internet connection and try again.",
  retryable: true,
  code: "network",
};
