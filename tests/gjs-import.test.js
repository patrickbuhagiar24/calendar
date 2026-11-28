// Run with: gjs tests/gjs-import.test.js
//
// Cinnamon loads applet modules through the legacy GJS importer, where only
// top level `var` declarations and functions are exported.  This script loads
// the two helper modules exactly the way Cinnamon does and checks that
// everything the applet uses is reachable.

const GLib = imports.gi.GLib;

imports.searchPath.unshift(GLib.get_current_dir() + "/applet/colcal@patrickbuhagiar24");

const Calendar = imports.calendar;
const Palettes = imports.palettes;

let failures = 0;

function check(condition, message) {
    if (!condition) {
        failures++;
        printerr("FAIL: " + message);
    }
}

check(typeof Calendar.buildMonth === "function", "calendar.js exports buildMonth");
check(typeof Calendar.isoWeekNumber === "function", "calendar.js exports isoWeekNumber");
check(typeof Calendar.parseHolidays === "function", "calendar.js exports parseHolidays");
check(typeof Calendar.parseFormat === "function", "calendar.js exports parseFormat");
check(typeof Calendar.parseSegments === "function", "calendar.js exports parseSegments");
check(typeof Calendar.separatorKind === "function", "calendar.js exports separatorKind");
check(typeof Calendar.SEPARATOR_KINDS === "object", "calendar.js exports SEPARATOR_KINDS");
check(typeof Calendar.normalizeColour === "function", "calendar.js exports normalizeColour");
check(typeof Calendar.pad2 === "function", "calendar.js exports pad2");
check(typeof Calendar.sameDay === "function", "calendar.js exports sameDay");
check(typeof Calendar.dateKey === "function", "calendar.js exports dateKey");
check(Array.isArray(Calendar.TOKEN_NAMES), "calendar.js exports TOKEN_NAMES");

check(Array.isArray(Palettes.ROLES), "palettes.js exports ROLES");
check(Palettes.ROLES.length >= 20, "palettes.js exports every colour role");
check(typeof Palettes.CUSTOM_COLOUR_KEYS === "object", "palettes.js exports CUSTOM_COLOUR_KEYS");
check(typeof Palettes.resolve === "function", "palettes.js exports resolve");

let segments = Calendar.parseSegments("{weekday}, {day}. {month-short}");
check(segments.length === 7, "parseSegments splits tokens, separators and text");
check(segments[1].kind === "comma", "a comma is its own separator");
check(segments[4].kind === "dot", "a full stop is its own separator");
check(Calendar.separatorKind("|") === "other", "other punctuation is grouped");
check(Calendar.separatorKind("a") === null, "letters are plain text");

let weeks = Calendar.buildMonth(2026, 10, 0, [6, 0], []);
check(weeks.length === 5, "November 2026 builds five weeks");
check(weeks[0][0].day === 1, "November 2026 starts on the 1st");
check(Calendar.isoWeekNumber(new Date(2026, 10, 28)) === 48, "ISO week of 28 November 2026");

let holidays = Calendar.parseHolidays("12-25:Christmas Day\n2026-11-28:Today");
check(holidays.length === 2, "two holidays parsed");
check(Calendar.findHoliday(holidays, new Date(2026, 11, 25)).name === "Christmas Day",
    "recurring holiday found");

let palette = Palettes.resolve({});
check(palette.dayCell === "#e8eaed", "the default day colour");
check(Calendar.normalizeColour(palette.todayBackground) === "#3f7a1f", "today background colour");
check(Calendar.normalizeColour("not a colour") === null, "invalid colours are rejected");

let chosen = Palettes.resolve({ panelDay: "#123456" });
check(chosen.panelDay === "#123456", "a colour setting is used");
check(chosen.grid === Palettes.DEFAULTS.grid, "the other roles keep their defaults");

let time = GLib.DateTime.new_local(2026, 11, 28, 9, 30, 0);
check(time.format("%A") === "Saturday", "GLib formats the weekday");
check(time.format("%B") === "November", "GLib formats the month");

if (failures > 0) {
    printerr("gjs import check: " + failures + " failure(s)");
    imports.system.exit(1);
}

print("gjs import check: ok");
