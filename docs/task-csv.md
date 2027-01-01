# Spreadsheet editor

Open Tasks → Spreadsheet import / export. Choose Possibilities, Open tasks (all
three active lists), or All tasks (including read-only history), then Download CSV.
The UTF-8 CSV can be edited in Excel, Google Sheets, or a text editor. Save it as
CSV, not .xlsx, then select it under Edited CSV and Preview changes.

- Keep column labels and the ID and Version columns; reorder columns/rows freely
  but keep each row together. An omitted row has no effect. To add a new record,
  leave ID and Version blank and fill the relevant fields.
- Type DELETE in Action to archive a Possibility, cancel an open task, or stop
  its recurring series (all open occurrences). The action ignores other edits on
  that row. It never physically deletes a record or changes completed history.
- Clear editable cells to clear optional fields. Size accepts tiny/medium/large/ugh
  or blank. A changed task size uses the usual reward; an explicitly different
  Reward wins. New tasks default to the size reward when Reward is blank.
- Task planned dates use YYYY-MM-DD; due dates use explicit ISO timestamps with
  time zone offsets (e.g. 2027-01-02T08:00:00-05:00). Repeat is blank, daily,
  weekly, monthly:15, or every:2:days/weeks. Recurrence requires a due timestamp.
- Possibility locations are comma-separated, property is Florence/Williamsburg/
  Both or blank, category defaults to other, work-compatible Yes/No or blank.
- Completed, cancelled and deferred tasks are read-only; catalog history, task
  completion, activity links, existing ledger, origins, and IDs are protected.
- Formula-like cells are escaped on export; the shared parser reverses this
  escape. Preview shows literal text, never evaluates formulas.

Preview compares file rows to fresh owner-scoped data, shows adds/updates/
removals and field-level differences, and rejects stale or invalid rows. Review
before Apply. The database applies a bounded batch (500 changes, 5 MB input)
in one transaction using row locks, owner RLS and exact version checks. A
concurrent change rolls everything back. Nothing is applied from preview alone.
If the result is uncertain, export again and verify instead of blindly repeating
an import. Identical blank-ID additions are rejected during preview.

No new table, AI call, retained upload, or audit log. The file is parsed in the
browser; only the explicitly confirmed changes are sent to the database.
