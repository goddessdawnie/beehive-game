package com.goddessdawnie.beehivewidget;

import java.time.Instant;
import java.time.ZoneId;

public final class SelectionCheck {
    public static void main(String[] args) {
        var eastern = ZoneId.of("America/New_York");
        var now = Instant.parse("2027-03-14T05:00:00Z");
        var previous = new TaskSelection.Row("1", "Past", "2027-03-14T04:59:00Z", "", now.toString());
        var same = new TaskSelection.Row("2", "Late today", "2027-03-15T03:59:00Z", "", now.toString());
        var tomorrow = new TaskSelection.Row("3", "Tomorrow", "2027-03-15T04:00:00Z", "", now.toString());
        var planned = new TaskSelection.Row("4", "Planned", "", "2027-03-14", now.toString());
        var anytime = new TaskSelection.Row("5", "Anytime", "", "", now.toString());
        require(previous.belongs(false, now, eastern) && previous.overdue(now));
        require(same.belongs(false, now, eastern) && !same.overdue(now));
        require(!tomorrow.belongs(false, now, eastern));
        require(planned.belongs(false, now, eastern) && !planned.belongs(true, now, eastern));
        require(!anytime.belongs(false, now, eastern) && anytime.belongs(true, now, eastern));
        require(TaskSelection.ORDER.compare(previous, same) < 0);
        require(TaskSelection.ORDER.compare(same, planned) < 0);
        var tab = WidgetDisplay.Tab.TODAY;
        require(tab.next() == WidgetDisplay.Tab.ANYTIME && tab.next().next() == WidgetDisplay.Tab.POSSIBILITIES
            && tab.next().next().next() == tab);
        require(WidgetDisplay.Tab.parse(null, true) == WidgetDisplay.Tab.ANYTIME);
        require(WidgetDisplay.Tab.parse(null, false) == tab);
        require(WidgetDisplay.Tab.parse("bogus", true) == tab);
        require(WidgetDisplay.displayPercent(96, "2027-03-14T03:00:00Z", now) == 95);
        require(WidgetDisplay.displayPercent(94.6002, "", now) == 95);
        require(WidgetDisplay.displayPercent(26, "2027-03-14T03:00:00+00:00", now) == 25);
        require(WidgetDisplay.displayPercent(30, "2027-03-14T06:00:00Z", now) == 30);
        require(WidgetDisplay.displayPercent(Double.NaN, "", now) == -1);
        require(WidgetDisplay.Comfort.at(-1) == WidgetDisplay.Comfort.UNKNOWN);
        require(WidgetDisplay.Comfort.at(96) == WidgetDisplay.Comfort.WARM);
        require(WidgetDisplay.Comfort.at(95) == WidgetDisplay.Comfort.YELLOW);
        require(WidgetDisplay.Comfort.at(51) == WidgetDisplay.Comfort.YELLOW);
        require(WidgetDisplay.Comfort.at(50) == WidgetDisplay.Comfort.RED);
        require(WidgetDisplay.Comfort.at(26) == WidgetDisplay.Comfort.RED);
        require(WidgetDisplay.Comfort.at(25) == WidgetDisplay.Comfort.CRITICAL);
        require(WidgetDisplay.Comfort.at(0) == WidgetDisplay.Comfort.CRITICAL);
        System.out.println("Passed tab cycle, legacy tab migration and all comfort thresholds");
        System.out.println("Passed Today, Anytime, overdue, ordering and spring DST boundary");
    }
    static void require(boolean condition) {
        if (!condition) throw new AssertionError("Task selection does not match the expected view");
    }
}
