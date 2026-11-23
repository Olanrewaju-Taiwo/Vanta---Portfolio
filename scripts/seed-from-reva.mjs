#!/usr/bin/env node
/**
 * Seed Vanta scouter from Reva JSONL exports via ConvexHttpClient.
 * No command-line length limits — data goes via HTTP POST body.
 *
 * Usage:  node scripts/seed-from-reva.mjs
 */
import { readFileSync, existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, "reva-data");
const CONVEX_URL = "https://bold-crow-754.eu-west-1.convex.cloud";

const client = new ConvexHttpClient(CONVEX_URL);

function loadJsonl(tableName) {
  const path = join(dataDir, tableName, "documents.jsonl");
  if (!existsSync(path)) return null;
  const raw = readFileSync(path, "utf8").trim();
  if (!raw) return null;
  return raw.split("\n").map((line) => JSON.parse(line));
}

async function runBatched(fnRef, argName, records, batchSize = 50) {
  let total = 0;
  const batches = Math.ceil(records.length / batchSize);
  for (let i = 0; i < records.length; i += batchSize) {
    const batch = records.slice(i, i + batchSize);
    const batchNum = Math.floor(i / batchSize) + 1;
    try {
      const count = await client.mutation(fnRef, { [argName]: batch });
      total += count || 0;
      process.stdout.write(`  batch ${batchNum}/${batches}: +${count || 0} (total: ${total})\n`);
    } catch (err) {
      const msg = (err.message || "").slice(0, 300);
      process.stderr.write(`  batch ${batchNum}/${batches} FAILED: ${msg}\n`);
    }
  }
  return total;
}

// Load all tables
const sources = loadJsonl("sourceRegistry");
const articles = loadJsonl("scrapedItems");
const findings = loadJsonl("scoutFindings");
const initiatives = loadJsonl("initiatives");

if (!sources && !articles && !findings && !initiatives) {
  console.error("No Reva data at scripts/reva-data/. Export first.");
  process.exit(1);
}

console.log("=== Seeding Vanta from Reva Intelligence ===\n");
if (sources) console.log(`  Sources:      ${sources.length}`);
if (articles) console.log(`  Articles:     ${articles.length}`);
if (findings) console.log(`  Findings:     ${findings.length}`);
if (initiatives) console.log(`  Initiatives:  ${initiatives.length}`);
console.log();

const results = {};

if (sources?.length) {
  console.log("[1/4] Importing sources...");
  results.sources = await runBatched(anyApi.scouter.seedSourcesFromReva, "sources", sources);
  console.log(`  => ${results.sources} sources imported\n`);
}

if (articles?.length) {
  console.log("[2/4] Importing articles...");
  results.articles = await runBatched(anyApi.scouter.seedArticlesFromReva, "articles", articles, 50);
  console.log(`  => ${results.articles} articles imported\n`);
}

if (findings?.length) {
  console.log("[3/4] Importing scout findings as ideas...");
  results.findings = await runBatched(anyApi.scouter.seedFindingsFromReva, "findings", findings);
  console.log(`  => ${results.findings} findings imported\n`);
}

if (initiatives?.length) {
  console.log("[4/4] Importing assessed initiatives...");
  results.initiatives = await runBatched(anyApi.scouter.seedIdeasFromReva, "initiatives", initiatives);
  console.log(`  => ${results.initiatives} initiatives imported\n`);
}

console.log("=== SEED COMPLETE ===");
console.log(JSON.stringify(results, null, 2));
