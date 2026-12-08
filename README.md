# JobVault

JobVault is a lightweight, full-stack internship job board built with native Node.js and vanilla web technologies. It enables users to browse internship opportunities, search listings in real time, and persist saved jobs across browser refreshes and server restarts.

## Project Overview

JobVault extends a minimal Node.js job board starter into a two-panel SaaS-style dashboard (`Explore Opportunities` and `My Saved Jobs`) on a single page. Available internship listings are served from `jobs.json`, while saved job IDs are persisted to `data/saved.json` using native Node.js filesystem APIs without any external runtime dependencies.

## Features

- **Browse jobs:** View available internship opportunities with job title, company name, location, and monthly stipend formatted in Indian numbering (`en-IN`).
- **Search jobs:** Filter opportunities dynamically by title, company, or location via `GET /api/jobs?q=`.
- **Save jobs:** Save any valid internship from the Explore Opportunities section with immediate UI feedback and duplicate-click protection.
- **View saved jobs:** Inspect all saved opportunities in the dedicated My Saved Jobs panel on the same page.
- **Remove saved jobs:** Remove jobs from the saved list and automatically restore the corresponding Save button state.
- **Persistent JSON storage:** Saved job IDs are stored in `data/saved.json`, surviving page reloads and server restarts.
- **Duplicate prevention:** Saving an already-saved job ID does not create duplicate entries in storage or the UI.

## Technology Stack

- **Backend:** Node.js 20+, native `node:http` server, JavaScript ES modules, native `node:fs/promises`
- **Frontend:** HTML5, CSS3, Vanilla JavaScript, Fetch API, safe DOM manipulation (`createElement` / `textContent`)
- **Storage:** JSON file-based persistence (`jobs.json` and `data/saved.json`)
- **Testing:** Node.js built-in test runner (`node:test`) and `node:assert/strict`

## Project Structure

```text
job-board-starter/
├── data/
│   └── saved.json          # Persisted list of saved job IDs
├── lib/
│   ├── jobs.js             # Job loading, searching, and lookup helpers
│   └── saved-jobs.js       # Concurrency-safe saved job persistence helpers
├── public/
│   ├── index.html          # JobVault single-page dashboard HTML and styles
│   └── app.js              # Frontend state management, rendering, and Fetch API calls
├── test/
│   ├── jobs.test.js        # Unit tests for job loading, searching, and lookup
│   └── saved-jobs.test.js  # Unit and HTTP API tests for saved jobs functionality
├── jobs.json               # Source dataset of available internship listings
├── package.json            # Project metadata and npm scripts (zero dependencies)
├── server.js               # Native HTTP server and REST API routing
└── README.md               # Project documentation
```

## Installation and Setup

1. Ensure **Node.js 20 or newer** is installed (`node --version`).
2. Clone or extract the repository and navigate into the project directory.
3. No `npm install` step is required—the project uses only Node.js built-in modules.

## Running the Application

Start the server:

```bash
npm start
```

Then open in your browser:

```text
http://localhost:3000
```

## Running Tests

Run the full automated test suite (both unit tests and HTTP endpoint tests):

```bash
npm test
```

## API Documentation

In addition to the existing `GET /api/jobs?q=` endpoint for listing and searching jobs, JobVault exposes three Saved Jobs REST endpoints:

### 1. Save a Job

- **HTTP Method:** `POST`
- **URL:** `/api/saved`
- **Request Body:**

```json
{
  "jobId": "j1"
}
```

- **Success Response (`201 Created` for a newly saved job, `200 OK` if already saved):**

```json
{
  "message": "Job saved successfully",
  "job": {
    "id": "j1",
    "title": "Data Analyst Intern"
  },
  "alreadySaved": false
}
```

- **Error Cases:**
  - `400 Bad Request`: Missing body, malformed JSON, non-object payload, or missing/empty `jobId`.
  - `404 Not Found`: The specified `jobId` does not exist in `jobs.json`.
  - `500 Internal Server Error`: Unexpected storage read/write failure or corrupted storage JSON.

### 2. Retrieve Saved Jobs

- **HTTP Method:** `GET`
- **URL:** `/api/saved`
- **Request Body:** None
- **Success Response (`200 OK`):**

```json
[
  {
    "id": "j1",
    "title": "Data Analyst Intern",
    "company": "Brightlane Retail",
    "location": "Remote",
    "stipend": 12000
  }
]
```

Returns `[]` when no jobs have been saved or `data/saved.json` does not yet exist.

- **Error Cases:**
  - `500 Internal Server Error`: Unexpected storage failure or invalid storage JSON.

### 3. Remove a Saved Job

- **HTTP Method:** `DELETE`
- **URL:** `/api/saved/:jobId` (for example, `/api/saved/j1`)
- **Request Body:** None
- **Success Response (`200 OK`):**

```json
{
  "message": "Job removed from saved list",
  "jobId": "j1",
  "removed": true
}
```

If the `jobId` is not currently saved, the endpoint responds gracefully with `200 OK` and `"removed": false`.

- **Error Cases:**
  - `400 Bad Request`: Missing or blank `jobId` in the URL path.
  - `500 Internal Server Error`: Unexpected storage failure.

## Technical Decision

`data/saved.json` stores only an array of job IDs (`{ "savedJobIds": ["j1", "j4"] }`) rather than duplicating complete job objects:

1. **Single Source of Truth:** `jobs.json` remains the authoritative record for job titles, companies, locations, and stipends. Updating a listing in `jobs.json` automatically reflects in saved jobs without stale copies.
2. **Data Consistency & Minimal Footprint:** Storing IDs avoids redundant JSON data and eliminates synchronization mismatches between available and saved views.
3. **Resilient Concurrency:** Write operations are serialized per storage file and written atomically via temporary file rename, preventing concurrent save/remove requests from overwriting each other.

## Future Improvements

The following enhancements are out of scope for the current work sample and planned as future improvements:

- Database-backed persistence (e.g., PostgreSQL or SQLite) for multi-user scale.
- User authentication and per-user saved job lists.
- Advanced job filtering (by stipend range, location, or remote/onsite status).
- Pagination and sorting controls for larger job datasets.
- Containerization and cloud deployment configuration.

## Development & AI Assistance Note

Built on top of the provided `job-board-starter` repository while preserving the native Node.js architecture, `lib/jobs.js`, and existing tests. AI coding assistance was used to implement the `lib/saved-jobs.js` persistence layer, `/api/saved` routes in `server.js`, the JobVault dashboard UI in `public/index.html` and `public/app.js`, the automated test suite in `test/saved-jobs.test.js`, and this documentation; all behavior was verified via `npm test` and live HTTP/browser checks.
