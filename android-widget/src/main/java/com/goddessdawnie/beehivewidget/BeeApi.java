package com.goddessdawnie.beehivewidget;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Instant;

final class BeeApi {
    // Same public, non-privileged key the Beehive web app uses. User JWT + RLS enforce access.
    private static final String BASE = "https://kyfyzrtsksybnrrlnhmj.supabase.co";
    private static final String KEY = "sb_publishable_ER9TbRzYW05miP8TkHcdaQ_zjr6NuGk";
    static final String WEB = "https://goddessdawnie.github.io/beehive-game/";
    private final LocalStore state;
    BeeApi(Context context) { state = new LocalStore(context); }

    static final class SignedOut extends Exception {}
    static final class HttpFailure extends Exception {
        final int code;
        HttpFailure(int code) { this.code = code; }
    }

    void signIn(String email, String password) throws Exception {
        JSONObject result = (JSONObject) request("/auth/v1/token?grant_type=password", null,
            new JSONObject().put("email", email).put("password", password));
        saveSession(result);
    }
    private JSONObject saveSession(JSONObject result) throws Exception {
        // Do not persist the password, identity metadata, or user-entered email.
        JSONObject session = new JSONObject()
            .put("access_token", result.getString("access_token"))
            .put("refresh_token", result.getString("refresh_token"))
            .put("expires_at", Instant.now().getEpochSecond() + result.getLong("expires_in"));
        state.save("session", session);
        return session;
    }
    private JSONObject session(boolean forceRefresh) throws Exception {
        JSONObject session = state.read("session");
        if (session == null) throw new SignedOut();
        if (!forceRefresh && session.getLong("expires_at") > Instant.now().getEpochSecond() + 45)
            return session;
        try {
            return saveSession((JSONObject) request("/auth/v1/token?grant_type=refresh_token", null,
                new JSONObject().put("refresh_token", session.getString("refresh_token"))));
        } catch (HttpFailure e) {
            if (e.code == 400 || e.code == 401 || e.code == 403) {
                state.clear();
                throw new SignedOut();
            }
            throw e;
        }
    }
    private Object authed(String path, JSONObject data) throws Exception {
        try { return request(path, session(false).getString("access_token"), data); }
        catch (HttpFailure e) {
            if (e.code != 401) throw e;
            return request(path, session(true).getString("access_token"), data);
        }
    }
    private Object request(String path, String token, JSONObject data) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(BASE + path).openConnection();
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(3300);
            conn.setReadTimeout(3300);
            conn.setRequestProperty("apikey", KEY);
            conn.setRequestProperty("Accept", "application/json");
            if (token != null) conn.setRequestProperty("Authorization", "Bearer " + token);
            if (data != null) {
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                try (var out = conn.getOutputStream()) { out.write(data.toString().getBytes(StandardCharsets.UTF_8)); }
            }
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) throw new HttpFailure(code);
            try (InputStream input = conn.getInputStream()) {
                var buffer = new java.io.ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int read;
                while ((read = input.read(chunk)) != -1) {
                    if (buffer.size() + read > 2_000_000) throw new java.io.IOException("Unexpected response size");
                    buffer.write(chunk, 0, read);
                }
                byte[] bytes = buffer.toByteArray();
                if (bytes.length > 2_000_000) throw new java.io.IOException("Unexpected response size");
                String text = new String(bytes, StandardCharsets.UTF_8);
                return text.trim().isEmpty() ? JSONObject.NULL : new JSONTokener(text).nextValue();
            }
        } finally { conn.disconnect(); }
    }
    void refresh() throws Exception {
        // Only open rows and only widget fields. Do not pull completed tasks or private notes.
        JSONArray list = new JSONArray();
        int size = 200;
        for (int offset = 0; offset < 2000; offset += size) {
            JSONArray page = (JSONArray) authed("/rest/v1/tasks?select=id,title,due_at,planned_on,created_at"
                + "&status=eq.open&order=id.asc&limit=" + size + "&offset=" + offset, null);
            for (int i = 0; i < page.length(); i++) list.put(page.getJSONObject(i));
            if (page.length() < size) break;
            if (offset + size >= 2000) throw new java.io.IOException("Open task list is unusually large");
        }
        JSONObject snapshot = new JSONObject().put("tasks", list);
        try {
            JSONArray pet = (JSONArray) authed("/rest/v1/pet_state?select=comfort_value,comfort_updated_at&limit=1", null);
            if (pet.length() > 0 && !pet.getJSONObject(0).isNull("comfort_value")) {
                JSONObject row = pet.getJSONObject(0);
                snapshot.put("comfort", row.getDouble("comfort_value"));
                if (!row.isNull("comfort_updated_at"))
                    snapshot.put("comfort_updated_at", row.getString("comfort_updated_at"));
            }
        } catch (SignedOut e) { throw e; } catch (Exception ignored) { /* Comfort is optional. */ }
        // A catalog read failure must not hide Today/Anytime or overwrite the last good catalog.
        JSONObject previous = state.read("snapshot");
        if (previous != null && previous.has("possibilities"))
            snapshot.put("possibilities", previous.optJSONArray("possibilities"));
        state.save("snapshot", snapshot);
    }
    void refreshPossibilities() throws Exception {
        JSONArray list = new JSONArray();
        final int size = 200;
        for (int offset = 0; offset < 2000; offset += size) {
            JSONArray page = (JSONArray) authed("/rest/v1/activity_catalog?select=id,title&active=eq.true"
                + "&order=title.asc,id.asc&limit=" + size + "&offset=" + offset, null);
            for (int i = 0; i < page.length(); i++) list.put(page.getJSONObject(i));
            if (page.length() < size) break;
            if (offset + size >= 2000) throw new java.io.IOException("Possibility list is unusually large");
        }
        JSONObject snapshot = state.read("snapshot");
        state.save("snapshot", (snapshot == null ? new JSONObject() : snapshot).put("possibilities", list));
    }
    void completePossibility(String activity, String request) throws Exception {
        Object result = authed("/rest/v1/rpc/beehive_widget_complete_possibility",
            new JSONObject().put("p_activity_id", activity).put("p_request_id", request));
        if (!(result instanceof String) || !java.util.UUID.fromString((String) result).toString().equals(result))
            throw new java.io.IOException("Unexpected completion response");
    }
    String complete(String id) throws Exception {
        return (String) authed("/rest/v1/rpc/beehive_widget_complete", new JSONObject().put("p_task_id", id));
    }
}
