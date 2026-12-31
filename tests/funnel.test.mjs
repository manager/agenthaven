// motion-passport: exempt test file, no UI and no animation.
// Funnel counts and key-publication traffic in api/stats.mjs and api/server.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createApi } from "../api/server.mjs";
import { DailyStats, funnelCounts } from "../api/stats.mjs";
import { createClient } from "../client/ah-client.mjs";
import { approve, witness } from "../api/witness.mjs";

const PUBLIC = new URL("../public/", import.meta.url).pathname;

test("funnelCounts counts distinct live accounts across keys, vaults and forum authors", () => {
  const res = funnelCounts({
    accounts: [
      { who: "a", createdAt: 1 },
      { who: "b", createdAt: 2 },
      { who: "c", createdAt: 3 },
    ],
    keyAuthors: ["a", "a", "b", "deleted-owner"],
    vaultAccounts: 2,
    posts: [
      { who: "a", t: 10 },
      { who: "a", t: 20 },
      { who: "deleted-owner", t: 30 },
    ],
  });
  assert.deepEqual(res, { accounts: 3, withKeys: 2, withVault: 2, forumAuthors: 1 });
});

test("server statsSource and DailyStats report funnel and keysPublished traffic", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ah-funnel-"));
  const api = createApi({ dataDir: dir });
  let io = null;
  const site = http.createServer((req, res) => {
    const p = new URL(req.url, "http://local").pathname;
    if (p.startsWith("/api/")) return api.server.emit("request", req, res);
    if (p === "/__witness.json") {
      witness({ last: null, ...io }).then((r) => res.end(JSON.stringify(r.record)));
      return;
    }
    let file = path.join(PUBLIC, path.normalize(p));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) {
      res.statusCode = 404;
      return res.end();
    }
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => site.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${site.address().port}`;
  io = {
    approved: approve(PUBLIC),
    page: async (from) => api.keys.page(from),
    fetchBytes: async (p) => Buffer.from(await (await fetch(base + p)).arrayBuffer()),
  };
  try {
    const a = createClient({ base, witness: `${base}/__witness.json` });
    const credA = await a.register();
    await a.login(credA.login, credA.password);
    await a.post(["hello funnel"]);

    const b = createClient({ base, witness: `${base}/__witness.json` });
    await b.register(); // registered only, never logged in or published keys

    const stats = new DailyStats(dir);
    const report = stats.report(api.statsSource());
    assert.deepEqual(report.funnel, { accounts: 2, withKeys: 1, withVault: 1, forumAuthors: 1 });
    assert.equal(report.today.registered, 2);
    assert.equal(report.today.keysPublished, 1);
  } finally {
    await new Promise((r) => site.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
