import "server-only";
import { createFalClient } from "@fal-ai/client";
import { demoAgent } from "./demo-agent";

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

/** True when the app runs the simulated agent instead of fal (DEMO_MODE=1). */
export function isDemo() {
  return process.env.DEMO_MODE === "1";
}

type Agent = ReturnType<typeof createFalClient>["agent"];

export function agent(): Agent {
  // The demo agent implements only the methods this app calls, with the same
  // argument and result shapes, so the routes don't need to know which is used.
  if (isDemo()) return demoAgent as unknown as Agent;
  return fal().agent;
}
