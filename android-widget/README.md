# Beehive Widget (Android)
 
First slice: an independently installable native wrapper for the existing Beehive account, not a substitute for the web app. The widget starts at 2×2, resizes in both directions, and scrolls vertically. The title cycles Today, Anytime, and Possibilities without a menu. Overdue tasks are visibly marked; Kae’s meter shows the same comfort as the web app (including its existing half-point-per-hour decay, calculated read-only during widget redraw); it is warm above 95%, yellow through 51%, red through 26%, and adds a steady bottom warning at 25% or below. The steady banner avoids relying on animation from the launcher. A checkbox uses an owner-authenticated, idempotent completion call, preserving notes, coins, and recurrence. In the web app, use Completed → Edit notes to add a note after a widget completion.

## Build and check

Using Java 17+ and Android SDK platform 35:

```sh
gradle -p android-widget assembleDebug lintDebug
out=$(mktemp -d)
javac -d "$out" android-widget/src/main/java/com/goddessdawnie/beehivewidget/TaskSelection.java android-widget/src/main/java/com/goddessdawnie/beehivewidget/WidgetDisplay.java android-widget/tests/SelectionCheck.java
java -cp "$out" com.goddessdawnie.beehivewidget.SelectionCheck
npm ci --ignore-scripts
npm test
```

For a dependency-light build check, run `bash android-widget/verify-sdk.sh` with Android SDK 35 and Build Tools 35.0.0 installed. It compiles and dexes the app, then runs the task-selection check without Gradle.

Backend compatibility requires the widget completion and widget Possibility migrations. Do not distribute a live-account APK before that endpoint has been deployed and confirmed, and do not test on the owner’s real tasks without her participation. Test launcher resizing, scrolling, rendering, offline/failed taps, accessibility labels, and completing a synthetic task on Android. A build does not prove launcher behavior.

The widget sends login credentials only to Beehive’s existing Supabase project. Passwords are not retained; sessions and cached rows use Android Keystore encryption and backups are disabled. No service account or admin key is included. Android controls background refresh timing; the widget also offers manual refresh and refreshes after successful changes. A confirmed completion is removed from cache even if the subsequent full refresh fails.

Possibility checkboxes log one finished occurrence with the same defaults and reward as a regular completion. A successful row disappears for the current pass. Cycling away and back shows it again for a later use; unresolved taps keep their request ID and can be retried by tapping the same row. Retrying does not award twice. The saved Possibility is never deleted.

This branch does not add a new action to the full web app, a fourth tab, or a task-specific deep link. No live data or accounts are used by the launcher test.
