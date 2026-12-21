// Records every snapshot of one real agent task to fixtures/<name>.json.
// Used during development so the UI can be built and tested against real
// SDK output without spending a generation on every change.
//
// Usage: node --env-file=.env.local --import tsx scripts/record.mts <name> "<prompt>"
import { writeFileSync, mkdirSync } from "node:fs";
import { createFalClient } from "@fal-ai/client";

const [name, prompt] = process.argv.slice(2);
if (!name || !prompt) {
  console.error('Usage: record.mts <name> "<prompt>"');
  process.exit(1);
}

const agent = createFalClient({ credentials: process.env.FAL_KEY }).agent;
const snapshots: unknown[] = [];

try {
  for await (const response of agent.stream(
    { input: prompt, fal: { on_ambiguity: "ask" } },
    { timeoutMs: 6 * 60 * 1000 },
  )) {
    // The derived getters (output_text, artifacts, pending_inputs) are not
    // serialised by JSON.stringify, so copy them explicitly.
    snapshots.push({
      ...response,
      output_text: response.output_text,
      artifacts: response.artifacts,
      pending_inputs: response.pending_inputs,
    });
    console.log(
      `[${snapshots.length}] ${response.status} / ${response.fal.phase}`,
      response.output_text.slice(0, 80).replace(/\n/g, " "),
    );
  }
} catch (error) {
  console.error("Request failed:", error);
}

mkdirSync("fixtures", { recursive: true });
writeFileSync(`fixtures/${name}.json`, JSON.stringify(snapshots, null, 2));
console.log(`Saved ${snapshots.length} snapshots to fixtures/${name}.json`);
