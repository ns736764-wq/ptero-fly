import { expect, it } from "vitest";
import { computeBackupProgress, detectScheduledBackup, summarizeBackups } from "./backup-progress";
import type { ProviderItem, ScheduleItem } from "./workspace-views";

const schedules: ScheduleItem[] = [
  {
    attributes: {
      id: 7,
      name: "Nightly World Save",
      is_active: true,
      last_run_at: "2026-12-07T02:00:00Z",
      cron: { minute: "0", hour: "2", day_of_month: "*", month: "*", day_of_week: "*" },
      relationships: {
        tasks: {
          data: [{ attributes: { id: 1, sequence_id: 1, action: "backup", payload: "", time_offset: 0, continue_on_failure: false } }],
        },
      },
    },
  },
];

it("detects scheduled backups by schedule run window, name, or default Pterodactyl pattern", () => {
  const byTime: ProviderItem = {
    attributes: { name: "Snapshot #4", created_at: "2026-12-07T02:01:30Z", completed_at: "2026-12-07T02:03:00Z", is_successful: true },
  };
  const byPattern: ProviderItem = {
    attributes: { name: "Backup at 2026-12-05 03:00:00", completed_at: "2026-12-05T03:02:00Z", is_successful: true },
  };
  const manual: ProviderItem = {
    attributes: { name: "Pre-upgrade checkpoint", created_at: "2026-12-07T10:00:00Z", completed_at: "2026-12-07T10:02:00Z", is_successful: true },
  };

  expect(detectScheduledBackup(byTime, schedules)).toEqual({ isScheduled: true, scheduleName: "Nightly World Save" });
  expect(detectScheduledBackup(byPattern, schedules).isScheduled).toBe(true);
  expect(detectScheduledBackup(manual, schedules)).toEqual({ isScheduled: false });
});

it("computes completed, failed, and active backup percentages cleanly", () => {
  const done: ProviderItem = {
    attributes: { name: "Done", completed_at: "2026-12-07T01:00:00Z", is_successful: true, bytes: 1000 },
  };
  const failed: ProviderItem = {
    attributes: { name: "Failed", completed_at: "2026-12-07T01:00:00Z", is_successful: false },
  };
  const runningBytes: ProviderItem = {
    attributes: { name: "Active", created_at: "2026-12-07T05:00:00Z", completed_at: null, bytes: 500 },
  };

  expect(computeBackupProgress(done, 0, 1000).percent).toBe(100);
  expect(computeBackupProgress(failed, 0, 1000).percent).toBe(0);
  expect(computeBackupProgress(runningBytes, Date.parse("2026-12-07T05:00:10Z"), 100 * 1024 * 1024).percent).toBeGreaterThanOrEqual(5);

  const summary = summarizeBackups([runningBytes, done], schedules, Date.parse("2026-12-07T05:00:15Z"), 2 * 1024 * 1024 * 1024, 5);
  expect(summary.totalCount).toBe(2);
  expect(summary.inProgressCount).toBe(1);
  expect(summary.quotaPercent).toBe(40);
});
