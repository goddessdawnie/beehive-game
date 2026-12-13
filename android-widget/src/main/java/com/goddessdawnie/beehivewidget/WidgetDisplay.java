package com.goddessdawnie.beehivewidget;

final class WidgetDisplay {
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
