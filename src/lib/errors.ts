import type { UserFacingError } from "./types";

type MaybeAgentError = {
  name?: string;
  status?: number;
  message?: string;
  cause?: unknown;
};

/**
 * Turns any failure from the SDK or our own server into a message a
 * first-time user can act on. Raw error text is kept out of the UI; it goes
 * to the server log instead.
 */
export function toUserFacingError(error: unknown): UserFacingError {
  const e = (error ?? {}) as MaybeAgentError;

  if (e.name === "MissingKeyError") {
    return {
      title: "The app isn't connected to fal yet",
      detail: "The server has no FAL_KEY. Add it to .env.local and restart.",
      retryable: false,
      code: "missing_key",
    };
  }
  if (e.name === "InvalidRequestError") {
    return {
      title: "Check your message",
      detail: e.message ?? "Something in the message couldn't be sent.",
      retryable: false,
      code: "invalid_request",
    };
  }
  if (e.name === "RateLimitedError") {
    return {
      title: "You've hit this demo's limit",
      detail: e.message ?? "Please wait a little and try again.",
      retryable: false,
      code: "rate_limited",
    };
  }

  switch (e.status) {
    case 400:
    case 422:
      return {
        title: "fal couldn't accept that request",
        detail:
          "Try rewording it, or remove an attachment that may not be supported.",
        retryable: false,
        code: `http_${e.status}`,
      };
    case 401:
    case 403:
      return {
        title: "Generation isn't available right now",
        detail:
          "The fal account behind this demo was refused. Its free daily generations may be used up, or its key may lack the AGENT permission.",
        retryable: false,
        code: `http_${e.status}`,
      };
    case 402:
      return {
        title: "Out of generation credit",
        detail:
          "The fal account behind this demo has used its credit for today. Please try again tomorrow.",
        retryable: false,
        code: "http_402",
      };
    case 404:
    case 410:
      return {
        title: "That conversation is no longer available",
        detail: "Start a new chat to continue.",
        retryable: false,
        code: `http_${e.status}`,
      };
    case 409:
      return {
        title: "Things changed while you were away",
        detail: "Reload the chat to see the latest state, then try again.",
        retryable: true,
        code: "http_409",
      };
    case 429:
      return {
        title: "fal is busy",
        detail: "Too many requests at once. Wait a few seconds and try again.",
        retryable: true,
        code: "http_429",
      };
  }

  if (e.status && e.status >= 500) {
    return {
      title: "fal had a problem on its side",
      detail: "Your request may still be running. Try again in a moment.",
      retryable: true,
      code: `http_${e.status}`,
    };
  }

  return {
    title: "We lost the connection",
    detail: "Check your internet connection and try again.",
    retryable: true,
    code: "network",
  };
}

/** A failure reported inside a response (status "failed"), not a request error. */
export function executionError(failure: { code: string; message: string }): UserFacingError {
  return {
    title: "The agent couldn't finish this task",
    detail: failure.message || "Something went wrong while generating.",
    retryable: true,
    code: failure.code,
  };
}
