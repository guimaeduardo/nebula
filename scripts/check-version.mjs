import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const files = [
  { path: "package.json", type: "json" },
  { path: "apps/desktop/package.json", type: "json" },
  { path: "apps/desktop/src-tauri/tauri.conf.json", type: "json" },
  { path: "apps/desktop/src-tauri/Cargo.toml", type: "toml" },
];

function readVersion(file) {
  const fullPath = resolve(process.cwd(), file.path);
  if (!existsSync(fullPath)) return null;

  const content = readFileSync(fullPath, "utf8");
  if (file.type === "json") {
    return JSON.parse(content).version ?? null;
  }

  const pkgSection = content.split(/^\[/m).find((s) => s.startsWith("package]"));
  const match = pkgSection?.match(/^version\s*=\s*"([^"]+)"/m);
  return match ? match[1] : null;
}

const results = [];
for (const file of files) {
  const version = readVersion(file);
  if (version !== null) {
    results.push({ path: file.path, version });
  }
}

if (results.length === 0) {
  console.error("Nenhum manifesto encontrado.");
  process.exit(1);
}

const expected = results[0].version;
const mismatched = results.filter((r) => r.version !== expected);

for (const r of results) {
  const mark = r.version === expected ? "OK" : "DIFF";
  console.log(`[${mark}] ${r.path}: ${r.version}`);
}

if (mismatched.length > 0) {
  console.error("\nVersões divergentes detectadas. Alinhe todos os arquivos antes da release.");
  process.exit(1);
}

console.log(`\nTodas as versões estão alinhadas em ${expected}.`);
