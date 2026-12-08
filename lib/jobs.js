
import { readFile } from "node:fs/promises";

export async function loadJobs(path = new URL("../jobs.json", import.meta.url)) {
  const raw = await readFile(path, "utf8");
  return JSON.parse(raw);
}

export function searchJobs(jobs, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return jobs;
  return jobs.filter((j) => [j.title, j.company, j.location].some((f) => String(f).toLowerCase().includes(q)));
}

export function findJob(jobs, id) {
  return jobs.find((j) => j.id === id) ?? null;
}
