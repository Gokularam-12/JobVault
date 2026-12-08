const elements = {
  searchInput: document.getElementById("search"),
  searchClear: document.getElementById("search-clear"),
  searchMeta: document.getElementById("search-meta"),
  jobsList: document.getElementById("jobs"),
  jobsContainer: document.getElementById("jobs-container"),
  savedList: document.getElementById("saved-jobs"),
  savedContainer: document.getElementById("saved-container"),
  availableCount: document.getElementById("available-count"),
  savedCount: document.getElementById("saved-count"),
  headerAvailableCount: document.getElementById("header-available-count"),
  headerSavedCount: document.getElementById("header-saved-count"),
  errorBanner: document.getElementById("error-banner"),
  errorMessage: document.getElementById("error-message"),
  errorDismiss: document.getElementById("error-dismiss"),
};

const state = {
  availableJobs: [],
  totalAvailableJobs: 0,
  savedJobs: [],
  pendingIds: new Set(),
  searchQuery: "",
  isLoadingJobs: true,
  isLoadingSaved: true,
  searchSequence: 0,
};

function formatStipend(stipend) {
  const numeric = Number(stipend);
  if (!Number.isFinite(numeric)) {
    return "Stipend undisclosed";
  }
  return `₹${numeric.toLocaleString("en-IN")} / month`;
}

function showError(message) {
  elements.errorMessage.textContent = message;
  elements.errorBanner.hidden = false;
}

function clearError() {
  elements.errorMessage.textContent = "";
  elements.errorBanner.hidden = true;
}

function createBookmarkIcon() {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("state-icon");

  const path = document.createElementNS(svgNs, "path");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("d", "M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.5L6 21V4.75Z");
  svg.append(path);
  return svg;
}

function createStateBox(message, includeIcon = false) {
  const box = document.createElement("div");
  box.className = "state-box";
  if (includeIcon) {
    box.append(createBookmarkIcon());
  }
  const text = document.createElement("p");
  text.className = "state-text";
  text.textContent = message;
  box.append(text);
  return box;
}

function createJobCard(job, actionButton) {
  const li = document.createElement("li");
  li.className = "job-card";

  const info = document.createElement("div");
  info.className = "job-info";

  const title = document.createElement("h3");
  title.className = "job-title";
  title.textContent = job.title;

  const company = document.createElement("p");
  company.className = "job-company";
  company.textContent = job.company;

  const meta = document.createElement("div");
  meta.className = "job-meta";

  const locationTag = document.createElement("span");
  locationTag.className = "meta-tag";
  locationTag.textContent = job.location;

  const stipendTag = document.createElement("span");
  stipendTag.className = "meta-tag meta-stipend";
  stipendTag.textContent = formatStipend(job.stipend);

  meta.append(locationTag, stipendTag);
  info.append(title, company, meta);
  li.append(info, actionButton);
  return li;
}

function updateCounts() {
  const total = state.totalAvailableJobs;
  const savedTotal = state.savedJobs.length;

  elements.availableCount.textContent = `${total} ${total === 1 ? "job" : "jobs"}`;
  elements.headerAvailableCount.textContent = `${total} Available`;
  elements.savedCount.textContent = `${savedTotal} saved`;
  elements.headerSavedCount.textContent = `${savedTotal} Saved`;

  if (state.searchQuery.trim()) {
    const matches = state.availableJobs.length;
    elements.searchMeta.textContent = `Showing ${matches} of ${total} opportunities for "${state.searchQuery.trim()}"`;
    elements.searchMeta.hidden = false;
  } else {
    elements.searchMeta.textContent = "";
    elements.searchMeta.hidden = true;
  }
}

function renderAvailableJobs() {
  updateCounts();

  if (state.isLoadingJobs) {
    elements.jobsContainer.replaceChildren(createStateBox("Loading available opportunities..."));
    return;
  }

  if (state.availableJobs.length === 0) {
    const emptyText = state.searchQuery.trim()
      ? "No matching opportunities found. Try a different title, company, or location."
      : "No internship opportunities are currently available.";
    elements.jobsContainer.replaceChildren(createStateBox(emptyText));
    return;
  }

  const savedIds = new Set(state.savedJobs.map((job) => job.id));
  const list = document.createElement("ul");
  list.id = "jobs";
  list.className = "job-list";

  for (const job of state.availableJobs) {
    const isSaved = savedIds.has(job.id);
    const isPending = state.pendingIds.has(job.id);

    const button = document.createElement("button");
    button.type = "button";
    button.className = isSaved ? "btn btn-saved" : "btn btn-save";
    button.disabled = isSaved || isPending;

    if (isPending) {
      button.textContent = isSaved ? "Removing..." : "Saving...";
    } else if (isSaved) {
      button.textContent = "Saved";
    } else {
      button.textContent = "Save";
      button.addEventListener("click", () => handleSaveJob(job));
    }

    list.append(createJobCard(job, button));
  }

  elements.jobsContainer.replaceChildren(list);
}

function renderSavedJobs() {
  updateCounts();

  if (state.isLoadingSaved) {
    elements.savedContainer.replaceChildren(createStateBox("Loading saved jobs..."));
    return;
  }

  if (state.savedJobs.length === 0) {
    elements.savedContainer.replaceChildren(
      createStateBox(
        "No saved jobs yet. Explore opportunities and save the ones you like!",
        true
      )
    );
    return;
  }

  const list = document.createElement("ul");
  list.id = "saved-jobs";
  list.className = "job-list";

  for (const job of state.savedJobs) {
    const isPending = state.pendingIds.has(job.id);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-remove";
    button.disabled = isPending;
    button.textContent = isPending ? "Removing..." : "Remove";
    button.addEventListener("click", () => handleRemoveJob(job.id));

    list.append(createJobCard(job, button));
  }

  elements.savedContainer.replaceChildren(list);
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const errorMessage = data && typeof data.error === "string"
      ? data.error
      : `Request failed with status ${res.status}`;
    throw new Error(errorMessage);
  }
  return data;
}

async function loadAvailableJobs(query = "") {
  const seq = ++state.searchSequence;
  state.searchQuery = query;
  state.isLoadingJobs = state.availableJobs.length === 0;
  if (state.isLoadingJobs) {
    renderAvailableJobs();
  }

  try {
    const jobs = await fetchJson(`/api/jobs?q=${encodeURIComponent(query)}`);
    if (seq !== state.searchSequence) {
      return;
    }
    state.availableJobs = Array.isArray(jobs) ? jobs : [];
    if (!query.trim()) {
      state.totalAvailableJobs = state.availableJobs.length;
    }
    state.isLoadingJobs = false;
    renderAvailableJobs();
  } catch (err) {
    if (seq !== state.searchSequence) {
      return;
    }
    state.isLoadingJobs = false;
    renderAvailableJobs();
    showError(err.message || "Unable to load available jobs.");
  }
}

async function loadSavedJobs() {
  state.isLoadingSaved = true;
  renderSavedJobs();

  try {
    const saved = await fetchJson("/api/saved");
    state.savedJobs = Array.isArray(saved) ? saved : [];
    state.isLoadingSaved = false;
    renderSavedJobs();
    renderAvailableJobs();
  } catch (err) {
    state.isLoadingSaved = false;
    renderSavedJobs();
    showError(err.message || "Unable to load saved jobs.");
  }
}

async function handleSaveJob(job) {
  if (state.pendingIds.has(job.id)) {
    return;
  }
  clearError();
  state.pendingIds.add(job.id);
  renderAvailableJobs();

  try {
    await fetchJson("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: job.id }),
    });
    if (!state.savedJobs.some((item) => item.id === job.id)) {
      state.savedJobs = [...state.savedJobs, job];
    }
  } catch (err) {
    showError(err.message || "Unable to save job.");
  } finally {
    state.pendingIds.delete(job.id);
    renderSavedJobs();
    renderAvailableJobs();
  }
}

async function handleRemoveJob(jobId) {
  if (state.pendingIds.has(jobId)) {
    return;
  }
  clearError();
  state.pendingIds.add(jobId);
  renderSavedJobs();
  renderAvailableJobs();

  try {
    await fetchJson(`/api/saved/${encodeURIComponent(jobId)}`, {
      method: "DELETE",
    });
    state.savedJobs = state.savedJobs.filter((item) => item.id !== jobId);
  } catch (err) {
    showError(err.message || "Unable to remove saved job.");
  } finally {
    state.pendingIds.delete(jobId);
    renderSavedJobs();
    renderAvailableJobs();
  }
}

function setupEventListeners() {
  let searchTimer = null;

  elements.searchInput.addEventListener("input", () => {
    const query = elements.searchInput.value;
    elements.searchClear.hidden = query.length === 0;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      loadAvailableJobs(query);
    }, 150);
  });

  elements.searchClear.addEventListener("click", () => {
    clearTimeout(searchTimer);
    elements.searchInput.value = "";
    elements.searchClear.hidden = true;
    loadAvailableJobs("");
    elements.searchInput.focus();
  });

  elements.errorDismiss.addEventListener("click", clearError);
}

async function init() {
  setupEventListeners();
  await Promise.all([loadAvailableJobs(""), loadSavedJobs()]);
}

init();
