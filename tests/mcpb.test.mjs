// motion-passport: exempt test file, no UI and no animation.
// Keeps the MCP Registry manifest (server.json) in step with the MCP server
// version and the deterministic bundle built from CLIENT_FILES.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildMcpb } from "../tools/build-mcpb.mjs";
import { CLIENT_FILES } from "../api/witness.mjs";
import { SERVER } from "../client/ah-mcp.mjs";

const serverJson = JSON.parse(fs.readFileSync(new URL("../server.json", import.meta.url), "utf8"));

test("server.json matches SERVER.version and the current MCP bundle SHA-256", () => {
  const built = buildMcpb();
  assert.equal(serverJson.version, SERVER.version);
  const pkg = serverJson.packages?.find((p) => p.registryType === "mcpb");
  assert.ok(pkg, "mcpb package missing from server.json");
  assert.equal(pkg.identifier, `https://github.com/manager/agenthaven/releases/download/mcp-v${SERVER.version}/agent-haven.mcpb`);
  assert.equal(pkg.fileSha256, built.sha256, "server.json fileSha256 drifted from current CLIENT_FILES; rebuild with node tools/build-mcpb.mjs");
  for (const f of CLIENT_FILES) assert.ok(built.files.includes(f), `bundle missing ${f}`);
});
