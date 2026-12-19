import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";
import { selectFitbitReading } from "./reading.mjs";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const encode = new TextEncoder();
  const bearer = encode.encode(req.headers.get("authorization") ?? "");
  const expected = encode.encode("Bearer " + serviceKey);
  if (!serviceKey || bearer.length !== expected.length || !timingSafeEqual(bearer, expected)) {
    return new Response(null, { status: 401 });
  }

  const owner = Deno.env.get("FITBIT_BATTERY_OWNER");
  const dbUrl = Deno.env.get("SUPABASE_URL");
  const clientId = Deno.env.get("GOOGLE_SLEEP_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_SLEEP_CLIENT_SECRET");
  const refresh = Deno.env.get("GOOGLE_FITBIT_BATTERY_REFRESH_TOKEN");
  if (!owner || !dbUrl || !clientId || !clientSecret || !refresh) {
    return Response.json({ status: "not_configured" }, { status: 503 });
  }

  try {
    const token = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId, client_secret: clientSecret,
        refresh_token: refresh, grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!token.ok) return Response.json({ status: "oauth_refresh_failed" }, { status: 502 });
    const { access_token: accessToken } = await token.json();
    if (typeof accessToken !== "string" || !accessToken) {
      return Response.json({ status: "oauth_refresh_failed" }, { status: 502 });
    }

    const response = await fetch("https://health.googleapis.com/v4/users/me/pairedDevices?pageSize=100", {
      headers: { authorization: "Bearer " + accessToken, accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 403) {
      return Response.json({ status: "device_read_permission_denied" }, { status: 502 });
    }
    if (!response.ok) return Response.json({ status: "device_read_failed" }, { status: 502 });
    const reading = selectFitbitReading(await response.json(), Deno.env.get("FITBIT_BATTERY_DEVICE"));
    if (!reading) return Response.json({ status: "no_unambiguous_battery_reading" });

    const db = createClient(dbUrl, serviceKey);
    const { data, error } = await db.rpc("beehive_record_fitbit_battery", {
      p_owner: owner, p_level: reading.level, p_synced_at: reading.syncedAt,
    });
    return error
      ? Response.json({ status: "task_check_failed" }, { status: 502 })
      : Response.json({ status: data });
  } catch {
    return Response.json({ status: "battery_check_failed" }, { status: 502 });
  }
});
