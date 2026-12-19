# Fitbit low-battery task

This is an opt-in server-only job, separate from the existing sleep importer. It uses
Google Health's stable paired-device endpoint and its read-only
`googlehealth.settings.readonly` scope. Sleep authorization, data and task automation
are unchanged. Only the battery number and last sync timestamp are used.

A fresh reading below **10%** creates one zero-reward **Charge Fitbit** task, planned
for the local day, with no deadline, recurrence, or push. At 10% nothing happens.
A later fresh reading of at least 20% re-arms the check. An open task of the same name
suppresses another task; checking it off early does not cause repeat tasks for the
same low-battery episode. Missing, ambiguous, future, out-of-order, duplicate or
more-than-four-hours-old readings cannot create a task. This is not live telemetry:
Google Health must receive a device sync first.

## Activation gates

1. Authorize the same existing desktop OAuth client for the additional settings-read
   scope. Store its refresh token separately as `GOOGLE_FITBIT_BATTERY_REFRESH_TOKEN`.
   Do not overwrite or revoke the sleep token or print either token. This Edge function
   reuses the existing client id and secret, not the original refresh token.
2. Set `FITBIT_BATTERY_OWNER` privately to the sole intended account. If more than one tracker
   is paired, set `FITBIT_BATTERY_DEVICE` privately to its full API resource name.
   With ambiguity and no configured device, the function intentionally does not act.
3. Apply the reviewed migration and deploy `fitbit-battery` only after exact-head checks.
   Keep gateway JWT verification enabled and use the existing service-role JWT from the
   project's secure scheduler credential store. No public or user/browser invocation.
   Do not embed this JWT in a cron command or source file.
4. Run a single real service-authorized check and an unauthorized-denial check.
   Verify the normal task path, including read-back if a real low battery creates a task.
   Never fabricate a low reading in production. Confirm the sleep importer still works.
5. After successful checks, enable one hourly Supabase Cron invocation of the same
   service-only function. Verify the next scheduled invocation and expected result.
   Remove/disable that Cron job to turn the feature off; keep task history intact.
