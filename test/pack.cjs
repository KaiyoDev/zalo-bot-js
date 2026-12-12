// Guards the published file list. `smoke` resolves through the package name,
// which bypasses "files", so a broken "files" field publishes an empty package
// while every other check stays green.
const { execFileSync } = require("node:child_process");
const { readdirSync } = require("node:fs");
const { join } = require("node:path");

function listTypeScriptSources(dir) {
  const found = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...listTypeScriptSources(full));
    } else if (entry.name.endsWith(".ts")) {
      found.push(full);
    }
  }

  return found;
}

function packFileList() {
  const raw = execFileSync("npm pack --dry-run --json", {
    encoding: "utf8",
    shell: true,
    timeout: 120_000,
  });
  const parsed = JSON.parse(raw);
  const entry = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!entry || !Array.isArray(entry.files)) {
    throw new Error("npm pack --json did not report a file list");
  }

  return entry.files.map((file) => file.path);
}

const paths = packFileList();

const required = ["dist/index.js", "dist/index.d.ts", "package.json"];
const missing = required.filter((path) => !paths.includes(path));
if (missing.length > 0) {
  throw new Error(`Publish list is missing: ${missing.join(", ")}`);
}

const leaked = paths.filter(
  (path) =>
    path.startsWith("test/") ||
    path.startsWith("dist-test/") ||
    path.startsWith(".tmp/") ||
    path.startsWith("src/"),
);
if (leaked.length > 0) {
  throw new Error(`Publish list leaked non-library paths: ${leaked.slice(0, 5).join(", ")}`);
}

// Every source file emits exactly one .js and one .d.ts, so the expected
// library file count follows the source tree instead of a magic number that
// goes red the moment someone adds a file.
const sources = listTypeScriptSources("src");
const expectedLibraryFiles = sources.length * 2;
const libraryFiles = paths.filter((path) => path.startsWith("dist/"));

if (libraryFiles.length !== expectedLibraryFiles) {
  throw new Error(
    `Expected ${expectedLibraryFiles} published library files (${sources.length} sources x2), got ${libraryFiles.length}`,
  );
}

console.log(`pack ok (${paths.length} files, ${libraryFiles.length} library files)`);
