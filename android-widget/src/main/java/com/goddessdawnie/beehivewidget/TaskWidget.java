package com.goddessdawnie.beehivewidget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public final class TaskWidget extends AppWidgetProvider {
    static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static final String ROW = "beehive.widget.ROW";
    private static final String REFRESH = "beehive.widget.REFRESH";
    private static final String TAB = "beehive.widget.TAB";
    private static final String OPEN = "beehive.widget.OPEN";
    private static Intent action(Context c, int id, String action) {
        return new Intent(c, TaskWidget.class).setAction(action)
            .setData(Uri.parse("beehive-widget://local/" + id + "/" + action))
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
    }
    private static PendingIntent broadcast(Context c, int id, String action, boolean mutable) {
        return PendingIntent.getBroadcast(c, id, action(c, id, action),
            PendingIntent.FLAG_UPDATE_CURRENT | (mutable ? PendingIntent.FLAG_MUTABLE : PendingIntent.FLAG_IMMUTABLE));
    }
    static Intent web() { return new Intent(Intent.ACTION_VIEW, Uri.parse(BeeApi.WEB)); }

    static void render(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        for (int id : manager.getAppWidgetIds(new ComponentName(c, TaskWidget.class))) render(c, manager, id);
    }
    private static void render(Context c, AppWidgetManager manager, int id) {
        LocalStore state = new LocalStore(c);
        boolean signedIn = state.read("session") != null;
        WidgetDisplay.Tab tab = state.tab(id);
        JSONObject snapshot = state.read("snapshot");
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        Intent adapter = new Intent(c, TaskRows.class).setData(Uri.parse("beehive-widget://rows/" + id))
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        v.setRemoteAdapter(R.id.rows, adapter);
        v.setEmptyView(R.id.rows, R.id.empty);
        v.setTextViewText(R.id.empty, !signedIn ? "Tap to sign in" : snapshot == null ? "Tap ↻ to load tasks" :
            tab == WidgetDisplay.Tab.POSSIBILITIES ? (snapshot.has("possibilities") ?
                "No more Possibilities in this pass" : "Tap ↻ to load Possibilities") :
                tab == WidgetDisplay.Tab.ANYTIME ? "No Anytime tasks" : "All clear");
        v.setTextViewText(R.id.tab, tab.label + " ▾");
        v.setContentDescription(R.id.tab, tab.label + ". Tap for " + tab.next().label);
        String status = state.status();
        v.setTextViewText(R.id.status, status);
        v.setViewVisibility(R.id.status, status.isEmpty() ? View.GONE : View.VISIBLE);
        double rawComfort = snapshot == null ? Double.NaN : snapshot.optDouble("comfort");
        int comfort = !Double.isFinite(rawComfort) || rawComfort < 0 ? -1 : (int)Math.round(Math.min(100, rawComfort));
        WidgetDisplay.Comfort level = WidgetDisplay.Comfort.at(comfort);
        int meter = switch(level) {
            case UNKNOWN -> 0;
            case WARM -> R.id.comfort;
            case YELLOW -> R.id.comfort_yellow;
            case RED, CRITICAL -> R.id.comfort_red;
        };
        v.setViewVisibility(R.id.comfort_frame, meter == 0 ? View.GONE : View.VISIBLE);
        for (int bar : new int[]{R.id.comfort, R.id.comfort_yellow, R.id.comfort_red})
            v.setViewVisibility(bar, bar == meter ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.comfort_warning, level == WidgetDisplay.Comfort.CRITICAL ? View.VISIBLE : View.GONE);
        if (meter != 0) {
            int percent = Math.min(100, comfort);
            v.setProgressBar(meter, 100, percent, false);
            v.setContentDescription(meter, "Kae’s comfort " + percent + " percent" +
                (level.cue.isEmpty() ? "" : ", " + level.cue));
        }
        PendingIntent setup = PendingIntent.getActivity(c, id, new Intent(c, SetupActivity.class),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        v.setOnClickPendingIntent(R.id.tab, signedIn ? broadcast(c,id,TAB,false) : setup);
        v.setOnClickPendingIntent(R.id.refresh, signedIn ? broadcast(c,id,REFRESH,false) : setup);
        v.setOnClickPendingIntent(R.id.kae, signedIn ? broadcast(c,id,OPEN,false) : setup);
        v.setOnClickPendingIntent(R.id.empty, signedIn ? broadcast(c,id,REFRESH,false) : setup);
        v.setPendingIntentTemplate(R.id.rows, broadcast(c,id,ROW,true));
        manager.updateAppWidget(id, v);
        manager.notifyAppWidgetViewDataChanged(id, R.id.rows);
    }
    private void refresh(Context c, String task, String activity, String request, boolean catalog) {
        PendingResult pending = goAsync();
        IO.execute(() -> {
            LocalStore state = new LocalStore(c);
            BeeApi api = new BeeApi(c);
            boolean confirmed = false;
            try {
                if (state.read("session") == null) return;
                if (activity != null && (state.possibilityLogged(activity) ||
                    !request.equals(state.possibilityRequest(activity)))) return;
                state.status(task == null && activity == null ? "Refreshing…" : "Checking off…");
                render(c);
                if (task != null) {
                    String result = api.complete(task);
                    if ("completed".equals(result)) {
                        confirmed = true;
                        removeConfirmedRow(state, task);
                    }
                } else if (activity != null) {
                    api.completePossibility(activity, request);
                    confirmed = true;
                    state.markPossibilityLogged(activity, request);
                }
                api.refresh();
                if (catalog) api.refreshPossibilities();
                state.status("");
            } catch (BeeApi.SignedOut e) {
                state.clear();
            } catch (Exception e) {
                state.status(confirmed ? "Logged. Tap ↻ to refresh." :
                    activity != null ? "Can’t confirm. Tap the row to retry." :
                    task == null ? "Couldn’t refresh. Tap ↻." : "Can’t confirm. Tap ↻ to check.");
            } finally {
                try { render(c); } finally { pending.finish(); }
            }
        });
    }
    private static void removeConfirmedRow(LocalStore state, String id) throws Exception {
        JSONObject snapshot = state.read("snapshot");
        JSONArray previous = snapshot == null ? null : snapshot.optJSONArray("tasks");
        if (previous == null) return;
        JSONArray remaining = new JSONArray();
        for (int i = 0; i < previous.length(); i++) {
            JSONObject item = previous.optJSONObject(i);
            if (item != null && !id.equals(item.optString("id"))) remaining.put(item);
        }
        state.save("snapshot", snapshot.put("tasks", remaining));
    }
    private static boolean isUuid(String value) {
        try { return value != null && UUID.fromString(value).toString().equals(value); }
        catch (IllegalArgumentException e) { return false; }
    }
    @Override public void onReceive(Context c, Intent intent) {
        String name = intent.getAction();
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
        LocalStore state = new LocalStore(c);
        if (ROW.equals(name) && !intent.getBooleanExtra("open_beehive", false)) {
            String task = intent.getStringExtra("complete_id");
            String possibility = intent.getStringExtra("possibility_id");
            String request = intent.getStringExtra("request_id");
            if (isUuid(task)) refresh(c.getApplicationContext(), task, null, null, false);
            else if (isUuid(possibility) && isUuid(request))
                refresh(c.getApplicationContext(), null, possibility, request, false);
        } else if (REFRESH.equals(name)) {
            refresh(c.getApplicationContext(), null, null, null, state.tab(id) == WidgetDisplay.Tab.POSSIBILITIES);
        } else if (TAB.equals(name) && id >= 0) {
            WidgetDisplay.Tab next = state.switchTab(id);
            if (next == WidgetDisplay.Tab.POSSIBILITIES) {
                try { state.reopenPossibilities(); }
                catch (Exception e) { state.status("Couldn’t reset the view. Try again."); }
            }
            render(c, AppWidgetManager.getInstance(c), id);
            if (next == WidgetDisplay.Tab.POSSIBILITIES)
                refresh(c.getApplicationContext(), null, null, null, true);
        } else if (OPEN.equals(name) || ROW.equals(name)) {
            // Starts an activity from a distinct user tap; setup forwards to the verified web origin.
            c.startActivity(new Intent(c, SetupActivity.class).putExtra("open_beehive", true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else super.onReceive(c, intent);
    }
    @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        LocalStore state = new LocalStore(c);
        boolean catalog = false;
        for (int id : ids) {
            render(c, manager, id);
            catalog |= state.tab(id) == WidgetDisplay.Tab.POSSIBILITIES;
        }
        if (state.read("session") != null) refresh(c.getApplicationContext(), null, null, null, catalog);
    }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager manager, int id, Bundle options) {
        render(c, manager, id);
    }
    @Override public void onDeleted(Context c, int[] ids) {
        LocalStore state = new LocalStore(c);
        for (int id : ids) state.forget(id);
    }
}
