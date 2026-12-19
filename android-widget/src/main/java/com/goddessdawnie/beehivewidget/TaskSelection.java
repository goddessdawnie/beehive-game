package com.goddessdawnie.beehivewidget;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;

final class TaskSelection {
    private static final ZoneId EASTERN = ZoneId.of("America/New_York");
    static final class Row {
        final String id, title, planned;
        final Instant due, created;
        Row(String id, String title, String due, String planned, String created) {
            this.id = id;
            this.title = title;
            this.planned = planned;
            this.due = due.isEmpty() ? null : Instant.parse(due);
            this.created = Instant.parse(created);
        }
        boolean belongs(boolean anytime, Instant now, ZoneId deviceZone) {
            boolean plannedToday = LocalDate.ofInstant(now, EASTERN).toString().equals(planned);
            Instant tomorrow = LocalDate.ofInstant(now, deviceZone).plusDays(1)
                .atStartOfDay(deviceZone).toInstant();
            return anytime ? !plannedToday && due == null : plannedToday || (due != null && due.isBefore(tomorrow));
        }
        boolean overdue(Instant now) { return due != null && due.isBefore(now); }
    }
    // A total order (due items, then undated/planned, then stable id) keeps rows from jumping.
    static final Comparator<Row> ORDER =
        Comparator.comparing((Row t) -> t.due, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing((Row t) -> t.created, Comparator.reverseOrder()).thenComparing(t -> t.id);
}
