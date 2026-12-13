package com.goddessdawnie.beehivewidget;

import android.app.Activity;
import android.os.Bundle;
import android.text.InputType;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class SetupActivity extends Activity {
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (getIntent().getBooleanExtra("open_beehive", false)) {
            startActivity(TaskWidget.web());
            finish();
            return;
        }
        show("");
    }
    private void show(String message) {
        LocalStore store = new LocalStore(this);
        boolean signedIn = store.read("session") != null;
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        panel.setPadding(pad, pad * 3, pad, pad);
        TextView heading = new TextView(this);
        heading.setTextSize(25);
        heading.setText("Beehive Widget");
        panel.addView(heading);
        TextView line = new TextView(this);
        line.setText(message.isEmpty() ? (signedIn
            ? "Touch and hold your home screen, choose Widgets, then add Beehive Widget."
            : "Sign in with your Beehive account, then add the widget from your home screen.") : message);
        panel.addView(line);
        if (!signedIn) {
            EditText email = new EditText(this);
            email.setHint("Beehive email");
            email.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
            panel.addView(email);
            EditText password = new EditText(this);
            password.setHint("Beehive password");
            password.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
            panel.addView(password);
            Button signIn = new Button(this);
            signIn.setText("Sign in");
            panel.addView(signIn);
            signIn.setOnClickListener(v -> {
                String address = email.getText().toString().trim();
                String secret = password.getText().toString();
                if (address.isEmpty() || secret.isEmpty()) { line.setText("Enter both email and password."); return; }
                password.setText("");
                signIn.setEnabled(false);
                line.setText("Signing in…");
                TaskWidget.IO.execute(() -> {
                    BeeApi api = new BeeApi(this);
                    String result;
                    try {
                        api.signIn(address, secret);
                        try {
                            api.refresh();
                            result = "Signed in. Add Beehive Widget from your home screen.";
                        } catch (Exception e) {
                            result = "Couldn’t load tasks yet. Try refreshing the widget.";
                        }
                    } catch (Exception e) { result = "Couldn’t sign in. Check your details and connection."; }
                    store.status("");
                    TaskWidget.render(this);
                    String resultText = result;
                    runOnUiThread(() -> { if (!isFinishing() && !isDestroyed()) show(resultText); });
                });
            });
        } else {
            Button signOut = new Button(this);
            signOut.setText("Clear this device’s widget sign-in");
            panel.addView(signOut);
            signOut.setOnClickListener(v -> {
                signOut.setEnabled(false);
                TaskWidget.IO.execute(() -> {
                    store.clear();
                    TaskWidget.render(this);
                    runOnUiThread(() -> { if (!isFinishing() && !isDestroyed()) show("Widget data cleared."); });
                });
            });
        }
        Button open = new Button(this);
        open.setText("Open Beehive");
        panel.addView(open);
        open.setOnClickListener(v -> startActivity(TaskWidget.web()));
        setContentView(panel);
    }
}
