import { after, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadJobs } from "../lib/jobs.js";
import {
  getSavedJobs,
  readSavedJobIds,
  removeSavedJobId,
  saveJobId,
} from "../lib/saved-jobs.js";
import { createApp } from "../server.js";

async function startTestServer(savedPath, jobsPath) {
  const server = createApp({ savedPath, jobsPath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

describe("saved-jobs storage module", () => {
  let tempDir;
  let savedPath;
  let jobs;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "jobvault-unit-"));
    savedPath = join(tempDir, "nested", "saved.json");
    jobs = await loadJobs();
  });

  after(async () => {
    // Individual tests clean up via try/finally; hook kept for symmetry.
  });

  test("handles missing saved.json safely and returns empty list", async () => {
    try {
      const ids = await readSavedJobIds(savedPath);
      assert.deepEqual(ids, []);
      const saved = await getSavedJobs(jobs, savedPath);
      assert.deepEqual(saved, []);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test("saves a valid job, prevents duplicates, and stores only job IDs", async () => {
    try {
      const first = await saveJobId("j1", jobs, savedPath);
      assert.equal(first.alreadySaved, false);
      assert.equal(first.job.id, "j1");

      const duplicate = await saveJobId("j1", jobs, savedPath);
      assert.equal(duplicate.alreadySaved, true);

      const raw = JSON.parse(await readFile(savedPath, "utf8"));
      assert.deepEqual(raw, { savedJobIds: ["j1"] });

      const saved = await getSavedJobs(jobs, savedPath);
      assert.equal(saved.length, 1);
      assert.equal(saved[0].title, "Data Analyst Intern");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test("rejects unknown job IDs", async () => {
    try {
      await assert.rejects(
        () => saveJobId("unknown-id", jobs, savedPath),
        (err) => err.statusCode === 404
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test("removes a saved job and handles nonexistent removals gracefully", async () => {
    try {
      await saveJobId("j2", jobs, savedPath);
      await saveJobId("j4", jobs, savedPath);

      const removed = await removeSavedJobId("j2", savedPath);
      assert.equal(removed.removed, true);
      assert.deepEqual(await readSavedJobIds(savedPath), ["j4"]);

      const missing = await removeSavedJobId("j999", savedPath);
      assert.equal(missing.removed, false);
      assert.deepEqual(await readSavedJobIds(savedPath), ["j4"]);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test("handles concurrent save operations without losing updates", async () => {
    try {
      await Promise.all([
        saveJobId("j1", jobs, savedPath),
        saveJobId("j2", jobs, savedPath),
        saveJobId("j3", jobs, savedPath),
        saveJobId("j4", jobs, savedPath),
      ]);
      const ids = await readSavedJobIds(savedPath);
      assert.deepEqual(ids.sort(), ["j1", "j2", "j3", "j4"]);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

describe("saved-jobs HTTP API endpoints", () => {
  test("GET /api/saved returns empty array when no jobs are saved or file is missing", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "jobvault-api-empty-"));
    const savedPath = join(tempDir, "data", "saved.json");
    const app = await startTestServer(savedPath);

    try {
      const res = await fetch(`${app.baseUrl}/api/saved`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.deepEqual(data, []);
    } finally {
      await app.close();
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test("POST /api/saved saves a job, prevents duplicates, and GET /api/saved retrieves full details", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "jobvault-api-save-"));
    const savedPath = join(tempDir, "saved.json");
    const app = await startTestServer(savedPath);

    try {
      const createRes = await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j1" }),
      });
      assert.equal(createRes.status, 201);
      const created = await createRes.json();
      assert.equal(created.message, "Job saved successfully");
      assert.deepEqual(created.job, { id: "j1", title: "Data Analyst Intern" });

      const dupRes = await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j1" }),
      });
      assert.equal(dupRes.status, 200);
      const dupBody = await dupRes.json();
      assert.equal(dupBody.alreadySaved, true);

      const listRes = await fetch(`${app.baseUrl}/api/saved`);
      assert.equal(listRes.status, 200);
      const savedList = await listRes.json();
      assert.equal(savedList.length, 1);
      assert.equal(savedList[0].id, "j1");
      assert.equal(savedList[0].company, "Brightlane Retail");
    } finally {
      await app.close();
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test("POST /api/saved rejects unknown job IDs and malformed request bodies", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "jobvault-api-err-"));
    const savedPath = join(tempDir, "saved.json");
    const app = await startTestServer(savedPath);

    try {
      const unknownRes = await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "does-not-exist" }),
      });
      assert.equal(unknownRes.status, 404);
      const unknownBody = await unknownRes.json();
      assert.ok(unknownBody.error);

      const badJsonRes = await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad-json",
      });
      assert.equal(badJsonRes.status, 400);

      const missingIdRes = await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(missingIdRes.status, 400);

      const emptyIdRes = await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "   " }),
      });
      assert.equal(emptyIdRes.status, 400);

      const missingDelIdRes = await fetch(`${app.baseUrl}/api/saved`, {
        method: "DELETE",
      });
      assert.equal(missingDelIdRes.status, 400);
    } finally {
      await app.close();
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test("DELETE /api/saved/:jobId removes a saved job and handles nonexistent IDs gracefully", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "jobvault-api-del-"));
    const savedPath = join(tempDir, "saved.json");
    const app = await startTestServer(savedPath);

    try {
      await fetch(`${app.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j6" }),
      });

      const delRes = await fetch(`${app.baseUrl}/api/saved/j6`, { method: "DELETE" });
      assert.equal(delRes.status, 200);
      const delBody = await delRes.json();
      assert.equal(delBody.removed, true);

      const missingDelRes = await fetch(`${app.baseUrl}/api/saved/j6`, { method: "DELETE" });
      assert.equal(missingDelRes.status, 200);
      const missingBody = await missingDelRes.json();
      assert.equal(missingBody.removed, false);

      const listRes = await fetch(`${app.baseUrl}/api/saved`);
      assert.deepEqual(await listRes.json(), []);
    } finally {
      await app.close();
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test("persists saved jobs and removals across server restarts", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "jobvault-api-restart-"));
    const savedPath = join(tempDir, "saved.json");

    try {
      // Server instance 1: save two jobs
      const app1 = await startTestServer(savedPath);
      await fetch(`${app1.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j2" }),
      });
      await fetch(`${app1.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j5" }),
      });
      await app1.close();

      // Server instance 2: verify both persisted, then remove one
      const app2 = await startTestServer(savedPath);
      const listAfterRestart1 = await (await fetch(`${app2.baseUrl}/api/saved`)).json();
      assert.deepEqual(
        listAfterRestart1.map((j) => j.id),
        ["j2", "j5"]
      );

      const delRes = await fetch(`${app2.baseUrl}/api/saved/j2`, { method: "DELETE" });
      assert.equal(delRes.status, 200);
      await app2.close();

      // Server instance 3: verify removal persisted
      const app3 = await startTestServer(savedPath);
      const listAfterRestart2 = await (await fetch(`${app3.baseUrl}/api/saved`)).json();
      assert.deepEqual(
        listAfterRestart2.map((j) => j.id),
        ["j5"]
      );
      await app3.close();
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test("returns 500 without leaking paths when storage JSON is corrupted", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "jobvault-api-corrupt-"));
    const savedPath = join(tempDir, "saved.json");
    await writeFile(savedPath, "{not valid json", "utf8");
    const app = await startTestServer(savedPath);

    try {
      const res = await fetch(`${app.baseUrl}/api/saved`);
      assert.equal(res.status, 500);
      const body = await res.json();
      assert.equal(body.error, "Internal server error");
      assert.equal(JSON.stringify(body).includes(tempDir), false);
    } finally {
      await app.close();
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
