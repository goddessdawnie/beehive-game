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
        System.out.println("Passed Today, Anytime, overdue, ordering and spring DST boundary");
    }
    static void require(boolean condition) {
        if (!condition) throw new AssertionError("Task selection does not match the expected view");
    }
}
