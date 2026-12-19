package com.goddessdawnie.beehivewidget;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

final class LocalStore {
    private static final String ALIAS = "beehive-widget-v1";
    private final SharedPreferences prefs;
    LocalStore(Context context) {
        prefs = context.getSharedPreferences("beehive_widget", Context.MODE_PRIVATE);
    }
    private synchronized static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(ALIAS)) {
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            generator.generateKey();
        }
        return (SecretKey) store.getKey(ALIAS, null);
    }
    void save(String field, JSONObject value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        cipher.updateAAD(field.getBytes(StandardCharsets.UTF_8));
        String iv = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP);
        String payload = Base64.encodeToString(
            cipher.doFinal(value.toString().getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        if (!prefs.edit().putString(field, iv + ":" + payload).commit())
            throw new java.io.IOException("Could not save widget data");
    }
    JSONObject read(String field) {
        String encoded = prefs.getString(field, null);
        if (encoded == null) return null;
        try {
            String[] parts = encoded.split(":", 2);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(),
                new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            cipher.updateAAD(field.getBytes(StandardCharsets.UTF_8));
            return new JSONObject(new String(cipher.doFinal(
                Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8));
        } catch (Exception e) { return null; }
    }

    private static final Object TAPS = new Object();
    void clear() {
        synchronized (TAPS) {
            prefs.edit().remove("session").remove("snapshot").remove("status").remove("possibility_taps").commit();
        }
    }
    private JSONObject taps() {
        JSONObject saved = read("possibility_taps");
        return saved == null ? new JSONObject() : saved;
    }
    boolean possibilityLogged(String activity) {
        synchronized (TAPS) {
            JSONObject tap = taps().optJSONObject(activity);
            return tap != null && tap.optBoolean("logged");
        }
    }
    // Record before the network call, so failure, double taps, and process death reuse the same UUID.
    String possibilityRequest(String activity) throws Exception {
        synchronized (TAPS) {
            JSONObject all = taps();
            JSONObject previous = all.optJSONObject(activity);
            if (previous != null) return previous.optString("request");
            String request = UUID.randomUUID().toString();
            save("possibility_taps", all.put(activity, new JSONObject().put("request", request)));
            return request;
        }
    }
    void markPossibilityLogged(String activity, String request) throws Exception {
        synchronized (TAPS) {
            JSONObject all = taps();
            JSONObject entry = all.optJSONObject(activity);
            if (entry != null && request.equals(entry.optString("request")))
                save("possibility_taps", all.put(activity, entry.put("logged", true)));
        }
    }
    // Re-entering the tab is an intentional fresh pass; unresolved operations retain their UUID.
    void reopenPossibilities() throws Exception {
        synchronized (TAPS) {
            JSONObject all = taps();
            for (var keys = all.keys(); keys.hasNext();) {
                JSONObject entry = all.optJSONObject(keys.next());
                if (entry != null && entry.optBoolean("logged")) keys.remove();
            }
            save("possibility_taps", all);
        }
    }
    void status(String status) { prefs.edit().putString("status", status).apply(); }
    String status() { return prefs.getString("status", ""); }
    WidgetDisplay.Tab tab(int widget) {
        return WidgetDisplay.Tab.parse(prefs.getString("tab_" + widget, null),
            prefs.getBoolean("anytime_" + widget, false));
    }
    WidgetDisplay.Tab switchTab(int widget) {
        WidgetDisplay.Tab next = tab(widget).next();
        prefs.edit().putString("tab_" + widget, next.name()).remove("anytime_" + widget).apply();
        return next;
    }
    void forget(int widget) { prefs.edit().remove("tab_" + widget).remove("anytime_" + widget).apply(); }
}
