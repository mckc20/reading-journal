import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { isUnreadReleaseNote, parseChangelogMarkdown } from "../src/lib/changelog";

const changelogMarkdown = readFileSync(
  resolve(process.cwd(), "src/content/changelog.md"),
  "utf8",
);

test("parses the changelog archive in reverse chronological order", () => {
  const entries = parseChangelogMarkdown(changelogMarkdown);

  assert.equal(entries[0].version, "2026-10-18-wrap-ups-and-library-updates-journal-refresh-goals-plans-insights-account");
  assert.equal(entries[0].title, "Monthly wrap-ups and a refreshed library");
  assert.equal(entries[0].summary, "Explore the updated Insights, switch to a calendar in Reading History, and open your profile, messages, and settings from the Account panel.");
  assert.equal(entries[0].highlights.length, 16);
  assert.equal(entries[0].highlights[0].title, "Set reading goals and plans");
  assert.match(entries[0].highlights[0].description, /current and recent commitments on Home/);
  assert.equal(entries[0].highlights[2].title, "Your reading, remembered");
  assert.match(entries[0].highlights[2].description, /Saved wrap-ups keep the details recorded/);
  assert.equal(entries[0].highlights[5].title, "Personalized book discovery");
  assert.equal(entries[0].highlights[10].title, "Find and organize journal entries");
  assert.equal(entries[0].highlights[15].title, "A calendar for your reading history");
  assert.equal(entries[entries.length - 1].version, "2026-04-21-usual-time-metrics");
});

test("keeps unread state tied to the latest release note only", () => {
  const entries = parseChangelogMarkdown(changelogMarkdown);
  const latest = entries[0];

  assert.equal(isUnreadReleaseNote(latest.version, latest.version), false);
  assert.equal(isUnreadReleaseNote("older-version", latest.version), true);
  assert.equal(isUnreadReleaseNote("2026-10-18-wrap-ups-and-library-updates-journal-refresh-goals-plans", latest.version), true);
  assert.equal(isUnreadReleaseNote("2026-10-18-wrap-ups-and-library-updates-journal-refresh", latest.version), true);
  assert.equal(isUnreadReleaseNote("2026-10-18-wrap-ups-and-library-updates", latest.version), true);
  assert.equal(isUnreadReleaseNote("2026-10-03-discover-wishlist-library-management", latest.version), true);
});
