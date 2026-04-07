import fs from "node:fs";
import path from "node:path";

function countSkippedFromSuites(suites) {
  let skipped = 0;
  for (const suite of suites ?? []) {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        if (test.status === "skipped") {
          skipped += 1;
        }
      }
    }
    skipped += countSkippedFromSuites(suite.suites ?? []);
  }
  return skipped;
}

function listSkippedTests(suites, parentTitles = []) {
  const results = [];
  for (const suite of suites ?? []) {
    const chain = suite.title ? [...parentTitles, suite.title] : parentTitles;
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        if (test.status === "skipped") {
          const label = [...chain, spec.title].filter(Boolean).join(" › ");
          results.push(label);
        }
      }
    }
    results.push(...listSkippedTests(suite.suites ?? [], chain));
  }
  return results;
}

const reportPathArg = process.argv[2] ?? "test-results/playwright-report.json";
const reportPath = path.resolve(process.cwd(), reportPathArg);

if (!fs.existsSync(reportPath)) {
  console.error(`Playwright JSON report not found: ${reportPath}`);
  process.exit(1);
}

const raw = fs.readFileSync(reportPath, "utf8");
const report = JSON.parse(raw);
const skippedFromStats = Number(report?.stats?.skipped ?? 0);
const skipped = skippedFromStats || countSkippedFromSuites(report?.suites ?? []);

if (skipped > 0) {
  console.error(`Strict E2E gate failed: ${skipped} skipped test(s) detected.`);
  const skippedTests = listSkippedTests(report?.suites ?? []);
  for (const testTitle of skippedTests) {
    console.error(`- ${testTitle}`);
  }
  process.exit(1);
}

console.log("Strict E2E gate passed: 0 skipped tests.");
