#!/usr/bin/env node
/* Unit tests for the pure modules of the Colcal applet.
 *
 * The modules are loaded into a Node VM context exactly the way GJS imports
 * them (top level `var`s and functions become properties of the module), so
 * this also proves that everything the applet uses is actually exported.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const APPLET_DIR = path.join(__dirname, "..", "applet", "colcal@patrickbuhagiar24");
const SCHEMA_PATH = path.join(APPLET_DIR, "settings-schema.json");

function loadModule(file) {
    const context = vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(APPLET_DIR, file), "utf8"), context, { filename: file });
    return context;
}

const Calendar = loadModule("calendar.js");
const Palettes = loadModule("palettes.js");

let failures = 0;
let checks = 0;

function check(condition, message) {
    checks++;
    if (!condition) {
        failures++;
        console.error("FAIL: " + message);
    }
}

function equal(actual, expected, message) {
    check(actual === expected, message + " (expected " + JSON.stringify(expected) + ", got " + JSON.stringify(actual) + ")");
}

function throwsNot(fn, message) {
    try {
        fn();
        check(true, message);
    } catch (error) {
        check(false, message + " (threw " + error + ")");
    }
}

/* ------------------------------------------------------------------ module */

["pad2", "isoWeekNumber", "sameDay", "dateKey", "parseHolidays", "findHoliday",
 "buildMonth", "parseFormat", "normalizeColour", "withAlpha"].forEach((name) => {
    check(typeof Calendar[name] === "function", "calendar.js exports " + name + "()");
});
check(Array.isArray(Calendar.TOKEN_NAMES), "calendar.js exports TOKEN_NAMES");
check(Array.isArray(Palettes.ROLES), "palettes.js exports ROLES");
check(typeof Palettes.CUSTOM_COLOUR_KEYS === "object", "palettes.js exports CUSTOM_COLOUR_KEYS");
check(typeof Palettes.resolve === "function", "palettes.js exports resolve()");
check(Array.isArray(Palettes.SCHEMES), "palettes.js exports SCHEMES");

/* -------------------------------------------------------------------- dates */

equal(Calendar.pad2(4), "04", "pad2 pads single digits");
equal(Calendar.pad2(42), "42", "pad2 leaves two digits alone");
equal(Calendar.dateKey(new Date(2026, 10, 5)), "2026-11-05", "dateKey is padded and stable");
check(Calendar.sameDay(new Date(2026, 10, 28, 1), new Date(2026, 10, 28, 23)), "sameDay ignores the time");
check(!Calendar.sameDay(new Date(2026, 10, 28), new Date(2026, 10, 27)), "sameDay detects different days");

equal(Calendar.isoWeekNumber(new Date(2026, 0, 1)), 1, "2026-01-01 is ISO week 1");
equal(Calendar.isoWeekNumber(new Date(2024, 11, 30)), 1, "2024-12-30 is ISO week 1 of 2025");
equal(Calendar.isoWeekNumber(new Date(2023, 0, 1)), 52, "2023-01-01 belongs to ISO week 52 of 2022");
equal(Calendar.isoWeekNumber(new Date(2021, 0, 4)), 1, "2021-01-04 is ISO week 1");
equal(Calendar.isoWeekNumber(new Date(2026, 10, 28)), 48, "2026-11-28 is ISO week 48");

/* -------------------------------------------------------------- month grid */

// November 2026 starts on a Sunday and has 30 days.
let november = Calendar.buildMonth(2026, 10, 0, [6, 0], []);
equal(november.length, 5, "November 2026 needs five rows when weeks start on Sunday");
equal(november[0][0].day, 1, "November 2026 grid starts on the 1st");
equal(november[0][0].inMonth, true, "1 November 2026 is in the displayed month");
equal(november[4][6].day, 5, "the last week of the November 2026 grid runs into December");
equal(november[4][6].inMonth, false, "5 December 2026 is outside November");
equal(november[0][0].isWeekend, true, "Sunday is a weekend day");
equal(november[0][6].isWeekend, true, "Saturday is a weekend day");
equal(november[0][1].isWeekend, false, "Monday is not a weekend day");

let inMonth = 0;
november.forEach((week) => {
    equal(week.length, 7, "every week has seven days");
    week.forEach((day) => { if (day.inMonth) inMonth++; });
});
equal(inMonth, 30, "November 2026 has 30 in-month days");

// February 2026 starts on a Sunday; Monday-first grids need the previous week.
let february = Calendar.buildMonth(2026, 1, 1, [6, 0], []);
equal(february[0][0].day, 26, "Monday-first February 2026 starts on 26 January");
equal(february[0][0].inMonth, false, "26 January 2026 is outside February");
equal(february.length, 5, "February 2026 needs five rows when weeks start on Monday");

// Leap year: February 2024 has 29 days.
let leap = Calendar.buildMonth(2024, 1, 0, [6, 0], []);
let leapDays = 0;
leap.forEach((week) => week.forEach((day) => { if (day.inMonth) leapDays++; }));
equal(leapDays, 29, "February 2024 has 29 days");

// Week numbers are consistent with isoWeekNumber for every cell.
let july = Calendar.buildMonth(2026, 6, 1, [6, 0], []);
july.forEach((week) => week.forEach((day) => {
    equal(day.weekNumber, Calendar.isoWeekNumber(day.date), "grid week number matches ISO week for " + day.date.toDateString());
}));

// Math sanity for a six row month (August 2026 starts on Saturday, 31 days).
let august = Calendar.buildMonth(2026, 7, 0, [6, 0], []);
equal(august.length, 6, "August 2026 needs six rows");

/* ---------------------------------------------------------------- holidays */

let holidays = Calendar.parseHolidays("12-25:Christmas Day\n2026-08-17:Independence Day, 01-01");
equal(holidays.length, 3, "three holidays parsed");
equal(holidays[0].month, 12, "Christmas month parsed");
equal(holidays[0].day, 25, "Christmas day parsed");
equal(holidays[0].year, null, "Christmas repeats every year");
equal(holidays[0].name, "Christmas Day", "Christmas name parsed");
equal(holidays[1].year, 2026, "one off holiday keeps its year");
equal(holidays[2].name, "", "unnamed holiday is allowed");

equal(Calendar.parseHolidays("13-40").length, 0, "invalid month/day is ignored");
equal(Calendar.parseHolidays("nonsense").length, 0, "nonsense is ignored");
equal(Calendar.parseHolidays("").length, 0, "empty list is empty");
equal(Calendar.parseHolidays("02-29").length, 1, "29 February is accepted as a recurring date");

let christmas = Calendar.findHoliday(holidays, new Date(2026, 11, 25));
equal(christmas && christmas.name, "Christmas Day", "findHoliday finds recurring holidays");
equal(Calendar.findHoliday(holidays, new Date(2026, 7, 17)).name, "Independence Day", "findHoliday finds one off holidays");
equal(Calendar.findHoliday(holidays, new Date(2026, 7, 18)), null, "findHoliday returns null for normal days");

let oneOff = Calendar.parseHolidays("2026-12-25:Only 2026");
equal(Calendar.findHoliday(oneOff, new Date(2026, 11, 25)).name, "Only 2026", "one off holiday matches its year");
equal(Calendar.findHoliday(oneOff, new Date(2027, 11, 25)), null, "one off holiday does not repeat");

let december = Calendar.buildMonth(2026, 11, 0, [6, 0], holidays);
let christmasCell = null;
december.forEach((week) => week.forEach((day) => {
    if (day.inMonth && day.day === 25) christmasCell = day;
}));
check(christmasCell !== null && christmasCell.holiday !== null, "buildMonth attaches holidays to cells");

/* ---------------------------------------------------------------- colours */

equal(Calendar.normalizeColour("#ff0000"), "#ff0000", "hex colours pass through");
equal(Calendar.normalizeColour("#F0A"), "#F0A", "short hex colours pass through");
equal(Calendar.normalizeColour("#11223344"), "#11223344", "eight digit hex colours pass through");
equal(Calendar.normalizeColour("rgb(1, 2, 3)"), "rgb(1, 2, 3)", "rgb() passes through");
equal(Calendar.normalizeColour("rgba(1, 2, 3, 0.5)"), "rgba(1, 2, 3, 0.5)", "rgba() passes through");
equal(Calendar.normalizeColour("Red"), "red", "named colours are lower cased");
equal(Calendar.normalizeColour("transparent"), "transparent", "transparent is allowed");
equal(Calendar.normalizeColour("inherit"), null, "inherit falls back to the theme");
equal(Calendar.normalizeColour(""), null, "empty colour falls back to the theme");
equal(Calendar.normalizeColour(null), null, "null colour falls back to the theme");
equal(Calendar.normalizeColour("not a colour"), null, "garbage falls back to the theme");
equal(Calendar.normalizeColour("hsl(120, 50%, 50%)"), "hsl(120, 50%, 50%)", "hsl() passes through");
equal(Calendar.withAlpha("#ff0000", 0.5), "rgba(255, 0, 0, 0.5)", "withAlpha converts hex colours");
equal(Calendar.withAlpha("rgb(0, 128, 255)", 0.25), "rgba(0, 128, 255, 0.25)", "withAlpha converts rgb colours");

/* ----------------------------------------------------------------- formats */

let pieces = Calendar.parseFormat("{weekday}, {day} {month-short}");
equal(pieces.length, 5, "format splits into text and tokens");
equal(pieces[0].type, "token", "format starts with the weekday token");
equal(pieces[0].name, "weekday", "weekday token parsed");
equal(pieces[1].text, ", ", "literal text kept");
equal(pieces[2].name, "day", "day token parsed");
equal(pieces[4].name, "month-short", "month-short token parsed");

let unknown = Calendar.parseFormat("{nope}");
equal(unknown.length, 1, "unknown token is still returned as a token");
equal(unknown[0].name, "nope", "unknown token keeps its name");

equal(Calendar.parseFormat("").length, 0, "empty format has no pieces");
equal(Calendar.parseFormat("{week}").length, 1, "single token format parsed");

/* ------------------------------------------------------------- separators */

equal(Calendar.separatorKind(","), "comma", "comma is its own separator kind");
equal(Calendar.separatorKind(";"), "comma", "semicolon is grouped with the comma");
equal(Calendar.separatorKind("."), "dot", "full stop is its own separator kind");
equal(Calendar.separatorKind("-"), "dash", "hyphen is a dash");
equal(Calendar.separatorKind("_"), "dash", "underscore is grouped with the dash");
equal(Calendar.separatorKind("/"), "slash", "slash is its own separator kind");
equal(Calendar.separatorKind("\\"), "slash", "backslash is grouped with the slash");
equal(Calendar.separatorKind(":"), "colon", "colon is its own separator kind");
equal(Calendar.separatorKind("|"), "other", "other punctuation falls back to the other kind");
equal(Calendar.separatorKind("@"), "other", "at sign falls back to the other kind");
equal(Calendar.separatorKind(" "), null, "spaces are plain text");
equal(Calendar.separatorKind("a"), null, "letters are plain text");
equal(Calendar.separatorKind("7"), null, "digits are plain text");
check(Calendar.SEPARATOR_KINDS.indexOf("comma") !== -1, "SEPARATOR_KINDS lists the comma");
equal(Calendar.SEPARATOR_KINDS.length, 6, "six separator kinds are offered");

let segments = Calendar.parseSegments("{weekday-short}, {day} {month-short}");
equal(segments.length, 6, "segments split tokens, separators and text");
equal(segments[0].type, "token", "segment 0 is the weekday token");
equal(segments[1].type, "separator", "segment 1 is a separator");
equal(segments[1].kind, "comma", "the comma has its own kind");
equal(segments[1].text, ",", "the separator keeps its text");
equal(segments[2].type, "text", "the space after the comma is plain text");
equal(segments[2].text, " ", "the plain text run is the space");
equal(segments[3].name, "day", "segment 3 is the day token");
equal(segments[4].text, " ", "the space before the month is plain text");
equal(segments[5].name, "month-short", "segment 5 is the month token");

segments = Calendar.parseSegments("{year}-{month-num-2}-{day-2}");
equal(segments.filter((segment) => segment.kind === "dash").length, 2, "both dashes are separators");
equal(segments.filter((segment) => segment.type === "token").length, 3, "three tokens survive the split");

segments = Calendar.parseSegments("{time} | {week}");
equal(segments.length, 5, "spaces around a separator stay separate text runs");
equal(segments[2].kind, "other", "a pipe is an other separator");
equal(segments[2].text, "|", "the pipe keeps its text");
equal(segments[1].text, " ", "the space before the pipe stays plain text");

segments = Calendar.parseSegments("{day} at {month}");
equal(segments.length, 3, "words around tokens stay one text run");
equal(segments[1].text, " at ", "the text run keeps its words and spaces");

equal(Calendar.parseSegments("").length, 0, "empty format has no segments");
equal(Calendar.parseSegments("{nope}").length, 1, "an unknown token is still a token segment");

/* ---------------------------------------------------------------- palettes */

check(Palettes.SCHEMES.length >= 6, "at least six colour schemes are offered");
check(Palettes.SCHEMES.indexOf("custom") !== -1, "custom scheme is offered");
check(Palettes.SCHEMES.indexOf("theme") !== -1, "theme scheme is offered");

Palettes.ROLES.forEach((role) => {
    check(typeof Palettes.CUSTOM_COLOUR_KEYS[role] === "string", "role " + role + " has a custom colour setting");
});

Object.keys(Palettes.CUSTOM_COLOUR_KEYS).forEach((role) => {
    check(Palettes.ROLES.indexOf(role) !== -1, "custom colour setting " + role + " maps to a known role");
});

Palettes.SCHEMES.forEach((scheme) => {
    if (scheme === "custom") return;
    let palette = Palettes.resolve(scheme, {});
    Palettes.ROLES.forEach((role) => {
        check(Object.prototype.hasOwnProperty.call(palette, role), scheme + " defines role " + role);
        let colour = Calendar.normalizeColour(palette[role]);
        if (palette[role] !== null) {
            check(colour !== null, scheme + " role " + role + " is a valid colour (" + palette[role] + ")");
        }
    });
});

let themePalette = Palettes.resolve("theme", {});
Palettes.ROLES.forEach((role) => {
    equal(themePalette[role], null, "theme scheme leaves " + role + " to the theme");
});

let customPalette = Palettes.resolve("custom", { panelDay: "#123456", grid: "red" });
equal(customPalette.panelDay, "#123456", "custom scheme uses the custom value");
equal(customPalette.grid, "red", "custom scheme uses the custom value for grid lines");
equal(customPalette.panelText, null, "unset custom values fall back to the theme");

let unknownScheme = Palettes.resolve("does-not-exist", {});
equal(unknownScheme.panelText, null, "unknown scheme falls back to the theme palette");

/* -------------------------------------------------- panel token fonts */

const fontSchema = JSON.parse(fs.readFileSync(SCHEMA_PATH, "utf8"));

Calendar.TOKEN_NAMES.forEach((token) => {
    const sizeKey = "token-" + token + "-font-size";
    const weightKey = "token-" + token + "-font-weight";
    check(Object.prototype.hasOwnProperty.call(fontSchema, sizeKey), "schema defines " + sizeKey);
    check(Object.prototype.hasOwnProperty.call(fontSchema, weightKey), "schema defines " + weightKey);
    equal(fontSchema[sizeKey].default, 0, sizeKey + " defaults to the panel font size");
    equal(fontSchema[weightKey].default, "theme", weightKey + " defaults to the theme weight");
    check(fontSchema[weightKey].options["Bold"] === "bold", weightKey + " offers bold");
    check(fontSchema[weightKey].options["Light"] === "light", weightKey + " offers light");
});

const separatorRoles = ["panelComma", "panelDot", "panelDash", "panelSlash", "panelColon", "panelOtherSeparator"];
separatorRoles.forEach((role) => {
    check(Palettes.ROLES.indexOf(role) !== -1, "palettes.js offers the " + role + " role");
    check(Palettes.SCHEMES.every((scheme) => scheme === "custom" || scheme === "theme" ||
        Palettes.presetFor(scheme)[role] !== undefined), "every preset colours " + role);
});

/* ------------------------------------------------------- schema consistency */

const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, "utf8"));
const settingsKeys = Object.keys(schema).filter((key) => schema[key].type !== "section");

Palettes.ROLES.forEach((role) => {
    const key = Palettes.CUSTOM_COLOUR_KEYS[role];
    check(Object.prototype.hasOwnProperty.call(schema, key), "schema defines " + key);
    equal(schema[key].type, "colorchooser", key + " uses a colour chooser");
    equal(schema[key].dependency, "custom-colours", key + " is only shown when colouring everything");
    check(Calendar.normalizeColour(schema[key].default) !== null, key + " default is a valid colour");
});

const colourSettings = settingsKeys.filter((key) => schema[key].type === "colorchooser");
equal(colourSettings.length, Palettes.ROLES.length, "every colour chooser is backed by a palette role");

/* The default palette of the applet must match the defaults in the schema. */
Palettes.ROLES.forEach((role) => {
    equal(Palettes.presetFor("mint-dark")[role], schema[Palettes.CUSTOM_COLOUR_KEYS[role]].default,
        "custom default for " + role + " matches the Mint dark palette");
});

/* Every token parses, and every token has a font size and weight setting. */
equal(new Set(Calendar.TOKEN_NAMES).size, Calendar.TOKEN_NAMES.length, "token names are unique");
Calendar.TOKEN_NAMES.forEach((token) => {
    const segments = Calendar.parseSegments("{" + token + "}");
    check(segments.length === 1 && segments[0].type === "token" && segments[0].name === token,
        "{" + token + "} parses as one token");
    check(Object.prototype.hasOwnProperty.call(schema, "token-" + token + "-font-size"),
        "schema has a font size for " + token);
    check(Object.prototype.hasOwnProperty.call(schema, "token-" + token + "-font-weight"),
        "schema has a font weight for " + token);
});

check(Calendar.TOKEN_NAMES.indexOf("percent") !== -1, "the percent token exists");
check(Calendar.TOKEN_NAMES.indexOf("newline") !== -1, "the newline token exists");
equal(Calendar.parseSegments("{percent}{newline}").length, 2, "percent and newline parse as tokens");

const panelTooltip = schema["panel-format"].tooltip;
Calendar.TOKEN_NAMES.forEach((token) => {
    check(panelTooltip.indexOf("{" + token + "}") !== -1,
        "the panel format tooltip documents " + token);
});

/* The format builder helpers. */
equal(Calendar.appendPiece("", "{day}"), "{day}", "appending to an empty format works");
equal(Calendar.appendPiece("{day}", ". "), "{day}. ", "separators are appended as given");
equal(Calendar.removeLastPiece("{weekday}, {day}"), "{weekday}, ", "backspace removes a whole token");
equal(Calendar.removeLastPiece("{weekday}, "), "{weekday},", "backspace removes one character otherwise");
equal(Calendar.removeLastPiece("{day-2}"), "", "tokens with digits are removed as a whole");
equal(Calendar.removeLastPiece("Sat"), "Sa", "plain text loses its last character");

/* Pieces can be counted, moved and removed one at a time. */
equal(JSON.stringify(Calendar.splitPieces("{day}, {month-short}")),
    JSON.stringify(["{day}", ",", " ", "{month-short}"]), "splitPieces keeps every piece on its own");
equal(Calendar.splitPieces("").length, 0, "an empty format has no pieces");
equal(Calendar.moveTokenStep("{day}-{month}", 0, 1), "{month}-{day}", "a token moves right");
equal(Calendar.moveTokenStep("{day}-{month}", 1, -1), "{month}-{day}", "a token moves left");
equal(Calendar.moveTokenStep("{day}-{month}", 0, -1), "{day}-{month}", "the first token stays put");
equal(Calendar.moveTokenStep("{day}-{month}", 1, 1), "{day}-{month}", "the last token stays put");
equal(Calendar.moveTokenStep("{day}-{month}", 9, 1), "{day}-{month}", "a token outside the format is ignored");
equal(Calendar.moveTokenTo("{day}-{month}", 1, 0), "{month}-{day}", "a token can be dropped at the front");
equal(Calendar.moveTokenTo("{day}-{month}", 0, 1), "{month}-{day}", "a token can be dropped at the end");
equal(Calendar.moveTokenTo("{day}-{month}", 1, 1), "{day}-{month}", "dropping a token on itself changes nothing");
equal(Calendar.moveTokenTo("{day}, {month}", 1, 0), "{month}, {day}",
    "the separators stay where they are when a token moves");
equal(Calendar.moveTokenTo("{year}-{month}-{day}", 2, 0), "{day}-{year}-{month}",
    "a token can move over two others");
equal(Calendar.movePieceStep("{day}, {month}", 1, 1), "{day} ,{month}",
    "a separator swaps with the piece next to it");
equal(Calendar.movePieceStep("{day} ,{month}", 2, -1), "{day}, {month}", "the separator swaps back");
equal(Calendar.movePieceStep("{day}, {month}", 0, -1), "{day}, {month}", "the first piece stays put");
equal(Calendar.movePieceStep("{day}, {month}", 3, 1), "{day}, {month}", "the last piece stays put");
equal(Calendar.movePieceStep("{day}", 5, 1), "{day}", "a piece outside the format is ignored");
equal(Calendar.tokenOrdinal("{day}-{month}", 2), 1, "tokenOrdinal counts the tokens before a piece");
equal(Calendar.tokenOrdinal("{day}-{month}", 0), 0, "the first piece is token zero");
equal(Calendar.pieceIndexOfToken("{day}-{month}", 1), 2, "pieceIndexOfToken finds the token piece");
equal(Calendar.pieceIndexOfToken("{day}-{month}", 4), -1, "pieceIndexOfToken reports a missing token");
equal(Calendar.removePieceAt("{day}-{month}", 1), "{day}{month}", "a piece can be removed");
equal(Calendar.removePieceAt("{day}", 5), "{day}", "removing outside the format changes nothing");
equal(Calendar.moveTokenTo("{day}", 0, 0), "{day}", "a one token format cannot move");
equal(Calendar.moveTokenTo("", 0, 0), "", "an empty format cannot move");
equal(Calendar.moveTokenTo("{day}-{month}", 7, 0), "{day}-{month}", "a drop from outside the format is ignored");
equal(Calendar.moveTokenTo("{day}-{month}", 0, 7), "{day}-{month}", "a drop onto nothing is ignored");
equal(Calendar.splitPieces(Calendar.removePieceAt("{day}-{month}", 1)).length, 2,
    "removing leaves the other pieces alone");

/* hasToken keeps the format builder from adding a token twice. */
check(Calendar.hasToken("{day}:{minute}", "day"), "hasToken finds a token in the format");
check(!Calendar.hasToken("{day}", "minute"), "hasToken ignores a token that is not there");
check(!Calendar.hasToken("day", "day"), "hasToken does not count plain text");
check(!Calendar.hasToken("", "day"), "hasToken handles an empty format");

/* formatToParts feeds the settings list widget. */
equal(JSON.stringify(Calendar.formatToParts("{day}:{minute}")),
    JSON.stringify([{ piece: "{day}" }, { piece: ":" }, { piece: "{minute}" }]),
    "a format becomes list rows");
equal(JSON.stringify(Calendar.formatToParts("")), "[]", "an empty format has no rows");
equal(Calendar.formatToParts("{weekday-short}, {day}").map((row) => row.piece).join(""),
    "{weekday-short}, {day}", "joining the rows gives the format back");

const listSetting = schema["panel-format-parts"];
equal(listSetting.type, "list", "the format can be built from a list in the settings window");
equal(listSetting.columns[0].type, "string", "the list column stores strings");
check(Object.keys(listSetting.columns[0].options).length >= 32,
    "the list offers every token and the usual separators");
equal(listSetting.columns[0].options.comma, ",", "the list can add a plain comma");
equal(listSetting.columns[0].options.day, "{day}", "the list labels a token by its name");
equal(listSetting.columns[0].options["question mark"], "?", "the list can add a question mark");
check(!("{day}" in listSetting.columns[0].options), "the list does not label a token with braces");
equal(listSetting.columns[0].options["full stop"], ".", "the list can add a plain full stop");
equal(listSetting.columns[0].options["comma and space"], ", ",
    "the list can still add a comma with a space");
equal(listSetting.default.map((row) => row.piece).join(""),
    schema["panel-format"].default, "the list default matches the default format");

const schemes = schema["colour-scheme"].options;
check(!Object.values(schemes).includes("custom"), "the scheme combobox only lists presets");
equal(Object.keys(schemes).length, 5, "the scheme combobox lists five presets");
equal(schema["custom-colours"].type, "switch", "the colour-everything control is a switch");
equal(schema["custom-colours"].default, false, "colouring everything is off by default");

/* ------------------------------------------------------------------ report */

console.log(checks + " checks, " + failures + " failure(s)");

if (failures > 0) process.exit(1);
