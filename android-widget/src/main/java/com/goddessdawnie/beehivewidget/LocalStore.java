package com.goddessdawnie.beehivewidget;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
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
    void clear() { prefs.edit().remove("session").remove("snapshot").remove("status").commit(); }
    void status(String status) { prefs.edit().putString("status", status).apply(); }
    String status() { return prefs.getString("status", ""); }
    boolean anytime(int widget) { return prefs.getBoolean("anytime_" + widget, false); }
    void switchTab(int widget) { prefs.edit().putBoolean("anytime_" + widget, !anytime(widget)).apply(); }
    void forget(int widget) { prefs.edit().remove("anytime_" + widget).apply(); }
}
