import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { findJob } from "./jobs.js";

export const DEFAULT_SAVED_PATH = fileURLToPath(new URL("../data/saved.json", import.meta.url));

const writeQueues = new Map();

function resolveStoragePath(storagePath = DEFAULT_SAVED_PATH) {
  if (storagePath instanceof URL) {
    return fileURLToPath(storagePath);
  }
  return resolve(String(storagePath));
}

function enqueueOperation(filePath, operation) {
  const previous = writeQueues.get(filePath) ?? Promise.resolve();
  const next = previous.then(operation, operation);
  const cleanup = next.then(
    () => {
      if (writeQueues.get(filePath) === cleanup) {
        writeQueues.delete(filePath);
      }
    },
    () => {
      if (writeQueues.get(filePath) === cleanup) {
        writeQueues.delete(filePath);
      }
    }
  );
  writeQueues.set(filePath, cleanup);
  return next;
}

function normalizeSavedIds(ids) {
  const unique = [];
  const seen = new Set();
  for (const id of ids) {
    if (typeof id === "string" && id.trim() !== "" && !seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }
  return unique;
}

/** Reads saved job IDs from JSON storage, returning [] if the file does not exist. */
export async function readSavedJobIds(storagePath = DEFAULT_SAVED_PATH) {
  const filePath = resolveStoragePath(storagePath);
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.savedJobIds)) {
      throw new Error("Invalid saved jobs storage format");
    }
    return normalizeSavedIds(parsed.savedJobIds);
  } catch (err) {
    if (err && err.code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

/** Persists saved job IDs to JSON storage, creating parent directories if needed. */
export async function writeSavedJobIds(savedJobIds, storagePath = DEFAULT_SAVED_PATH) {
  const filePath = resolveStoragePath(storagePath);
  const dir = dirname(filePath);
  await mkdir(dir, { recursive: true });

  const normalized = normalizeSavedIds(savedJobIds);
  const payload = `${JSON.stringify({ savedJobIds: normalized }, null, 2)}\n`;
  const tempPath = `${filePath}.${randomUUID()}.tmp`;

  await writeFile(tempPath, payload, "utf8");
  try {
    await rename(tempPath, filePath);
  } catch (err) {
    await unlink(tempPath).catch(() => {});
    throw err;
  }
  return normalized;
}

/** Saves a valid job ID without creating duplicates. */
export async function saveJobId(jobId, jobs, storagePath = DEFAULT_SAVED_PATH) {
  const id = typeof jobId === "string" ? jobId.trim() : "";
  if (!id) {
    const err = new Error("jobId is required");
    err.statusCode = 400;
    throw err;
  }

  const job = findJob(jobs, id);
  if (!job) {
    const err = new Error("Job not found");
    err.statusCode = 404;
    throw err;
  }

  const filePath = resolveStoragePath(storagePath);
  return enqueueOperation(filePath, async () => {
    const currentIds = await readSavedJobIds(filePath);
    if (currentIds.includes(job.id)) {
      return { job, alreadySaved: true, savedJobIds: currentIds };
    }
    const updatedIds = await writeSavedJobIds([...currentIds, job.id], filePath);
    return { job, alreadySaved: false, savedJobIds: updatedIds };
  });
}

/** Returns full job objects for all saved job IDs, skipping unknown IDs safely. */
export async function getSavedJobs(jobs, storagePath = DEFAULT_SAVED_PATH) {
  const savedIds = await readSavedJobIds(storagePath);
  const savedJobs = [];
  for (const id of savedIds) {
    const job = findJob(jobs, id);
    if (job) {
      savedJobs.push(job);
    }
  }
  return savedJobs;
}

/** Removes a job ID from storage if present. */
export async function removeSavedJobId(jobId, storagePath = DEFAULT_SAVED_PATH) {
  const id = typeof jobId === "string" ? jobId.trim() : "";
  if (!id) {
    const err = new Error("jobId is required");
    err.statusCode = 400;
    throw err;
  }

  const filePath = resolveStoragePath(storagePath);
  return enqueueOperation(filePath, async () => {
    const currentIds = await readSavedJobIds(filePath);
    const exists = currentIds.includes(id);
    if (!exists) {
      return { removed: false, jobId: id, savedJobIds: currentIds };
    }
    const updatedIds = await writeSavedJobIds(
      currentIds.filter((savedId) => savedId !== id),
      filePath
    );
    return { removed: true, jobId: id, savedJobIds: updatedIds };
  });
}
