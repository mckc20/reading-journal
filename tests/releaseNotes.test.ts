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

  assert.deepEqual(entries.slice(0, 7).map(({ version }) => version), [
    "2026-12-11-interactive-insights",
    "2026-12-11-account-panel",
    "2026-12-11-favorite-stats",
    "2026-12-11-reading-history-calendar",
    "2026-12-11-messages-search",
    "2026-12-11-account-preferences-and-settings",
    "2026-12-11-sliding-wrap-ups",
  ]);
  assert.equal(entries[0].title, "Interactive Insights");

  const previous = entries[7];
  assert.equal(previous.version, "2026-10-18-wrap-ups-and-library-updates-journal-refresh-goals-plans");
  assert.equal(previous.title, "Monthly wrap-ups and a refreshed library");
  assert.equal(previous.summary, "Set reading goals and plans, revisit your reading with saved monthly wrap-ups, and explore the latest Discover, Wishlist, and library improvements.");
  assert.equal(previous.highlights.length, 13);
  assert.equal(previous.highlights[0].title, "Set reading goals and plans");
  assert.match(previous.highlights[0].description, /current and recent commitments on Home/);
  assert.equal(previous.highlights[2].title, "Your reading, remembered");
  assert.match(previous.highlights[2].description, /Saved wrap-ups keep the details recorded/);
  assert.equal(previous.highlights[5].title, "Personalized book discovery");
  assert.equal(previous.highlights[10].title, "Find and organize journal entries");
  assert.equal(entries[entries.length - 1].version, "2026-04-21-usual-time-metrics");
});

test("keeps unread state tied to the latest release note only", () => {
  const entries = parseChangelogMarkdown(changelogMarkdown);
  const latest = entries[0];

  assert.equal(isUnreadReleaseNote(latest.version, latest.version), false);
  assert.equal(isUnreadReleaseNote("older-version", latest.version), true);
  assert.equal(isUnreadReleaseNote(entries[7].version, latest.version), true);
  assert.equal(isUnreadReleaseNote("2026-10-18-wrap-ups-and-library-updates-journal-refresh", latest.version), true);
  assert.equal(isUnreadReleaseNote("2026-10-18-wrap-ups-and-library-updates", latest.version), true);
  assert.equal(isUnreadReleaseNote("2026-10-03-discover-wishlist-library-management", latest.version), true);
});
