/* Colcal - calendar helpers.
 *
 * This module intentionally has no Cinnamon or GJS imports so it can be
 * exercised by the Node test-suite in tests/logic.test.js.
 *
 * Everything here is deterministic and locale independent; the applet adds
 * localised day names on top with GLib.DateTime#format().
 */

const MSECS_IN_DAY = 24 * 60 * 60 * 1000;

/* Every token understood in the panel format and in the popup header format. */
var TOKEN_NAMES = [
    "weekday", "weekday-short", "weekday-num",
    "day", "day-2", "day-of-year",
    "month", "month-short", "month-num", "month-num-2",
    "year", "year-2",
    "week", "week-sun", "week-mon",
    "hour-24", "hour-12", "hour-12-unpadded", "minute", "second", "nanoseconds",
    "ampm", "ampm-lower",
    "time", "locale-time", "locale-date", "locale-datetime", "timezone",
    "percent", "newline"
];

/* Separator kinds that can be coloured independently in the panel format.
 * Everything that is not a token, not a letter or digit and not a space falls
 * into one of these groups, so a comma can be red while a full stop is green. */
var SEPARATOR_KINDS = ["comma", "dot", "dash", "slash", "colon", "other"];

const NAMED_COLOURS = [
    "transparent", "black", "white", "red", "green", "blue", "yellow",
    "orange", "purple", "pink", "brown", "gray", "grey", "silver", "gold",
    "teal", "navy", "maroon", "olive", "lime", "aqua", "cyan", "magenta",
    "fuchsia", "coral", "crimson", "indigo", "violet", "salmon", "khaki",
    "beige", "ivory", "lavender", "turquoise", "tan", "plum", "orchid",
    "azure", "mintcream", "whitesmoke", "lightgray", "lightgrey",
    "darkgray", "darkgrey", "dimgray", "dimgrey", "slategray", "slategrey"
];

const HEX_COLOUR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COLOUR_RE = /^rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(?:,\s*[\d.]+%?\s*)?\)$/i;
const HSL_COLOUR_RE = /^hsla?\(\s*[\d.]+(?:deg)?\s*,\s*[\d.]+%\s*,\s*[\d.]+%\s*(?:,\s*[\d.]+%?\s*)?\)$/i;

function pad2(value) {
    return value < 10 ? "0" + value : String(value);
}

function isLeapYear(year) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year, month) {
    /* month is 0 based, like Date#getMonth(). */
    return new Date(year, month + 1, 0).getDate();
}

function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate();
}

function dateKey(date) {
    return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
}

/* ISO-8601 week number (weeks start on Monday, week 1 holds the first
 * Thursday of the year). */
function isoWeekNumber(date) {
    let target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    let dayNumber = (target.getUTCDay() + 6) % 7;
    target.setUTCDate(target.getUTCDate() - dayNumber + 3);

    let firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
    let firstDayNumber = (firstThursday.getUTCDay() + 6) % 7;
    firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNumber + 3);

    return 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * MSECS_IN_DAY));
}

function isValidDate(year, month, day) {
    /* year may be null (recurring date); month is 1 based. */
    if (!(month >= 1 && month <= 12)) return false;
    if (!(day >= 1 && day <= 31)) return false;
    let probe = year === null || year === undefined ? 2000 : year;
    return day <= daysInMonth(probe, month - 1);
}

/* Parse the "holiday dates" text setting.
 *
 * Accepted entries (separated by commas, semicolons or new lines):
 *   12-25               recurring every 25 December
 *   12-25:Christmas     recurring with a name
 *   2026-08-17:Independence Day
 */
function parseHolidays(text) {
    let holidays = [];
    if (text === null || text === undefined) return holidays;

    let parts = String(text).split(/[\n,;]+/);
    for (let i = 0; i < parts.length; i++) {
        let entry = parts[i].trim();
        if (!entry) continue;

        let datePart = entry;
        let name = "";
        let colon = entry.indexOf(":");
        if (colon !== -1) {
            datePart = entry.slice(0, colon).trim();
            name = entry.slice(colon + 1).trim();
        }

        let year = null;
        let month = 0;
        let day = 0;

        let full = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(datePart);
        if (full) {
            year = parseInt(full[1], 10);
            month = parseInt(full[2], 10);
            day = parseInt(full[3], 10);
        } else {
            let recurring = /^(\d{1,2})-(\d{1,2})$/.exec(datePart);
            if (!recurring) continue;
            month = parseInt(recurring[1], 10);
            day = parseInt(recurring[2], 10);
        }

        if (!isValidDate(year, month, day)) continue;

        holidays.push({
            year: year,
            month: month,
            day: day,
            name: name
        });
    }

    return holidays;
}

/* Returns the matching holiday entry or null. */
function findHoliday(holidays, date) {
    if (!holidays || !holidays.length) return null;

    let month = date.getMonth() + 1;
    let day = date.getDate();
    let year = date.getFullYear();

    let recurring = null;
    for (let i = 0; i < holidays.length; i++) {
        let holiday = holidays[i];
        if (holiday.month !== month || holiday.day !== day) continue;
        if (holiday.year === year) return holiday;
        if (holiday.year === null) recurring = recurring || holiday;
    }
    return recurring;
}

/* Build the day grid for one month.
 *
 * weekStart    0 = Sunday ... 6 = Saturday
 * weekendDays  array of weekday numbers that count as weekend
 * holidays     array returned by parseHolidays()
 *
 * Returns an array of weeks, each an array of day objects:
 *   { date, day, month, year, weekday, inMonth, isWeekend,
 *     weekNumber, holiday }
 */
function buildMonth(year, month, weekStart, weekendDays, holidays) {
    let first = new Date(year, month, 1);
    let offset = ((first.getDay() - weekStart) % 7 + 7) % 7;
    let total = offset + daysInMonth(year, month);
    let rows = Math.ceil(total / 7);

    let weekend = weekendDays || [];
    let parsedHolidays = holidays || [];
    let weeks = [];

    for (let row = 0; row < rows; row++) {
        let week = [];
        for (let column = 0; column < 7; column++) {
            let date = new Date(year, month, 1 - offset + row * 7 + column);
            week.push({
                date: date,
                day: date.getDate(),
                month: date.getMonth(),
                year: date.getFullYear(),
                weekday: date.getDay(),
                inMonth: date.getMonth() === month && date.getFullYear() === year,
                isWeekend: weekend.indexOf(date.getDay()) !== -1,
                weekNumber: isoWeekNumber(date),
                holiday: findHoliday(parsedHolidays, date)
            });
        }
        weeks.push(week);
    }

    return weeks;
}

/* Split a format string into literal text pieces and {token} pieces.
 *
 * Unknown tokens are returned as tokens too so the caller can decide how to
 * render them (the applet shows them verbatim, which makes typos obvious).
 */
function parseFormat(format) {
    let source = typeof format === "string" ? format : "";
    let pieces = [];
    let pattern = /\{([A-Za-z0-9-]+)\}/g;
    let lastIndex = 0;
    let match;

    while ((match = pattern.exec(source)) !== null) {
        if (match.index > lastIndex) {
            pieces.push({ type: "text", text: source.slice(lastIndex, match.index) });
        }
        pieces.push({ type: "token", name: match[1].toLowerCase() });
        lastIndex = match.index + match[0].length;
    }

    if (lastIndex < source.length) {
        pieces.push({ type: "text", text: source.slice(lastIndex) });
    }

    return pieces;
}

/* Which colour group a separator character belongs to.
 *
 * Returns null for letters, digits and spaces: those are drawn in the plain
 * text colour, because a coloured space cannot be seen. */
function separatorKind(character) {
    if (character === " " || character === "\t" || character === "\u00a0") return null;

    switch (character) {
    case ",":
    case ";":
        return "comma";
    case ".":
        return "dot";
    case "-":
    case "_":
        return "dash";
    case "/":
    case "\\":
        return "slash";
    case ":":
        return "colon";
    default:
        break;
    }

    if ((character >= "0" && character <= "9") ||
        (character >= "A" && character <= "Z") ||
        (character >= "a" && character <= "z")) {
        return null;
    }

    return "other";
}

/* Split the panel format into tokens, runs of plain text and runs of
 * separators, so every piece can be given its own colour and font.
 *
 * The result is a list of:
 *   { type: "token", name: "day" }
 *   { type: "separator", kind: "comma", text: "," }
 *   { type: "text", text: " at " }
 */
function parseSegments(format) {
    let segments = [];
    let pieces = parseFormat(format);

    for (let i = 0; i < pieces.length; i++) {
        let piece = pieces[i];

        if (piece.type === "token") {
            segments.push({ type: "token", name: piece.name });
            continue;
        }

        let text = String(piece.text === undefined || piece.text === null ? "" : piece.text);
        let index = 0;

        while (index < text.length) {
            let kind = separatorKind(text.charAt(index));
            let start = index;

            while (index < text.length && separatorKind(text.charAt(index)) === kind) {
                index++;
            }

            let run = text.slice(start, index);
            if (kind === null) {
                let previous = segments[segments.length - 1];
                if (previous && previous.type === "text") {
                    previous.text += run;
                } else {
                    segments.push({ type: "text", text: run });
                }
            } else {
                segments.push({ type: "separator", kind: kind, text: run });
            }
        }
    }

    return segments;
}

/* The panel format builder appends pieces to the format and removes the last
 * one again; a token is removed as a whole, anything else one character at a
 * time. */
function appendPiece(format, piece) {
    return String(format === undefined || format === null ? "" : format) + String(piece);
}

/* The format as one entry per piece, exactly as it is written. */
function splitPieces(format) {
    let segments = parseSegments(format);
    let pieces = [];

    for (let i = 0; i < segments.length; i++) {
        let segment = segments[i];

        if (segment.type === "token") pieces.push("{" + segment.name + "}");
        else if (segment.text) pieces.push(segment.text);
    }

    return pieces;
}

/* How many tokens come before this piece?  The first token is 0. */
function tokenOrdinal(format, pieceIndex) {
    let pieces = splitPieces(format);
    let tokens = 0;

    for (let i = 0; i < pieces.length && i < pieceIndex; i++) {
        if (isTokenPiece(pieces[i])) tokens++;
    }

    return tokens;
}

/* Where is the n-th token in the list of pieces? */
function pieceIndexOfToken(format, tokenIndex) {
    let pieces = splitPieces(format);
    let tokens = 0;

    for (let i = 0; i < pieces.length; i++) {
        if (!isTokenPiece(pieces[i])) continue;
        if (tokens === tokenIndex) return i;
        tokens++;
    }

    return -1;
}

function isTokenPiece(piece) {
    return typeof piece === "string" && piece.charAt(0) === "{" && piece.charAt(piece.length - 1) === "}";
}

/* Swap one piece with the piece next to it, for separators. */
function movePieceStep(format, index, delta) {
    let pieces = splitPieces(format);
    let target = index + delta;

    if (index < 0 || index >= pieces.length) return format;
    if (target < 0 || target >= pieces.length) return format;

    let piece = pieces[index];
    pieces[index] = pieces[target];
    pieces[target] = piece;

    return pieces.join("");
}

/* Move a token to another token position.  The separators are glue that stays
 * where it is, so moving {day} in "{day}, {month}" gives "{month}, {day}". */
function moveTokenTo(format, from, to) {
    let pieces = splitPieces(format);
    let tokens = [];
    let layout = [];

    for (let i = 0; i < pieces.length; i++) {
        if (isTokenPiece(pieces[i])) {
            layout.push({ token: tokens.length });
            tokens.push(pieces[i]);
            continue;
        }

        layout.push({ text: pieces[i] });
    }

    if (from < 0 || from >= tokens.length) return format;
    if (to < 0 || to >= tokens.length) return format;
    if (from === to) return format;

    let token = tokens.splice(from, 1)[0];
    tokens.splice(to, 0, token);

    let result = "";
    for (let i = 0; i < layout.length; i++) {
        result += layout[i].token === undefined ? layout[i].text : tokens[layout[i].token];
    }

    return result;
}

/* Move a token one position left or right. */
function moveTokenStep(format, tokenIndex, delta) {
    return moveTokenTo(format, tokenIndex, tokenIndex + delta);
}

/* Drop one piece of the format. */
function removePieceAt(format, index) {
    let pieces = splitPieces(format);

    if (index < 0 || index >= pieces.length) return format;

    pieces.splice(index, 1);
    return pieces.join("");
}

/* Is this token already part of the format? */
function hasToken(format, name) {
    let segments = parseSegments(format);

    for (let i = 0; i < segments.length; i++) {
        if (segments[i].type === "token" && segments[i].name === name) return true;
    }

    return false;
}

/* Split a format string into list rows for the settings list widget. */
function formatToParts(format) {
    let segments = parseSegments(format);
    let parts = [];

    for (let i = 0; i < segments.length; i++) {
        let segment = segments[i];

        if (segment.type === "token") {
            parts.push({ piece: "{" + segment.name + "}" });
        } else if (segment.text) {
            parts.push({ piece: segment.text });
        }
    }

    return parts;
}

function removeLastPiece(format) {
    let text = String(format === undefined || format === null ? "" : format);
    if (!text.length) return text;

    let match = text.match(/\{[A-Za-z0-9-]+\}$/);
    if (match) return text.slice(0, text.length - match[0].length);

    return text.slice(0, text.length - 1);
}

/* Validate a colour string coming from a settings value.
 *
 * Returns something St's CSS parser understands, or null when the role should
 * simply inherit the theme colour. */
function normalizeColour(value) {
    if (value === null || value === undefined) return null;

    let text = String(value).trim();
    if (!text) return null;

    let lower = text.toLowerCase();
    if (lower === "inherit" || lower === "default" || lower === "theme") return null;

    if (HEX_COLOUR_RE.test(text)) return text;
    if (RGB_COLOUR_RE.test(text)) return text;
    if (HSL_COLOUR_RE.test(text)) return text;
    if (NAMED_COLOURS.indexOf(lower) !== -1) return lower;

    return null;
}

/* Blend a colour towards transparency, used for hover/soft backgrounds.
 * Only #rrggbb and rgb()/rgba() inputs are handled; anything else passes
 * through untouched. */
function withAlpha(value, alpha) {
    let colour = normalizeColour(value);
    if (!colour) return null;

    let hex = /^#([0-9a-f]{6})$/i.exec(colour);
    if (hex) {
        let rgb = parseInt(hex[1], 16);
        return "rgba(" + ((rgb >> 16) & 255) + ", " + ((rgb >> 8) & 255) + ", " + (rgb & 255) + ", " + alpha + ")";
    }

    let rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(colour);
    if (rgbMatch) {
        return "rgba(" + rgbMatch[1] + ", " + rgbMatch[2] + ", " + rgbMatch[3] + ", " + alpha + ")";
    }

    return null;
}
