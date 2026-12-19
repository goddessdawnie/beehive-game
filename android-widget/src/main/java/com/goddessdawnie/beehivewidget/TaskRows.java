package com.goddessdawnie.beehivewidget;

import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public final class TaskRows extends RemoteViewsService {
    @Override public RemoteViewsFactory onGetViewFactory(Intent intent) {
        final int widget = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
        return new RemoteViewsFactory() {
            final List<TaskSelection.Row> rows = new ArrayList<>();
            WidgetDisplay.Tab tab;
            Instant now;
            @Override public void onCreate() {}
            @Override public void onDataSetChanged() {
                synchronized (rows) {
                    rows.clear();
                    now = Instant.now();
                    LocalStore store = new LocalStore(TaskRows.this);
                    tab = store.tab(widget);
                    boolean possibilities = tab == WidgetDisplay.Tab.POSSIBILITIES;
                    JSONObject snapshot = store.read("snapshot");
                    JSONArray list = snapshot == null ? null : snapshot.optJSONArray(possibilities ? "possibilities" : "tasks");
                    if (list == null) return;
                    for (int i = 0; i < list.length(); i++) {
                        JSONObject t = list.optJSONObject(i);
                        if (t == null) continue;
                        try {
                            if (possibilities) {
                                String id = t.getString("id");
                                if (!store.possibilityLogged(id))
                                    rows.add(new TaskSelection.Row(id, t.getString("title"), "", "", Instant.EPOCH.toString()));
                                continue;
                            }
                            TaskSelection.Row row = new TaskSelection.Row(t.getString("id"), t.getString("title"),
                                field(t, "due_at"), field(t, "planned_on"), t.getString("created_at"));
                            if (row.belongs(tab == WidgetDisplay.Tab.ANYTIME, now, ZoneId.systemDefault())) rows.add(row);
                        } catch (Exception ignored) { /* A malformed row must not hide the rest. */ }
                    }
                    if (!possibilities) rows.sort(TaskSelection.ORDER);
                }
            }
            @Override public int getCount() { synchronized (rows) { return rows.size(); } }
            @Override public RemoteViews getViewAt(int position) {
                synchronized (rows) {
                    if (position < 0 || position >= rows.size()) return null;
                    TaskSelection.Row t = rows.get(position);
                    boolean late = t.overdue(now);
                    int color = tab == WidgetDisplay.Tab.POSSIBILITIES ? 0xffe3c6ff :
                        tab == WidgetDisplay.Tab.ANYTIME ? 0xffa7d8ff : late ? 0xffffaaaa : 0xffb9e8ac;
                    RemoteViews row = new RemoteViews(getPackageName(), R.layout.row);
                    row.setTextViewText(R.id.name, (late ? "! " : "") + t.title);
                    row.setTextColor(R.id.name, color);
                    row.setTextColor(R.id.check, color);
                    row.setContentDescription(R.id.check, "Complete " + t.title);
                    row.setContentDescription(R.id.name, (late ? "Overdue: " : "") + t.title + ". Open Beehive");
                    if (tab == WidgetDisplay.Tab.POSSIBILITIES) {
                        try {
                            String request = new LocalStore(TaskRows.this).possibilityRequest(t.id);
                            row.setOnClickFillInIntent(R.id.check, new Intent().putExtra("possibility_id", t.id)
                                .putExtra("request_id", request));
                        } catch (Exception e) {
                            row.setContentDescription(R.id.check, "Refresh required to log " + t.title);
                            row.setTextViewText(R.id.check, "!");
                        }
                    } else {
                        row.setOnClickFillInIntent(R.id.check, new Intent().putExtra("complete_id", t.id));
                    }
                    row.setOnClickFillInIntent(R.id.name, new Intent().putExtra("open_beehive", true));
                    return row;
                }
            }
            @Override public RemoteViews getLoadingView() { return null; }
            @Override public int getViewTypeCount() { return 1; }
            @Override public long getItemId(int position) { return position; }
            @Override public boolean hasStableIds() { return false; }
            @Override public void onDestroy() { synchronized (rows) { rows.clear(); } }
        };
    }
    private static String field(JSONObject row, String key) {
        return row.isNull(key) ? "" : row.optString(key, "");
    }
}
