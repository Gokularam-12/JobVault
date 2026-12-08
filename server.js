// JobVault HTTP server: serves the JSON API and single-page web UI. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { loadJobs, searchJobs } from "./lib/jobs.js";
import {
  DEFAULT_SAVED_PATH,
  getSavedJobs,
  removeSavedJobId,
  saveJobId,
} from "./lib/saved-jobs.js";

const PORT = Number(process.env.PORT ?? 3000);
const MAX_BODY_BYTES = 64 * 1024;

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw createHttpError(400, "Request body too large");
    }
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    throw createHttpError(400, "Request body is required");
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw createHttpError(400, "Invalid JSON request body");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw createHttpError(400, "Request body must be a JSON object");
  }

  return parsed;
}

export function createApp(options = {}) {
  const jobsPath = options.jobsPath ?? new URL("./jobs.json", import.meta.url);
  const savedPath = options.savedPath ?? DEFAULT_SAVED_PATH;

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");

      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs(jobsPath);
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }

      if (req.method === "GET" && url.pathname === "/api/saved") {
        const jobs = await loadJobs(jobsPath);
        const savedJobs = await getSavedJobs(jobs, savedPath);
        return sendJson(res, 200, savedJobs);
      }

      if (req.method === "POST" && url.pathname === "/api/saved") {
        const body = await readJsonBody(req);
        if (typeof body.jobId !== "string" || body.jobId.trim() === "") {
          throw createHttpError(400, "jobId must be a non-empty string");
        }
        const jobs = await loadJobs(jobsPath);
        const result = await saveJobId(body.jobId, jobs, savedPath);
        const status = result.alreadySaved ? 200 : 201;
        return sendJson(res, status, {
          message: result.alreadySaved ? "Job is already saved" : "Job saved successfully",
          job: {
            id: result.job.id,
            title: result.job.title,
          },
          alreadySaved: result.alreadySaved,
        });
      }

      if (req.method === "DELETE" && url.pathname === "/api/saved") {
        throw createHttpError(400, "jobId is required");
      }

      if (req.method === "DELETE" && url.pathname.startsWith("/api/saved/")) {
        const rawSegment = url.pathname.slice("/api/saved/".length);
        if (rawSegment.includes("/")) {
          return sendJson(res, 404, { error: "Not found" });
        }
        let jobId;
        try {
          jobId = decodeURIComponent(rawSegment);
        } catch {
          throw createHttpError(400, "Invalid jobId");
        }
        if (!jobId.trim()) {
          throw createHttpError(400, "jobId is required");
        }
        const result = await removeSavedJobId(jobId, savedPath);
        return sendJson(res, 200, {
          message: result.removed ? "Job removed from saved list" : "Job was not in saved list",
          jobId: result.jobId,
          removed: result.removed,
        });
      }

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err && typeof err.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 500) {
        return sendJson(res, err.statusCode, { error: err.message });
      }
      console.error(err);
      sendJson(res, 500, { error: "Internal server error" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`JobVault running on http://localhost:${PORT}`));
}
