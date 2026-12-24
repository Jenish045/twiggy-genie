/* eslint-disable @typescript-eslint/no-require-imports -- Node's CJS resolver shim runs only for the offline test adapter. */
const Module = require("node:module");
const path = require("node:path");
const originalResolveFilename = Module._resolveFilename;
const serverOnlyMarker = path.resolve(__dirname, "../node_modules/next/dist/compiled/server-only/empty.js");

Module._resolveFilename = function resolveFilename(request, parent, isMain, options) {
  if (request === "server-only") return serverOnlyMarker;
  return originalResolveFilename.call(this, request, parent, isMain, options);
};
