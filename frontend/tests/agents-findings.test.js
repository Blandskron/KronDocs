import assert from "node:assert/strict";
import test from "node:test";
import {
  actionAgentFinding,
  listAgentFindings,
  reviewAgentFinding,
} from "../src/features/agents/api/agents.api.ts";

test("agents findings API adapters list, review, and action findings (EVO-015)", async () => {
  const calls = [];
  const client = async (path, options = {}) => {
    calls.push({
      path,
      method: options.method,
      body: options.body ? JSON.parse(options.body) : null,
    });
    if (
      path.startsWith("/api/v1/agents/findings") &&
      options.method === "GET"
    ) {
      return { items: [{ finding_id: "fnd_1", status: "DETECTED" }] };
    }
    if (path === "/api/v1/agents/findings/fnd_1/review") {
      return { finding_id: "fnd_1", status: "CONFIRMED" };
    }
    if (path === "/api/v1/agents/findings/fnd_1/action") {
      return { finding_id: "fnd_1", status: "ACTIONED" };
    }
    throw new Error(`Unexpected call: ${options.method} ${path}`);
  };

  const list = await listAgentFindings(client, "DETECTED");
  assert.equal(list.items.length, 1);
  const confirmed = await reviewAgentFinding(client, "fnd_1", "confirm");
  assert.equal(confirmed.status, "CONFIRMED");
  const actioned = await actionAgentFinding(client, "fnd_1");
  assert.equal(actioned.status, "ACTIONED");
  assert.equal(calls.length, 3);
});
