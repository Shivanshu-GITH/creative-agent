import "server-only";
import { createFalClient } from "@fal-ai/client";

// One fal client for the whole server. The API key never leaves the server:
// the browser only talks to our own /api routes.
let client: ReturnType<typeof createFalClient> | null = null;

export class MissingKeyError extends Error {
  name = "MissingKeyError";
  constructor() {
    super("FAL_KEY is not set on the server.");
  }
}

export function fal() {
  if (!process.env.FAL_KEY) throw new MissingKeyError();
  client ??= createFalClient({
    credentials: process.env.FAL_KEY,
    retry: { maxRetries: 2 },
  });
  return client;
}

export function agent() {
  return fal().agent;
}
