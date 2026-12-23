import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

const baseCommit = "54d4ac6de3a628ad2c5071e6478ab133d223a8d4";
// This allowlist describes the September CRM-only overlay, not subsequent ERP releases.
const overlayCommit = "6774d170e7379eb89ded0312e9adcae2804ca6cc";
const exactAllowedPaths = new Set([
  "docs/superpowers/plans/2026-09-29-production-snapshot-crm-overlay.md",
  "docs/superpowers/specs/2026-09-29-production-snapshot-crm-overlay-design.md",
  "docs/CRM_FOLLOWUPS.md",
  "supabase/migrations/202609290002_crm_followups_phase1_phase2.sql",
  "supabase/migrations/202609290003_crm_whatsapp_private_storage.sql",
]);
const allowedPrefixes = ["app/admin/crm/", "components/crm/", "lib/crm/", "tests/crm-"];

function gitLines(args: string[]) {
  return execFileSync("git", args, { encoding: "utf8" })
    .split(/\r?\n/)
    .map((line) => line.trim().replaceAll("\\", "/"))
    .filter(Boolean);
}

function localChanges() {
  return [
    ...gitLines(["diff", "--name-only", "--cached"]),
    ...gitLines(["diff", "--name-only"]),
    ...gitLines(["ls-files", "--others", "--exclude-standard"]),
  ];
}

function checkOverlay(paths: string[]) {
  const rejected = paths.filter((file) =>
    !exactAllowedPaths.has(file) && !allowedPrefixes.some((prefix) => file.startsWith(prefix)),
  );
  assert.deepEqual(rejected, [], `Non-CRM paths are forbidden:\n${rejected.join("\n")}`);

  assertNoSensitiveFiles(paths);
}

function assertNoSensitiveFiles(paths: string[]) {
  const sensitive = paths.filter((file) =>
    /(^|\/)(\.env($|\.)|\.offline-test\/|\.local-sen-data\/|supabase\/\.temp\/)/i.test(file)
    || /(^|\/)(customers?|conversations?)[^/]*\.csv$/i.test(file),
  );
  assert.deepEqual(sensitive, [], `Sensitive or customer-data files are forbidden:\n${sensitive.join("\n")}`);
}

test("changed paths stay inside the CRM production allowlist", () => {
  const paths = gitLines(["diff", "--no-renames", "--name-only", `${baseCommit}...${overlayCommit}`]);
  assert.ok(paths.includes("tests/crm-production-overlay-boundary.test.mts"));
  checkOverlay(paths);
  const branch = process.env.GITHUB_HEAD_REF || gitLines(["branch", "--show-current"])[0];
  if (branch === "release/whatsapp-messenger-crm") {
    checkOverlay([...gitLines(["diff", "--no-renames", "--name-only", `${baseCommit}...HEAD`]), ...localChanges()]);
  }
});

test("the current checkout must not introduce secrets or customer exports", () => {
  const tracked = gitLines(["ls-files"]).filter((file) => file !== ".env.example");
  assertNoSensitiveFiles([...tracked, ...localChanges()]);
  assert.throws(() => checkOverlay(["app/admin/sales/actions.ts"]), /Non-CRM/);
  assert.throws(() => checkOverlay(["lib/crm/customers.csv"]), /Sensitive/);
});
