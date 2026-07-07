/* eslint-disable @typescript-eslint/no-require-imports -- CJS preload runs before ESM exists */
// Test preload: map the "server-only" guard package to an empty module so
// server-side libs can be exercised under plain Node (tsx) without the
// react-server condition — which @react-pdf's reconciler can't run under.
const Module = require("module");
const path = require("path");
const orig = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request === "server-only") return path.join(__dirname, "_empty.cjs");
  return orig.call(this, request, ...args);
};
