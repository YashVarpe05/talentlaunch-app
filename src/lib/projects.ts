// Pre-built portfolio project templates (2-3 per track). Real, minimal,
// working code — research-backed choice: templates ship reliably, AI
// personalizes the README. Client-safe (no server-only imports).
// The resume match report recommends these when a JD asks for skills the
// candidate's projects don't demonstrate (src/lib/project-gap.ts).

import type { Category } from "./ai";

export type ProjectTemplate = {
  id: string;
  category: Category;
  name: string; // repo name
  title: string;
  description: string;
  skills: string[];
  files: { path: string; content: string }[];
};

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  // ── DSA ─────────────────────────────────────────────────────────────
  {
    id: "algorithm-visualizer",
    category: "dsa",
    name: "algorithm-visualizer",
    title: "Interactive Algorithm Visualizer",
    description: "Browser-based visualizer for sorting algorithms with step-by-step animation and complexity notes.",
    skills: ["JavaScript", "Data Structures", "Algorithms", "HTML", "CSS"],
    files: [
      {
        path: "index.html",
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Algorithm Visualizer</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <h1>Algorithm Visualizer</h1>
  <div class="controls">
    <select id="algo">
      <option value="bubble">Bubble Sort</option>
      <option value="insertion">Insertion Sort</option>
      <option value="selection">Selection Sort</option>
    </select>
    <button id="shuffle">Shuffle</button>
    <button id="run">Run</button>
  </div>
  <div id="bars"></div>
  <p id="stats"></p>
  <script src="visualizer.js"></script>
</body>
</html>
`,
      },
      {
        path: "visualizer.js",
        content: `const N = 40;
let arr = [];
const bars = document.getElementById("bars");
const stats = document.getElementById("stats");

function shuffle() {
  arr = Array.from({ length: N }, () => Math.floor(Math.random() * 95) + 5);
  render([]);
  stats.textContent = "";
}

function render(active) {
  bars.innerHTML = "";
  arr.forEach((v, i) => {
    const b = document.createElement("div");
    b.className = "bar" + (active.includes(i) ? " active" : "");
    b.style.height = v * 3 + "px";
    bars.appendChild(b);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const algorithms = {
  async bubble() {
    let comparisons = 0;
    for (let i = 0; i < arr.length; i++)
      for (let j = 0; j < arr.length - i - 1; j++) {
        comparisons++;
        if (arr[j] > arr[j + 1]) [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
        render([j, j + 1]);
        await sleep(12);
      }
    return comparisons; // O(n^2)
  },
  async insertion() {
    let comparisons = 0;
    for (let i = 1; i < arr.length; i++) {
      const key = arr[i];
      let j = i - 1;
      while (j >= 0 && arr[j] > key) {
        comparisons++;
        arr[j + 1] = arr[j];
        j--;
        render([j + 1, i]);
        await sleep(12);
      }
      arr[j + 1] = key;
    }
    return comparisons; // O(n^2), O(n) best case
  },
  async selection() {
    let comparisons = 0;
    for (let i = 0; i < arr.length; i++) {
      let min = i;
      for (let j = i + 1; j < arr.length; j++) {
        comparisons++;
        if (arr[j] < arr[min]) min = j;
        render([min, j]);
        await sleep(6);
      }
      [arr[i], arr[min]] = [arr[min], arr[i]];
    }
    return comparisons; // O(n^2), fewest swaps
  },
};

document.getElementById("shuffle").onclick = shuffle;
document.getElementById("run").onclick = async () => {
  const name = document.getElementById("algo").value;
  const comparisons = await algorithms[name]();
  render([]);
  stats.textContent = name + " sort finished — " + comparisons + " comparisons.";
};

shuffle();
`,
      },
      {
        path: "style.css",
        content: `body { font-family: system-ui, sans-serif; background: #0e1117; color: #e6edf3; text-align: center; }
.controls { margin: 16px 0; display: flex; gap: 8px; justify-content: center; }
button, select { padding: 8px 14px; border-radius: 8px; border: 1px solid #30363d; background: #161b22; color: inherit; cursor: pointer; }
#bars { display: flex; align-items: flex-end; justify-content: center; gap: 3px; height: 320px; }
.bar { width: 12px; background: #58a6ff; border-radius: 3px 3px 0 0; }
.bar.active { background: #f78166; }
`,
      },
    ],
  },
  {
    id: "dsa-patterns",
    category: "dsa",
    name: "dsa-patterns-library",
    title: "DSA Patterns Library",
    description: "Clean Python implementations of the core interview patterns — two pointers, sliding window, BFS/DFS, heaps — with unit tests.",
    skills: ["Python", "Data Structures", "Algorithms"],
    files: [
      {
        path: "patterns/two_pointers.py",
        content: `"""Two-pointer patterns."""


def pair_with_target(nums: list[int], target: int) -> tuple[int, int] | None:
    """Return indices of a pair summing to target in a SORTED list. O(n)."""
    lo, hi = 0, len(nums) - 1
    while lo < hi:
        s = nums[lo] + nums[hi]
        if s == target:
            return lo, hi
        if s < target:
            lo += 1
        else:
            hi -= 1
    return None


def remove_duplicates(nums: list[int]) -> int:
    """In-place dedupe of a sorted list; returns new length. O(n)."""
    write = 0
    for read in range(len(nums)):
        if read == 0 or nums[read] != nums[write - 1]:
            nums[write] = nums[read]
            write += 1
    return write
`,
      },
      {
        path: "patterns/sliding_window.py",
        content: `"""Sliding-window patterns."""


def max_sum_subarray(nums: list[int], k: int) -> int:
    """Max sum of any contiguous window of size k. O(n)."""
    window = sum(nums[:k])
    best = window
    for i in range(k, len(nums)):
        window += nums[i] - nums[i - k]
        best = max(best, window)
    return best


def longest_substring_k_distinct(s: str, k: int) -> int:
    """Longest substring with at most k distinct chars. O(n)."""
    counts: dict[str, int] = {}
    left = best = 0
    for right, ch in enumerate(s):
        counts[ch] = counts.get(ch, 0) + 1
        while len(counts) > k:
            counts[s[left]] -= 1
            if counts[s[left]] == 0:
                del counts[s[left]]
            left += 1
        best = max(best, right - left + 1)
    return best
`,
      },
      {
        path: "patterns/graph_traversal.py",
        content: `"""BFS / DFS patterns."""
from collections import deque


def bfs_shortest_path(graph: dict, start, goal) -> list | None:
    """Unweighted shortest path via BFS. O(V + E)."""
    queue = deque([[start]])
    seen = {start}
    while queue:
        path = queue.popleft()
        node = path[-1]
        if node == goal:
            return path
        for nxt in graph.get(node, []):
            if nxt not in seen:
                seen.add(nxt)
                queue.append(path + [nxt])
    return None


def count_islands(grid: list[list[int]]) -> int:
    """Number of connected 1-regions via iterative DFS. O(rows*cols)."""
    if not grid:
        return 0
    rows, cols = len(grid), len(grid[0])
    seen = set()
    islands = 0
    for r in range(rows):
        for c in range(cols):
            if grid[r][c] == 1 and (r, c) not in seen:
                islands += 1
                stack = [(r, c)]
                while stack:
                    y, x = stack.pop()
                    if 0 <= y < rows and 0 <= x < cols and grid[y][x] == 1 and (y, x) not in seen:
                        seen.add((y, x))
                        stack.extend([(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)])
    return islands
`,
      },
      {
        path: "tests/test_patterns.py",
        content: `from patterns.two_pointers import pair_with_target, remove_duplicates
from patterns.sliding_window import max_sum_subarray, longest_substring_k_distinct
from patterns.graph_traversal import bfs_shortest_path, count_islands


def test_pair_with_target():
    assert pair_with_target([1, 2, 4, 6, 10], 8) == (1, 3)
    assert pair_with_target([1, 2, 3], 100) is None


def test_remove_duplicates():
    nums = [1, 1, 2, 3, 3, 3]
    assert remove_duplicates(nums) == 3


def test_max_sum_subarray():
    assert max_sum_subarray([2, 1, 5, 1, 3, 2], 3) == 9


def test_longest_substring_k_distinct():
    assert longest_substring_k_distinct("araaci", 2) == 4


def test_bfs_shortest_path():
    g = {"a": ["b", "c"], "b": ["d"], "c": ["d"], "d": []}
    assert bfs_shortest_path(g, "a", "d") == ["a", "b", "d"]


def test_count_islands():
    assert count_islands([[1, 1, 0], [0, 1, 0], [0, 0, 1]]) == 2
`,
      },
      {
        path: "requirements.txt",
        content: `pytest>=8.0
`,
      },
    ],
  },

  // ── Web Dev ─────────────────────────────────────────────────────────
  {
    id: "job-application-tracker",
    category: "web_dev",
    name: "job-application-tracker",
    title: "Job Application Tracker (React)",
    description:
      "React + Vite app to track job applications across status columns — components, hooks, derived state and localStorage persistence.",
    skills: ["React", "JavaScript", "HTML", "CSS"],
    files: [
      {
        path: "package.json",
        content: `{
  "name": "job-application-tracker",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.0",
    "vite": "^6.0.0"
  }
}
`,
      },
      {
        path: "vite.config.js",
        content: `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
});
`,
      },
      {
        path: "index.html",
        content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Job Application Tracker</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`,
      },
      {
        path: "src/main.jsx",
        content: `import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
`,
      },
      {
        path: "src/App.jsx",
        content: `import { useEffect, useMemo, useState } from "react";
import ApplicationForm from "./components/ApplicationForm.jsx";
import StatusColumn from "./components/StatusColumn.jsx";

export const STATUSES = ["Saved", "Applied", "Interviewing", "Offer", "Rejected"];
const STORAGE_KEY = "job-applications";

export default function App() {
  const [applications, setApplications] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(applications));
  }, [applications]);

  const byStatus = useMemo(() => {
    const groups = Object.fromEntries(STATUSES.map((s) => [s, []]));
    for (const app of applications) groups[app.status].push(app);
    return groups;
  }, [applications]);

  function addApplication({ company, role }) {
    setApplications((apps) => [
      { id: crypto.randomUUID(), company, role, status: "Saved", createdAt: Date.now() },
      ...apps,
    ]);
  }

  function moveApplication(id, status) {
    setApplications((apps) => apps.map((a) => (a.id === id ? { ...a, status } : a)));
  }

  function removeApplication(id) {
    setApplications((apps) => apps.filter((a) => a.id !== id));
  }

  return (
    <main className="app">
      <h1>Job Application Tracker</h1>
      <p className="subtitle">{applications.length} applications tracked</p>
      <ApplicationForm onAdd={addApplication} />
      <div className="board">
        {STATUSES.map((status) => (
          <StatusColumn
            key={status}
            status={status}
            applications={byStatus[status]}
            onMove={moveApplication}
            onRemove={removeApplication}
          />
        ))}
      </div>
    </main>
  );
}
`,
      },
      {
        path: "src/components/ApplicationForm.jsx",
        content: `import { useState } from "react";

export default function ApplicationForm({ onAdd }) {
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");

  function handleSubmit(e) {
    e.preventDefault();
    if (!company.trim() || !role.trim()) return;
    onAdd({ company: company.trim(), role: role.trim() });
    setCompany("");
    setRole("");
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <input
        value={company}
        onChange={(e) => setCompany(e.target.value)}
        placeholder="Company"
        aria-label="Company"
      />
      <input
        value={role}
        onChange={(e) => setRole(e.target.value)}
        placeholder="Role title"
        aria-label="Role title"
      />
      <button type="submit">Add</button>
    </form>
  );
}
`,
      },
      {
        path: "src/components/StatusColumn.jsx",
        content: `import { STATUSES } from "../App.jsx";

export default function StatusColumn({ status, applications, onMove, onRemove }) {
  return (
    <section className="column">
      <h2>
        {status} <span className="count">{applications.length}</span>
      </h2>
      {applications.map((app) => (
        <article key={app.id} className="card">
          <strong>{app.company}</strong>
          <span>{app.role}</span>
          <div className="actions">
            <select
              value={app.status}
              onChange={(e) => onMove(app.id, e.target.value)}
              aria-label="Move to status"
            >
              {STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <button onClick={() => onRemove(app.id)} aria-label="Remove">
              ✕
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}
`,
      },
      {
        path: "src/styles.css",
        content: `* { box-sizing: border-box; margin: 0; }

body {
  font-family: system-ui, sans-serif;
  background: #f4f5f7;
  color: #1a1a2e;
}

.app { max-width: 1100px; margin: 0 auto; padding: 24px; }
.subtitle { color: #666; margin: 4px 0 16px; }

.form { display: flex; gap: 8px; margin-bottom: 20px; }
.form input {
  flex: 1;
  padding: 10px 12px;
  border: 1px solid #ddd;
  border-radius: 8px;
}
.form button {
  padding: 10px 20px;
  border: 0;
  border-radius: 8px;
  background: #2563eb;
  color: #fff;
  cursor: pointer;
}

.board {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}
.column { background: #ebedf0; border-radius: 10px; padding: 10px; }
.column h2 { font-size: 14px; margin-bottom: 8px; }
.count { color: #888; font-weight: normal; }

.card {
  background: #fff;
  border-radius: 8px;
  padding: 10px;
  margin-bottom: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}
.card span { font-size: 13px; color: #555; }
.actions { display: flex; gap: 6px; margin-top: 6px; }
.actions select { flex: 1; font-size: 12px; }
.actions button { border: 0; background: none; cursor: pointer; color: #999; }
`,
      },
    ],
  },
  {
    id: "task-manager-api",
    category: "web_dev",
    name: "task-manager-api",
    title: "Task Manager REST API",
    description: "Express REST API with full CRUD, validation, filtering and tests — the classic backend portfolio piece done right.",
    skills: ["Node.js", "Express", "REST APIs", "JavaScript"],
    files: [
      {
        path: "src/app.js",
        content: `const express = require("express");
const tasks = require("./routes/tasks");

const app = express();
app.use(express.json());
app.use("/api/tasks", tasks);

app.get("/health", (_req, res) => res.json({ ok: true }));

module.exports = app;
`,
      },
      {
        path: "src/routes/tasks.js",
        content: `const { Router } = require("express");
const store = require("../store");

const router = Router();

router.get("/", (req, res) => {
  const { status } = req.query;
  let items = store.list();
  if (status) items = items.filter((t) => t.status === status);
  res.json(items);
});

router.post("/", (req, res) => {
  const { title } = req.body ?? {};
  if (!title || typeof title !== "string") {
    return res.status(400).json({ error: "title is required" });
  }
  res.status(201).json(store.create(title));
});

router.patch("/:id", (req, res) => {
  const updated = store.update(req.params.id, req.body ?? {});
  if (!updated) return res.status(404).json({ error: "not found" });
  res.json(updated);
});

router.delete("/:id", (req, res) => {
  if (!store.remove(req.params.id)) return res.status(404).json({ error: "not found" });
  res.status(204).end();
});

module.exports = router;
`,
      },
      {
        path: "src/store.js",
        content: `const crypto = require("crypto");

const tasks = new Map();

module.exports = {
  list: () => [...tasks.values()],
  create(title) {
    const task = { id: crypto.randomUUID(), title, status: "todo", createdAt: new Date().toISOString() };
    tasks.set(task.id, task);
    return task;
  },
  update(id, patch) {
    const task = tasks.get(id);
    if (!task) return null;
    const allowed = ["title", "status"];
    for (const key of allowed) if (key in patch) task[key] = patch[key];
    return task;
  },
  remove: (id) => tasks.delete(id),
  clear: () => tasks.clear(),
};
`,
      },
      {
        path: "src/server.js",
        content: `const app = require("./app");

const port = process.env.PORT || 3000;
app.listen(port, () => console.log("Task API listening on :" + port));
`,
      },
      {
        path: "test/tasks.test.js",
        content: `const test = require("node:test");
const assert = require("node:assert");
const app = require("../src/app");
const store = require("../src/store");

function request(method, path, body) {
  return new Promise((resolve) => {
    const server = app.listen(0, async () => {
      const res = await fetch("http://localhost:" + server.address().port + path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = res.status === 204 ? null : await res.json();
      server.close();
      resolve({ status: res.status, data });
    });
  });
}

test("create + list + update + delete", async () => {
  store.clear();
  const created = await request("POST", "/api/tasks", { title: "Ship it" });
  assert.strictEqual(created.status, 201);

  const list = await request("GET", "/api/tasks");
  assert.strictEqual(list.data.length, 1);

  const updated = await request("PATCH", "/api/tasks/" + created.data.id, { status: "done" });
  assert.strictEqual(updated.data.status, "done");

  const del = await request("DELETE", "/api/tasks/" + created.data.id);
  assert.strictEqual(del.status, 204);
});

test("validates title", async () => {
  const res = await request("POST", "/api/tasks", {});
  assert.strictEqual(res.status, 400);
});
`,
      },
      {
        path: "package.json",
        content: `{
  "name": "task-manager-api",
  "version": "1.0.0",
  "scripts": {
    "start": "node src/server.js",
    "test": "node --test"
  },
  "dependencies": {
    "express": "^4.19.0"
  }
}
`,
      },
    ],
  },
  {
    id: "link-shortener",
    category: "web_dev",
    name: "link-shortener",
    title: "Link Shortener Service",
    description: "URL shortener with Base62 codes, click analytics and zero dependencies — pure Node HTTP.",
    skills: ["Node.js", "JavaScript", "REST APIs", "System Design"],
    files: [
      {
        path: "server.js",
        content: `const http = require("http");
const { shorten, resolve, stats } = require("./shortener");

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (req.method === "POST" && url.pathname === "/api/shorten") {
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { target } = JSON.parse(body || "{}");
      const code = shorten(target);
      res.writeHead(201, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ code, shortUrl: "http://localhost:3000/" + code }));
    } catch (e) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: e.message }));
    }
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/stats/")) {
    const s = stats(url.pathname.split("/").pop());
    res.writeHead(s ? 200 : 404, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(s ?? { error: "not found" }));
  }

  if (req.method === "GET" && url.pathname.length > 1) {
    const target = resolve(url.pathname.slice(1));
    if (target) {
      res.writeHead(302, { Location: target });
      return res.end();
    }
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not found" }));
});

if (require.main === module) {
  server.listen(3000, () => console.log("Shortener on :3000"));
}
module.exports = server;
`,
      },
      {
        path: "shortener.js",
        content: `const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const links = new Map();
let counter = 1000;

function toBase62(n) {
  let out = "";
  while (n > 0) {
    out = ALPHABET[n % 62] + out;
    n = Math.floor(n / 62);
  }
  return out || "0";
}

function shorten(target) {
  try {
    new URL(target);
  } catch {
    throw new Error("invalid URL");
  }
  const code = toBase62(counter++);
  links.set(code, { target, clicks: 0, createdAt: new Date().toISOString() });
  return code;
}

function resolve(code) {
  const link = links.get(code);
  if (!link) return null;
  link.clicks++;
  return link.target;
}

function stats(code) {
  const link = links.get(code);
  return link ? { code, ...link } : null;
}

module.exports = { shorten, resolve, stats, toBase62 };
`,
      },
      {
        path: "test/shortener.test.js",
        content: `const test = require("node:test");
const assert = require("node:assert");
const { shorten, resolve, stats, toBase62 } = require("../shortener");

test("base62 encoding", () => {
  assert.strictEqual(toBase62(0), "0");
  assert.strictEqual(toBase62(61), "Z");
  assert.strictEqual(toBase62(62), "10");
});

test("shorten + resolve + stats", () => {
  const code = shorten("https://example.com/page");
  assert.strictEqual(resolve(code), "https://example.com/page");
  assert.strictEqual(stats(code).clicks, 1);
});

test("rejects invalid URLs", () => {
  assert.throws(() => shorten("not a url"));
});
`,
      },
      {
        path: "package.json",
        content: `{
  "name": "link-shortener",
  "version": "1.0.0",
  "scripts": {
    "start": "node server.js",
    "test": "node --test"
  }
}
`,
      },
    ],
  },

  // ── AI / ML ─────────────────────────────────────────────────────────
  {
    id: "resume-matcher-ai",
    category: "ai_ml",
    name: "resume-matcher-ai",
    title: "AI Resume–JD Matcher",
    description: "FastAPI service that scores a resume against a job description using TF-IDF + cosine similarity, with skill-gap analysis.",
    skills: ["Python", "NLP", "Machine Learning", "scikit-learn", "FastAPI"],
    files: [
      {
        path: "app.py",
        content: `from fastapi import FastAPI
from pydantic import BaseModel
from matcher import match

app = FastAPI(title="Resume Matcher API")


class MatchRequest(BaseModel):
    resume_text: str
    jd_text: str


@app.post("/match")
def match_endpoint(req: MatchRequest):
    return match(req.resume_text, req.jd_text)


@app.get("/health")
def health():
    return {"ok": True}
`,
      },
      {
        path: "matcher.py",
        content: `from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

SKILLS = [
    "python", "javascript", "react", "node.js", "fastapi", "flask", "django",
    "aws", "docker", "kubernetes", "sql", "postgresql", "mongodb", "redis",
    "machine learning", "deep learning", "nlp", "tensorflow", "pytorch",
    "scikit-learn", "pandas", "git", "ci/cd", "rest apis",
]


def extract_skills(text: str) -> set[str]:
    lower = text.lower()
    return {s for s in SKILLS if s in lower}


def match(resume_text: str, jd_text: str) -> dict:
    vec = TfidfVectorizer(stop_words="english", max_features=200)
    tfidf = vec.fit_transform([resume_text, jd_text])
    similarity = float(cosine_similarity(tfidf[0:1], tfidf[1:2])[0][0])

    resume_skills = extract_skills(resume_text)
    jd_skills = extract_skills(jd_text)
    matched = sorted(resume_skills & jd_skills)
    missing = sorted(jd_skills - resume_skills)
    skill_ratio = len(matched) / len(jd_skills) if jd_skills else 0.5

    score = round((similarity * 0.5 + skill_ratio * 0.5) * 100, 1)
    return {
        "score": score,
        "similarity": round(similarity, 3),
        "matched_skills": matched,
        "missing_skills": missing,
        "verdict": "strong" if score >= 75 else "good" if score >= 50 else "weak",
    }
`,
      },
      {
        path: "test_matcher.py",
        content: `from matcher import match, extract_skills


def test_extract_skills():
    assert "python" in extract_skills("I love Python and Docker")


def test_similar_texts_score_high():
    resume = "Python developer with FastAPI, Docker and PostgreSQL experience"
    jd = "Looking for a Python engineer familiar with FastAPI, Docker, PostgreSQL"
    result = match(resume, jd)
    assert result["score"] > 60
    assert "python" in result["matched_skills"]


def test_missing_skills_detected():
    result = match("Python developer", "Need Python and Kubernetes")
    assert "kubernetes" in result["missing_skills"]
`,
      },
      {
        path: "requirements.txt",
        content: `fastapi>=0.110
uvicorn>=0.29
scikit-learn>=1.4
pytest>=8.0
httpx>=0.27
`,
      },
    ],
  },
  {
    id: "sentiment-dashboard",
    category: "ai_ml",
    name: "sentiment-analysis-dashboard",
    title: "Sentiment Analysis Dashboard",
    description: "Streamlit dashboard that classifies review sentiment with a lexicon model and visualizes the distribution — no heavyweight deps.",
    skills: ["Python", "NLP", "Streamlit", "pandas", "Data Analysis"],
    files: [
      {
        path: "app.py",
        content: `import pandas as pd
import streamlit as st
from sentiment import analyze

st.set_page_config(page_title="Sentiment Dashboard", layout="wide")
st.title("Customer Review Sentiment")

uploaded = st.file_uploader("Upload a CSV with a 'review' column", type="csv")
sample = st.button("Use sample data")

if uploaded or sample:
    df = pd.read_csv(uploaded) if uploaded else pd.read_csv("sample_reviews.csv")
    df["sentiment"] = df["review"].astype(str).map(lambda r: analyze(r)["label"])
    df["score"] = df["review"].astype(str).map(lambda r: analyze(r)["score"])

    col1, col2 = st.columns(2)
    with col1:
        st.subheader("Distribution")
        st.bar_chart(df["sentiment"].value_counts())
    with col2:
        st.subheader("Most negative")
        st.dataframe(df.nsmallest(5, "score")[["review", "score"]])

    st.subheader("All reviews")
    st.dataframe(df)
`,
      },
      {
        path: "sentiment.py",
        content: `"""Lexicon-based sentiment scorer — transparent and dependency-light."""

POSITIVE = {"great", "good", "love", "excellent", "amazing", "fast", "helpful", "easy", "best", "happy"}
NEGATIVE = {"bad", "slow", "hate", "terrible", "awful", "broken", "worst", "bug", "difficult", "poor"}
NEGATORS = {"not", "never", "no"}


def analyze(text: str) -> dict:
    tokens = text.lower().replace(".", " ").replace(",", " ").split()
    score = 0
    for i, tok in enumerate(tokens):
        value = 1 if tok in POSITIVE else -1 if tok in NEGATIVE else 0
        if value and i > 0 and tokens[i - 1] in NEGATORS:
            value = -value
        score += value
    label = "positive" if score > 0 else "negative" if score < 0 else "neutral"
    return {"score": score, "label": label}
`,
      },
      {
        path: "sample_reviews.csv",
        content: `review
"The app is great and support was helpful"
"Terrible experience, checkout is broken"
"Fast delivery, love the quality"
"Not good — the update made it slow"
"Easy to use and the best in class"
"Awful UI and a bug on every page"
`,
      },
      {
        path: "test_sentiment.py",
        content: `from sentiment import analyze


def test_positive():
    assert analyze("This is great and I love it")["label"] == "positive"


def test_negative():
    assert analyze("Terrible, slow and broken")["label"] == "negative"


def test_negation_flips():
    assert analyze("not good")["label"] == "negative"
`,
      },
      {
        path: "requirements.txt",
        content: `streamlit>=1.33
pandas>=2.2
pytest>=8.0
`,
      },
    ],
  },
];

/** Rank templates for a track (optionally by JD skill overlap). Mechanical — no LLM. */
export function recommendProjects(category: Category, jdSkills?: string[]): ProjectTemplate[] {
  const pool = PROJECT_TEMPLATES.filter((t) => t.category === category);
  const rest = PROJECT_TEMPLATES.filter((t) => t.category !== category);
  const rank = (t: ProjectTemplate) => {
    if (!jdSkills?.length) return 0;
    const jd = new Set(jdSkills.map((s) => s.toLowerCase()));
    return t.skills.filter((s) => jd.has(s.toLowerCase())).length;
  };
  return [...pool.sort((a, b) => rank(b) - rank(a)), ...rest.sort((a, b) => rank(b) - rank(a))];
}

export function getTemplate(id: string): ProjectTemplate | undefined {
  return PROJECT_TEMPLATES.find((t) => t.id === id);
}
