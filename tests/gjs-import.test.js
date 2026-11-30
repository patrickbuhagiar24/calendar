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
check(Array.isArray(Palettes.SYMBOLS) && Palettes.SYMBOLS.length === 32,
    "palettes.js exports the symbols that can be coloured");
check(Palettes.tokenColourKey("day") === "panel-colour-day",
    "palettes.js names the colour key of a token");
check(Palettes.symbolColourKey("comma") === "symbol-colour-comma",
    "palettes.js names the colour key of a symbol");
check(typeof Palettes.resolve === "function", "palettes.js exports resolve");

let segments = Calendar.parseSegments("{weekday}, {day}. {month-short}");
check(segments.length === 7, "parseSegments splits tokens, separators and text");
check(segments[1].kind === "comma", "a comma is its own separator");
check(segments[4].kind === "dot", "a full stop is its own separator");
check(Calendar.separatorKind("|") === "other", "other punctuation is grouped");
check(Calendar.separatorKind("a") === null, "letters are plain text");

let weeks = Calendar.buildMonth(2026, 10, 0);
check(weeks.length === 5, "November 2026 builds five weeks");
check(weeks[0][0].day === 1, "November 2026 starts on the 1st");
check(Calendar.isoWeekNumber(new Date(2026, 10, 28)) === 48, "ISO week of 28 November 2026");

let palette = Palettes.resolve({});
check(palette.panelDay === "#ffffff", "the default colour of the day piece");
check(Calendar.normalizeColour(palette.events) === "#9aa0a6", "the default colour of the events box");
check(Calendar.normalizeColour("not a colour") === null, "invalid colours are rejected");

let chosen = Palettes.resolve({ panelDay: "#123456" });
check(chosen.panelDay === "#123456", "a colour setting is used");
check(chosen.events === Palettes.DEFAULTS.events, "the other roles keep their defaults");

let time = GLib.DateTime.new_local(2026, 11, 28, 9, 30, 0);
check(time.format("%A") === "Saturday", "GLib formats the weekday");
check(time.format("%B") === "November", "GLib formats the month");

if (failures > 0) {
    printerr("gjs import check: " + failures + " failure(s)");
    imports.system.exit(1);
}

print("gjs import check: ok");
