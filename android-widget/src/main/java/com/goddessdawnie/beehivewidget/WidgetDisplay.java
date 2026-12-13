package com.goddessdawnie.beehivewidget;

import java.time.Duration;
import java.time.Instant;

final class WidgetDisplay {
    // Read-only display projection of Beehive’s existing half-point-per-hour clock.
    // The widget does not call the write-side comfort refresh or change the stored value.
    static int displayPercent(double stored, String updatedAt, Instant now) {
        if (!Double.isFinite(stored) || stored < 0) return -1;
        double elapsedSeconds = 0;
        if (updatedAt != null && !updatedAt.isEmpty()) {
            try {
                elapsedSeconds = Math.max(0, Duration.between(Instant.parse(updatedAt), now).toMillis() / 1000.0);
            } catch (java.time.DateTimeException | ArithmeticException ignored) { /* Show the stored value. */ }
        }
        return (int)Math.round(Math.max(0, Math.min(100, stored - elapsedSeconds / 7200)));
    }
    enum Tab {
        TODAY("Today"), ANYTIME("Anytime"), POSSIBILITIES("Possibilities");
        final String label;
        Tab(String label) { this.label = label; }
        Tab next() { return values()[(ordinal() + 1) % values().length]; }
        static Tab parse(String value, boolean previouslyAnytime) {
            if (value == null) return previouslyAnytime ? ANYTIME : TODAY;
            try { return valueOf(value); } catch (IllegalArgumentException e) { return TODAY; }
        }
    }
    enum Comfort {
        UNKNOWN(""), WARM(""), YELLOW("low"), RED("very low"), CRITICAL("needs attention");
        final String cue;
        Comfort(String cue) { this.cue = cue; }
        static Comfort at(int percent) {
            return percent < 0 ? UNKNOWN : percent <= 25 ? CRITICAL : percent <= 50 ? RED : percent <= 95 ? YELLOW : WARM;
        }
    }
}
