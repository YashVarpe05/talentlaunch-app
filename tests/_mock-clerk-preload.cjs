/* eslint-disable @typescript-eslint/no-require-imports -- CJS preload runs before ESM test modules load */
const Module = require("module");
const path = require("path");
const orig = Module._resolveFilename;

Module._resolveFilename = function (request, parent, isMain, options) {
  if (request === "@clerk/nextjs") {
    return path.join(__dirname, "_mock-clerk-client.tsx");
  }
  if (request === "@clerk/nextjs/server") {
    return path.join(__dirname, "_mock-clerk-server.ts");
  }
  return orig.call(this, request, parent, isMain, options);
};
