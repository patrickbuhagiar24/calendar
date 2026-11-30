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

["pad2", "isoWeekNumber", "sameDay", "dateKey",
 "buildMonth", "parseFormat", "normalizeColour", "withAlpha"].forEach((name) => {
    check(typeof Calendar[name] === "function", "calendar.js exports " + name + "()");
});
check(Array.isArray(Calendar.TOKEN_NAMES), "calendar.js exports TOKEN_NAMES");
check(Array.isArray(Palettes.ROLES), "palettes.js exports ROLES");
check(typeof Palettes.CUSTOM_COLOUR_KEYS === "object", "palettes.js exports CUSTOM_COLOUR_KEYS");
check(typeof Palettes.resolve === "function", "palettes.js exports resolve()");
check(typeof Palettes.DEFAULTS === "object", "palettes.js exports DEFAULTS");
check(!("SCHEMES" in Palettes), "there are no colour schemes to resolve");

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
let november = Calendar.buildMonth(2026, 10, 0);
equal(november.length, 5, "November 2026 needs five rows when weeks start on Sunday");
equal(november[0][0].day, 1, "November 2026 grid starts on the 1st");
equal(november[0][0].inMonth, true, "1 November 2026 is in the displayed month");
equal(november[4][6].day, 5, "the last week of the November 2026 grid runs into December");
equal(november[4][6].inMonth, false, "5 December 2026 is outside November");

let inMonth = 0;
november.forEach((week) => {
    equal(week.length, 7, "every week has seven days");
    week.forEach((day) => { if (day.inMonth) inMonth++; });
});
equal(inMonth, 30, "November 2026 has 30 in-month days");

// February 2026 starts on a Sunday; Monday-first grids need the previous week.
let february = Calendar.buildMonth(2026, 1, 1);
equal(february[0][0].day, 26, "Monday-first February 2026 starts on 26 January");
equal(february[0][0].inMonth, false, "26 January 2026 is outside February");
equal(february.length, 5, "February 2026 needs five rows when weeks start on Monday");

// Leap year: February 2024 has 29 days.
let leap = Calendar.buildMonth(2024, 1, 0);
let leapDays = 0;
leap.forEach((week) => week.forEach((day) => { if (day.inMonth) leapDays++; }));
equal(leapDays, 29, "February 2024 has 29 days");

// Week numbers are consistent with isoWeekNumber for every cell.
let july = Calendar.buildMonth(2026, 6, 1);
july.forEach((week) => week.forEach((day) => {
    equal(day.weekNumber, Calendar.isoWeekNumber(day.date), "grid week number matches ISO week for " + day.date.toDateString());
}));

// Math sanity for a six row month (August 2026 starts on Saturday, 31 days).
let august = Calendar.buildMonth(2026, 7, 0);
equal(august.length, 6, "August 2026 needs six rows");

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

Palettes.ROLES.forEach((role) => {
    check(Calendar.normalizeColour(Palettes.DEFAULTS[role]) !== null,
        "role " + role + " has a default colour");
});

/* The panel is coloured by the rows of the format, so its roles have a colour
 * but no setting; the window and the grid keep one setting each. */
const panelRoles = Palettes.ROLES.filter((role) => role.indexOf("panel") === 0);
const windowRoles = Palettes.ROLES.filter((role) => role.indexOf("panel") !== 0);
equal(panelRoles.length, 17, "the panel has seventeen colour roles");
windowRoles.forEach((role) => {
    check(typeof Palettes.CUSTOM_COLOUR_KEYS[role] === "string",
        "the window role " + role + " has a colour setting");
});
panelRoles.forEach((role) => {
    check(!(role in Palettes.CUSTOM_COLOUR_KEYS), "the panel role " + role + " has no setting of its own");
});

Object.keys(Palettes.CUSTOM_COLOUR_KEYS).forEach((role) => {
    check(Palettes.ROLES.indexOf(role) !== -1, "colour setting " + role + " maps to a known role");
});
equal(Object.keys(Palettes.CUSTOM_COLOUR_KEYS).length, windowRoles.length,
    "every window role has exactly one colour setting");

/* The palette is the settings, role by role, with the defaults behind them. */
let defaultPalette = Palettes.resolve({});
Palettes.ROLES.forEach((role) => {
    equal(defaultPalette[role], Palettes.DEFAULTS[role], "the default palette colours " + role);
    let colour = Calendar.normalizeColour(defaultPalette[role]);
    check(colour !== null, "the default colour of " + role + " is valid (" + defaultPalette[role] + ")");
});

let settingPalette = Palettes.resolve({ panelDay: "#123456", events: "red" });
equal(settingPalette.panelDay, "#123456", "a colour setting is used as it is set");
equal(settingPalette.events, "red", "a colour setting can be any value the applet accepts");
equal(settingPalette.panelText, Palettes.DEFAULTS.panelText,
    "a role that is not in the settings keeps its default");

let emptyPalette = Palettes.resolve(null);
equal(emptyPalette.panelMonth, Palettes.DEFAULTS.panelMonth, "no settings at all gives the defaults");

/* ------------------------------------------------------ the piece rows */

const rowSchema = JSON.parse(fs.readFileSync(SCHEMA_PATH, "utf8"));
const rowColumns = {};
rowSchema["panel-format-parts"].columns.forEach((column) => {
    rowColumns[column.id] = column;
});

equal(Object.keys(rowColumns).join(","), "piece,size,weight",
    "a row of the list is the piece and its shape; its colour is a button");
check(!Object.prototype.hasOwnProperty.call(rowSchema, "section-token-fonts"),
    "the separate font per token section is gone");

Calendar.TOKEN_NAMES.forEach((token) => {
    check(!Object.prototype.hasOwnProperty.call(rowSchema, "token-" + token + "-font-size"),
        "no font size setting for " + token);
    check(!Object.prototype.hasOwnProperty.call(rowSchema, "token-" + token + "-font-weight"),
        "no font weight setting for " + token);
});

/* Every piece of the format that can be coloured has a colour button of its
 * own, and the list holds no colour at all: the panel is coloured the way the
 * calendar window is, with a button for each part. */
const colourKeys = Object.keys(rowSchema).filter((key) =>
    rowSchema[key].type === "colorchooser" && key.indexOf("panel-colour-") === 0);
const symbolKeys = Object.keys(rowSchema).filter((key) =>
    rowSchema[key].type === "colorchooser" && key.indexOf("symbol-colour-") === 0);

const colourTokens = Calendar.TOKEN_NAMES.filter((token) => token !== "newline");
equal(colourKeys.length, colourTokens.length,
    "there is one colour button for every token of the format");
colourTokens.forEach((token) => {
    check(colourKeys.indexOf("panel-colour-" + token) !== -1,
        "the token " + token + " has a colour button");
});
check(Array.isArray(Palettes.SYMBOLS) && Palettes.SYMBOLS.length === 32,
    "palettes.js lists the symbols that can be coloured");
Palettes.SYMBOLS.forEach((symbol) => {
    check(symbolKeys.indexOf("symbol-colour-" + symbol.name) !== -1,
        "the symbol " + JSON.stringify(symbol.char) + " has a colour button");
});
equal(symbolKeys.length, Palettes.SYMBOLS.length,
    "there is one colour button for every symbol");
equal(colourKeys.filter((key) => key === "panel-colour-newline").length, 0,
    "the line break has no colour, because it draws nothing");

[...colourKeys, ...symbolKeys].forEach((key) => {
    const info = rowSchema[key];
    check(Calendar.normalizeColour(info.default) !== null, key + " starts as a real colour");
    check(typeof info.description === "string" && info.description.length > 0,
        key + " says which piece it colours");
    check(!info.dependency, key + " is never hidden");
});

check(!("colour" in rowColumns), "the list holds no colour of its own");
rowSchema["panel-format-parts"].default.forEach((row) => {
    check(!("colour" in row), "the default row " + describePiece(row.piece) + " holds no colour");
});

/* Every piece of the default format can be coloured: a default row is either a
 * token with a button or a symbol with a button. */
rowSchema["panel-format-parts"].default.forEach((row) => {
    const known = colourKeys.some((key) => "{" + key.slice("panel-colour-".length) + "}" === row.piece) ||
        Palettes.SYMBOLS.some((symbol) => symbol.char === row.piece);
    check(known || row.piece.trim() === "",
        "the default row " + describePiece(row.piece) + " has a colour button");
});

function describePiece(piece) {
    return JSON.stringify(piece);
}

/* The size is a percentage of the panel font, the weight the same four values
 * the panel font weight has. */
equal(rowColumns.size.type, "integer", "the size is a spin button, like the panel font size");
equal(rowColumns.size.default, 0, "a new row keeps the panel font size");
equal(rowColumns.size.step, 5, "the size moves in fives");
equal(rowColumns.size.units, "%", "the size is a percentage of the panel font");
check(rowColumns.size.min < 0 && rowColumns.size.max > 0, "the size can grow and shrink");
equal(rowColumns.size.min, -90, "the smallest size still leaves a tenth of the panel font");
equal(rowColumns.size.max, 400, "the largest size is five times the panel font");
equal(Object.keys(rowColumns.weight.options).filter((name) => name !== "").join(","),
    "Theme default,Normal,Bold,Light", "the weight column offers the four weights");
equal(Object.keys(rowColumns.weight.options)[0], "",
    "the weight column can hold no weight at all either");
equal(rowColumns.weight.default, "theme", "a new row uses the panel weight");

/* Panel text position. */
const align = rowSchema["panel-text-align"];
equal(align.type, "combobox", "the panel text position is a drop down");
equal(Object.keys(align.options).join(","), "Left,Centre,Right", "the position has three choices");
equal(align.default, "left", "the panel text starts on the left");

const separatorRoles = ["panelComma", "panelDot", "panelDash", "panelSlash", "panelColon", "panelOtherSeparator"];
separatorRoles.forEach((role) => {
    check(Palettes.ROLES.indexOf(role) !== -1, "palettes.js offers the " + role + " role");
    check(Calendar.normalizeColour(Palettes.DEFAULTS[role]) !== null, "the default colours " + role);
});

/* ------------------------------------------------------- schema consistency */

const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, "utf8"));
const settingsKeys = Object.keys(schema).filter((key) => schema[key].type !== "section");

Object.keys(Palettes.CUSTOM_COLOUR_KEYS).forEach((role) => {
    const key = Palettes.CUSTOM_COLOUR_KEYS[role];
    check(Object.prototype.hasOwnProperty.call(schema, key), "schema defines " + key);
    equal(schema[key].type, "colorchooser", key + " uses a colour chooser");
    equal(schema[key].dependency, undefined, key + " is always shown");
    check(Calendar.normalizeColour(schema[key].default) !== null, key + " default is a valid colour");
    equal(schema[key].default, Palettes.DEFAULTS[role], key + " starts at the default of " + role);
});

const colourSettings = settingsKeys.filter((key) => schema[key].type === "colorchooser");
const windowColourSettings = colourSettings.filter((key) => key.indexOf("custom-") === 0);
equal(windowColourSettings.length, windowRoles.length,
    "every part of the window has one colour chooser");
equal(colourSettings.length,
    windowRoles.length + colourTokens.length + Palettes.SYMBOLS.length,
    "the colour choosers are the parts of the window and every piece of the panel");

/* The panel is not coloured behind the back of its buttons: no setting of the
 * list, and no hidden switch anywhere. */
panelRoles.forEach((role) => {
    const key = "custom-" + role.replace(/([A-Z])/g, "-$1").toLowerCase() + "-colour";
    check(!Object.prototype.hasOwnProperty.call(schema, key),
        "the panel role " + role + " has no setting of its own (" + key + ")");
});

/* The scheme is gone: the settings are the palette, and the switch that used
 * to turn them on is gone with it. */
check(!("colour-scheme" in schema), "there is no colour scheme setting");
check(!("custom-colours" in schema), "there is no colour-everything switch");

/* Every token parses, and every token is a piece of the format. */
equal(new Set(Calendar.TOKEN_NAMES).size, Calendar.TOKEN_NAMES.length, "token names are unique");
Calendar.TOKEN_NAMES.forEach((token) => {
    const segments = Calendar.parseSegments("{" + token + "}");
    check(segments.length === 1 && segments[0].type === "token" && segments[0].name === token,
        "{" + token + "} parses as one token");
    check(Object.values(schema["panel-format-parts"].columns[0].options).indexOf("{" + token + "}") !== -1,
        "schema can add the " + token + " token to the format");
});

check(Calendar.TOKEN_NAMES.indexOf("percent") !== -1, "the percent token exists");
check(Calendar.TOKEN_NAMES.indexOf("newline") !== -1, "the newline token exists");
equal(Calendar.parseSegments("{percent}{newline}").length, 2, "percent and newline parse as tokens");

const formatList = schema["panel-format-parts"];
check(!("panel-format" in schema), "the typed panel format is gone; the list is the format");
equal(formatList.type, "list", "the panel date format is a list of pieces");
equal(formatList.columns.length, 3, "the list has a column for the piece, its size and its weight");
equal(formatList.columns.map((column) => column.id).join(","), "piece,size,weight",
    "the columns are the piece, its size and its weight");
equal(formatList.columns[0].id, "piece", "the column is a piece");
equal(formatList.columns[0].type, "string", "a piece is a string");

const pieceOptions = formatList.columns[0].options;
Calendar.TOKEN_NAMES.forEach((token) => {
    check(Object.values(pieceOptions).indexOf("{" + token + "}") !== -1,
        "the list can add the " + token + " token");
    equal(pieceOptions[token], "{" + token + "}", "the list labels " + token + " by name");
});

/* A single symbol is shown as the character it is, not as the name of the
 * character; the pieces that have no character of their own keep a name. */
[",", ".", "-", "/", ":", "?", "!", "|", "%", "[", "]", "_", "+", "*"].forEach((symbol) => {
    check(Object.prototype.hasOwnProperty.call(pieceOptions, symbol),
        "the symbol " + JSON.stringify(symbol) + " is shown as itself");
});
equal(pieceOptions["space"], " ", "the space piece is named, because a space cannot be seen");
equal(pieceOptions["newline"], "{newline}", "a line break is named, because a break cannot be seen");
/* A space is a piece of its own, so no piece is a character and a space
 * written together: such a pair hid its space and read as a duplicate. */
["comma and space", "full stop and space", "slash and space"].forEach((name) => {
    check(!Object.prototype.hasOwnProperty.call(pieceOptions, name),
        "the list offers no " + name + " piece");
});
[", ", ". ", "/ "].forEach((value) => {
    check(Object.values(pieceOptions).indexOf(value) === -1,
        "no piece is the text " + JSON.stringify(value));
});
/* Every symbol there is can be added, not only the ones a format happens to
 * use: the list is the alphabet of a format. */
const everySymbol = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
Array.from(everySymbol).forEach((symbol) => {
    equal(pieceOptions[symbol], symbol,
        "the list offers the symbol " + JSON.stringify(symbol) + " as itself");
});

/* Two pieces that look the same in a drop down read as duplicates, so a name
 * that hides a space never sits next to the character it hides. */
const labels = Object.keys(pieceOptions);
equal(new Set(labels).size, labels.length, "no two pieces share a label");
const visible = labels.map((label) => label.trim());
equal(new Set(visible).size, visible.length, "no two labels look the same either");

[",", ".", "-", "/", ":", " ", "?", "!", "\\", "[", "]", "_", "+", "*", "|", "%"].forEach((symbol) => {
    check(Object.values(pieceOptions).indexOf(symbol) !== -1, "the list can add the symbol " + symbol);
});

equal(formatList.default.map((row) => row.piece).join(""), "{weekday-short}, {day} {month-short}",
    "the list default is the default panel format");
formatList.default.forEach((row) => {
    check(Object.values(pieceOptions).indexOf(row.piece) !== -1,
        "the default row " + describePiece(row.piece) + " is a piece the list can show");
});
check(formatList.default.every((row) => typeof row.piece === "string"), "every default row is a piece");
check(Array.isArray(formatList.default), "the list default is a list of rows");

/* ------------------------------------------------------------------ report */

console.log(checks + " checks, " + failures + " failure(s)");

if (failures > 0) process.exit(1);
