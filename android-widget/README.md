# Beehive Widget (Android)
 
First slice: an independently installable native wrapper for the existing Beehive account, not a substitute for the web app. The widget starts at 2×2, resizes in both directions, and scrolls vertically. The title switches Today and Anytime. Overdue tasks are visibly marked; Kae’s meter shows the same stored comfort value as the web app. A checkbox uses an owner-authenticated, idempotent completion call, preserving notes, coins, and recurrence. In the web app, use Completed → Edit notes to add a note after a widget completion.

## Build and check

Using Java 17+ and Android SDK platform 35:

```sh
gradle -p android-widget assembleDebug lintDebug
out=$(mktemp -d)
javac -d "$out" android-widget/src/main/java/com/goddessdawnie/beehivewidget/TaskSelection.java android-widget/tests/SelectionCheck.java
java -cp "$out" com.goddessdawnie.beehivewidget.SelectionCheck
npm ci --ignore-scripts
npm test
```

For a dependency-light build check, run `bash android-widget/verify-sdk.sh` with Android SDK 35 and Build Tools 35.0.0 installed. It compiles and dexes the app, then runs the task-selection check without Gradle.

Backend compatibility requires the widget completion migration. Do not distribute a live-account APK before that endpoint has been deployed and confirmed, and do not test on the owner’s real tasks without her participation. Test launcher resizing, scrolling, rendering, offline/failed taps, accessibility labels, and completing a synthetic task on Android. A build does not prove launcher behavior.

The widget sends login credentials only to Beehive’s existing Supabase project. Passwords are not retained; sessions and cached rows use Android Keystore encryption and backups are disabled. No service account or admin key is included. Android controls background refresh timing; the widget also offers manual refresh and refreshes after successful changes. A confirmed completion is removed from cache even if the subsequent full refresh fails.

Not included in the first slice: Possibilities’ atomic create-and-complete and a deep link to one task (row titles open the existing Beehive). Neither requires reworking the existing web task editor.
