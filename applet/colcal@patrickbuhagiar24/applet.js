/* Colcal
 *
 * A Cinnamon panel applet for Linux Mint.
 *
 * Every piece of the panel date format and every part of the calendar window
 * has its own colour role, so the whole calendar can be coloured exactly the
 * way the user wants it.
 */

const Applet = imports.ui.applet;
const PopupMenu = imports.ui.popupMenu;
const Settings = imports.ui.settings;
const St = imports.gi.St;
const GLib = imports.gi.GLib;
const Clutter = imports.gi.Clutter;
const Pango = imports.gi.Pango;
const Cinnamon = imports.gi.Cinnamon;

/* Cinnamon 6.6 loads sibling modules through require(), the same way its own
 * calendar applet does.  Extension.getCurrentExtension() only exists in 6.8. */
const Calendar = require("./calendar");
const Palettes = require("./palettes");

const UUID = "colcal@patrickbuhagiar24";

const TOKEN_ROLES = {
    "weekday": "panelWeekday",
    "weekday-short": "panelWeekday",
    "weekday-num": "panelWeekday",
    "day": "panelDay",
    "day-2": "panelDay",
    "day-of-year": "panelDay",
    "month": "panelMonth",
    "month-short": "panelMonth",
    "month-num": "panelMonth",
    "month-num-2": "panelMonth",
    "year": "panelYear",
    "year-2": "panelYear",
    "week": "panelWeek",
    "week-sun": "panelWeek",
    "week-mon": "panelWeek",
    "hour-24": "panelHour",
    "hour-12": "panelHour",
    "hour-12-unpadded": "panelHour",
    "minute": "panelMinute",
    "second": "panelSecond",
    "nanoseconds": "panelSecond",
    "ampm": "panelAmpm",
    "ampm-lower": "panelAmpm",
    "time": "panelTime",
    "locale-time": "panelTime",
    "locale-date": "panelText",
    "locale-datetime": "panelText",
    "timezone": "panelText",
    "percent": "panelText",
    "newline": "panelText"
};

/* Tokens that need the clock and tokens that change every second. */
const TIME_TOKENS = [
    "hour-24", "hour-12", "hour-12-unpadded", "minute", "second", "nanoseconds",
    "ampm", "ampm-lower", "time", "locale-time", "locale-datetime"
];

const SECOND_TOKENS = ["second", "nanoseconds", "locale-time", "locale-datetime"];

/* Every other token is a plain strftime conversion, the same codes the Cinnamon
 * spices strftime reference lists. */
const TOKEN_STRFTIME = {
    "day-of-year": "%j",
    "week-sun": "%U",
    "week-mon": "%W",
    "weekday-num": "%w",
    "hour-24": "%H",
    "hour-12": "%I",
    "hour-12-unpadded": "%l",
    "minute": "%M",
    "second": "%S",
    "nanoseconds": "%N",
    "ampm": "%p",
    "ampm-lower": "%P",
    "locale-time": "%X",
    "locale-date": "%x",
    "locale-datetime": "%c",
    "timezone": "%Z"
};

const SEPARATOR_ROLES = {
    "comma": "panelComma",
    "dot": "panelDot",
    "dash": "panelDash",
    "slash": "panelSlash",
    "colon": "panelColon",
    "other": "panelOtherSeparator"
};

/* The colour buttons of the panel: one for every token of the format and one
 * for every symbol a piece can hold.  The panel is coloured the way the window
 * is coloured - a button for each part - and the list holds only the pieces. */
const PANEL_COLOUR_LIST = (() => {
    let list = [];

    for (let i = 0; i < Calendar.TOKEN_NAMES.length; i++) {
        let token = Calendar.TOKEN_NAMES[i];
        if (token === "newline") continue;
        list.push({
            key: Palettes.tokenColourKey(token),
            token: token,
            role: TOKEN_ROLES[token] || "panelText"
        });
    }

    for (let i = 0; i < Palettes.SYMBOLS.length; i++) {
        let symbol = Palettes.SYMBOLS[i];
        list.push({
            key: Palettes.symbolColourKey(symbol.name),
            char: symbol.char,
            role: SEPARATOR_ROLES[Calendar.separatorKind(symbol.char)] || "panelOtherSeparator"
        });
    }

    return list;
})();

const PANEL_COLOUR_INDEX = (() => {
    let byToken = {};
    let byChar = {};

    for (let i = 0; i < PANEL_COLOUR_LIST.length; i++) {
        if (PANEL_COLOUR_LIST[i].token) byToken[PANEL_COLOUR_LIST[i].token] = i;
        if (PANEL_COLOUR_LIST[i].char) byChar[PANEL_COLOUR_LIST[i].char] = i;
    }

    return { byToken: byToken, byChar: byChar };
})();

/* The calendar window draws its header with the colours of the panel: a token
 * that is in the panel format uses the colour of its row there.  The header
 * itself is the month and the year of the month that is being looked at. */
const HEADER_FORMAT = "{month-num} {month} {year}";

/* The {time} token: hours and minutes, the way a clock without seconds reads.
 * A token that wants seconds is {second}, and {hour-24}, {minute} or {hour-12}
 * build any other shape the format needs. */
const TIME_FORMAT = "%H:%M";

/* When the panel holds more than one token of the same role, the fuller one
 * wins: a panel with both {weekday} and {weekday-short} colours the weekday
 * names of the window like {weekday} does. */
const TOKEN_PREFERENCE = {
    panelText: ["locale-date", "locale-datetime", "timezone", "percent"],
    panelWeekday: ["weekday", "weekday-short", "weekday-num"],
    panelDay: ["day", "day-2", "day-of-year"],
    panelMonth: ["month", "month-short", "month-num", "month-num-2"],
    panelYear: ["year", "year-2"],
    panelWeek: ["week", "week-sun", "week-mon"],
    panelTime: ["time", "locale-time"],
    panelHour: ["hour-24", "hour-12", "hour-12-unpadded"],
    panelMinute: ["minute"],
    panelSecond: ["second", "nanoseconds"],
    panelAmpm: ["ampm", "ampm-lower"]
};

/* "{month-short}" -> "month-short", anything else -> null. */
function tokenNameOf(piece) {
    let text = String(piece);
    if (text.length < 3) return null;
    if (text.charAt(0) !== "{" || text.charAt(text.length - 1) !== "}") return null;

    let name = text.slice(1, -1);
    return name.indexOf("{") === -1 && name.indexOf("}") === -1 ? name : null;
}

/* The format used when the list of pieces is empty. */
const DEFAULT_PANEL_FORMAT = "{weekday-short}, {day} {month-short}";

/* A piece with no appearance of its own: the role colour, the panel font. */
/* The size of a piece is a percentage of the panel font, the same number the
 * size column of the settings list shows: 0 keeps the panel font, 60 draws the
 * piece 60 per cent larger, -20 draws it 20 per cent smaller. */
const SIZE_MIN = -90;
const SIZE_MAX = 400;
const LOOK_DEFAULTS = { size: 0, weight: "theme" };

/* Panel text position, as the settings window spells it. */
const PANEL_ALIGN = { left: "left", center: "center", right: "right" };

/* Air between the cells of the month: a calendar whose numbers touch the lines
 * and each other is harder to read than one with room around them. */
const GRID_COLUMN_SPACING = 4;
const GRID_ROW_SPACING = 4;

/* A month is drawn in six rows of weeks whether it needs them or not: a month
 * of five weeks gets an empty sixth row, so the window keeps one height and the
 * calendar never jumps from month to month. */
const MONTH_ROWS = 6;

const FONT_WEIGHTS = {
    "theme": "",
    "normal": "400",
    "bold": "700",
    "light": "300"
};

class ColcalApplet extends Applet.Applet {
    constructor(orientation, panelHeight, instanceId) {
        super(orientation, panelHeight, instanceId);

        this._orientation = orientation;
        /* Applet.Applet defines _panelHeight as a getter only, so the value
         * handed to main() is kept in our own field. */
        this._panelHeightPx = panelHeight;

        this._viewMonth = null;
        this._clockSourceId = 0;
        this._todayKey = "";
        this._palette = {};
        this._tokenLabels = [];
        this._panelBox = null;
        this._menuContent = null;
        this._usesTime = false;
        this._usesSeconds = false;

        this.setAllowedLayout(Applet.AllowedLayout.BOTH);

        this._settings = new Settings.AppletSettings(this, UUID, instanceId);
        this._bindSettings();
        this._syncPieces();

        this._refreshPalette();
        this._initMenu();
        this._buildPanel();
        this._updateClock();
        this._scheduleClock();
    }

    /* ---------------------------------------------------------------- settings */

    _bindSettings() {
        let settings = this._settings;

        settings.bind("panel-format-parts", "panelFormatParts", () => this._onPanelChanged());
        settings.bind("panel-font-size", "panelFontSize", () => this._applyPanelStyle());
        settings.bind("panel-font-weight", "panelFontWeight", () => this._applyPanelStyle());
        settings.bind("panel-text-align", "panelTextAlign", () => this._onPanelChanged());

        /* One colour setting per role: the applet is drawn with exactly these
         * colours, there is no scheme on top of them. */
        for (let i = 0; i < Palettes.ROLES.length; i++) {
            let role = Palettes.ROLES[i];
            let key = Palettes.CUSTOM_COLOUR_KEYS[role];
            if (!key) continue;
            settings.bind(key, "custom_" + role, () => this._refreshPalette());
        }

        /* One colour button for every piece of the format: the panel is
         * coloured the way the window is, and the list has no colour of its
         * own left in it. */
        for (let i = 0; i < PANEL_COLOUR_LIST.length; i++) {
            settings.bind(PANEL_COLOUR_LIST[i].key, "panelColour" + i, () => this._onPanelChanged());
        }

        settings.bind("week-start", "weekStart", () => this._onCalendarChanged());
        settings.bind("popup-radius", "popupRadius", () => this._onCalendarChanged());
        settings.bind("popup-font-size", "popupFontSize", () => this._onCalendarChanged());
    }

    _customColourValues() {
        let values = {};
        for (let i = 0; i < Palettes.ROLES.length; i++) {
            let role = Palettes.ROLES[i];
            let property = "custom_" + role;
            values[role] = property in this ? this[property] : null;
        }
        return values;
    }

    _refreshPalette() {
        let raw = Palettes.resolve(this._customColourValues());
        let palette = {};

        for (let i = 0; i < Palettes.ROLES.length; i++) {
            let role = Palettes.ROLES[i];
            palette[role] = Calendar.normalizeColour(raw[role]);
        }

        this._palette = palette;

        this._applyPanelStyle();
        this._applyTokenStyles();
        this._applyPopupChrome();
        if (this.menu && this.menu.isOpen) this._renderPopup();
    }

    /* ------------------------------------------------------------------- panel */

    _isVertical() {
        return this._orientation === St.Side.LEFT || this._orientation === St.Side.RIGHT;
    }

    _buildPanel() {
        if (this._panelBox) {
            this._panelBox.destroy();
            this._panelBox = null;
        }

        this._panelBox = new St.BoxLayout({
            style_class: "cc-panel",
            vertical: this._isVertical()
        });

        this.actor.add(this._panelBox, { y_align: St.Align.MIDDLE, y_fill: false });

        this._rebuildPanelContent();
    }

    _rebuildPanelContent() {
        if (!this._panelBox) return;

        this._panelBox.destroy_all_children();
        this._tokenLabels = [];
        this._usesTime = false;
        this._usesSeconds = false;

        /* One row of the settings list is one piece: the piece itself and how
         * it looks.  A {newline} piece ends a panel row. */
        let pieces = this._panelPieces();
        let rows = [[]];

        for (let i = 0; i < pieces.length; i++) {
            if (pieces[i].piece === "{newline}") {
                rows.push([]);
                continue;
            }

            rows[rows.length - 1].push(pieces[i]);
        }

        let stacked = rows.length > 1;
        this._panelBox.vertical = stacked || this._isVertical();

        for (let r = 0; r < rows.length; r++) {
            let container = new St.BoxLayout({ style_class: "cc-panel-row" });
            this._panelBox.add(container,
                { y_align: St.Align.MIDDLE, y_fill: false, x_fill: true });

            if (this._panelTextAlign() !== "left") {
                container.add(this._spacer(), { y_fill: true });
            }

            if (!rows[r].length) {
                container.add(new St.Label({ text: " ", style_class: "cc-text" }),
                    { y_align: St.Align.MIDDLE, y_fill: false });
            }

            for (let p = 0; p < rows[r].length; p++) {
                let piece = rows[r][p];
                this._addPanelRow(Calendar.parseSegments(piece.piece), container, piece);
            }

            if (this._panelTextAlign() === "center") {
                container.add(this._spacer(), { y_fill: true });
            }
        }

        this._applyTokenStyles();
        this._applyPanelStyle();
    }

    /* Left, centre or right of the widest row. */
    _panelTextAlign() {
        let align = this.panelTextAlign;
        if (align === PANEL_ALIGN.center || align === PANEL_ALIGN.right) return align;
        return PANEL_ALIGN.left;
    }

    /* Empty space that pushes the text of a row away from its edge. */
    _spacer() {
        return new St.Widget({ style_class: "cc-panel-spacer", x_expand: true });
    }

    /* The rows of the format list, with their appearance filled in. */
    _panelPieces() {
        let parts = this.panelFormatParts;
        let pieces = [];

        if (parts && typeof parts.length === "number" && parts.length) {
            for (let i = 0; i < parts.length; i++) {
                let row = parts[i] || {};
                let piece = row.piece;

                if (piece === undefined || piece === null || piece === "") continue;

                /* A piece that draws nothing has nothing to colour, size or
                 * weigh: whatever a settings file of an older version says, the
                 * space between two things and the break of a row are drawn with
                 * the look they would have without a row of their own. */
                let blank = this._isBlankPiece(piece);

                pieces.push({
                    piece: String(piece),
                    size: blank ? LOOK_DEFAULTS.size : (Number(row.size) || LOOK_DEFAULTS.size),
                    weight: blank ? LOOK_DEFAULTS.weight : (row.weight || LOOK_DEFAULTS.weight)
                });
            }
        }

        if (pieces.length) return pieces;

        return this._piecesFromText(DEFAULT_PANEL_FORMAT);
    }

    /* A written format as a list of pieces, for the default format. */
    _piecesFromText(text) {
        let segments = Calendar.parseSegments(text);
        let pieces = [];

        for (let i = 0; i < segments.length; i++) {
            let segment = segments[i];
            let piece = segment.type === "token" ? "{" + segment.name + "}" : segment.text;
            if (!piece) continue;

            pieces.push({
                piece: piece,
                size: LOOK_DEFAULTS.size,
                weight: LOOK_DEFAULTS.weight
            });
        }

        return pieces;
    }

    _addPanelRow(segments, container, look) {
        for (let i = 0; i < segments.length; i++) {
            let segment = segments[i];

            if (segment.type === "token") {
                if (Calendar.TOKEN_NAMES.indexOf(segment.name) === -1) {
                    this._addPanelLabel("{" + segment.name + "}", "cc-text", "panelText", null,
                        container, look, this._palette.panelText);
                    continue;
                }

                if (TIME_TOKENS.indexOf(segment.name) !== -1) this._usesTime = true;
                if (SECOND_TOKENS.indexOf(segment.name) !== -1) this._usesSeconds = true;

                this._addPanelLabel("", "cc-token",
                    TOKEN_ROLES[segment.name] || "panelText", segment.name, container, look,
                    this._tokenColour(segment.name));
                continue;
            }

            if (segment.type === "separator") {
                let role = SEPARATOR_ROLES[segment.kind] || "panelOtherSeparator";
                let text = segment.text;

                /* A run of symbols is drawn one symbol at a time, because every
                 * symbol has a colour button of its own. */
                if (text.length === 1) {
                    this._addPanelLabel(text, "cc-separator", role, null, container, look,
                        this._symbolColour(text));
                    continue;
                }

                for (let c = 0; c < text.length; c++) {
                    this._addPanelLabel(text.charAt(c), "cc-separator", role, null, container, look,
                        this._symbolColour(text.charAt(c)));
                }
                continue;
            }

            this._addPanelLabel(segment.text, "cc-text", "panelText", null, container, look,
                this._palette.panelText);
        }
    }

    _addPanelLabel(text, styleClass, role, token, container, look, colour) {
        if (!text && !token) return;

        let label = new St.Label({
            text: text,
            style_class: styleClass,
            y_align: Clutter.ActorAlign.CENTER
        });
        label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;

        this._tokenLabels.push({
            label: label,
            role: role,
            token: token,
            colour: colour || null,
            look: look || LOOK_DEFAULTS
        });
        (container || this._panelBox).add(label, { y_align: St.Align.MIDDLE, y_fill: false });
    }

    _applyPanelStyle() {
        if (!this._panelBox) return;

        let styles = [];

        let size = Number(this.panelFontSize);
        if (size > 0) styles.push("font-size: " + size + "px");

        let weight = FONT_WEIGHTS[this.panelFontWeight];
        if (weight) styles.push("font-weight: " + weight);

        this._panelBox.set_style(styles.join("; "));
    }

    /* Every label of the panel carries the appearance of its own row: the
     * colour, the size as a percentage of the panel font, and the weight.
     * "theme" means "what the piece would be without a row of its own". */
    _applyTokenStyles() {
        for (let i = 0; i < this._tokenLabels.length; i++) {
            let entry = this._tokenLabels[i];
            let look = entry.look || LOOK_DEFAULTS;
            let styles = [];

            let colour = entry.colour || this._palette[entry.role];
            if (colour) styles.push("color: " + colour);

            let size = Number(look.size) || 0;
            if (size) styles.push("font-size: " + Math.max(10, 100 + size) + "%");

            let weight = FONT_WEIGHTS[look.weight || "theme"];
            if (weight) styles.push("font-weight: " + weight);

            entry.label.set_style(styles.length ? styles.join("; ") + ";" : "");
        }
    }

    /* The value of one colour button of the panel, as it is stored. */
    _panelColourValue(index) {
        let value = index === undefined ? null : this["panelColour" + index];
        return value === undefined || value === null ? "" : String(value);
    }

    /* The colour of one piece: the colour of its button, or the colour its role
     * starts with when the button holds nothing or something that is no colour. */
    _panelColourOf(index, role) {
        let colour = this._cleanColour(this._panelColourValue(index));
        if (!colour) return this._palette[role] || null;

        /* A role name is a colour too, for a settings file written before the
         * colours were chosen one by one. */
        if (this._palette[colour] !== undefined && this._palette[colour] !== null) {
            return this._palette[colour];
        }

        return colour;
    }

    /* The colour of a token of the format, wherever it is drawn: the panel date
     * and the header of the window are the same date in the same colour. */
    _tokenColour(token) {
        return this._panelColourOf(PANEL_COLOUR_INDEX.byToken[token],
            TOKEN_ROLES[token] || "panelText");
    }

    /* The colour of one symbol of the format. */
    _symbolColour(character) {
        let role = SEPARATOR_ROLES[Calendar.separatorKind(character)] || "panelOtherSeparator";
        return this._panelColourOf(PANEL_COLOUR_INDEX.byChar[character], role);
    }

    /* The colour the window draws a kind of date text with: the colour of the
     * piece of that role that the panel holds, the fuller token first, and the
     * colour the role starts with when the panel holds no piece of that role. */
    _panelRoleColour(role) {
        let order = TOKEN_PREFERENCE[role] || [];
        let pieces = this._panelPieces();

        for (let i = 0; i < order.length; i++) {
            let wanted = "{" + order[i] + "}";
            for (let p = 0; p < pieces.length; p++) {
                if (pieces[p].piece === wanted) return this._tokenColour(order[i]);
            }
        }

        for (let i = 0; i < pieces.length; i++) {
            let name = tokenNameOf(pieces[i].piece);
            if (name && TOKEN_ROLES[name] === role) return this._tokenColour(name);
        }

        return this._palette[role];
    }

    /* The colour of a token of the header, which is the colour of the same token
     * in the panel. */
    _panelColourFor(token) {
        if (!token) return this._panelTextColour();
        return this._tokenColour(token);
    }

    /* The number of the month in the header.
     *
     * A panel that holds {month-num} or {month-num-2} decides the colour of the
     * number, exactly like every other token.  A panel that holds neither has
     * nothing to say about it, so the number takes the colour this window keeps
     * for it: a colour button of its own in the settings. */
    _monthNumberColour() {
        let pieces = this._panelPieces();
        for (let i = 0; i < pieces.length; i++) {
            let name = tokenNameOf(pieces[i].piece);
            if (name === "month-num" || name === "month-num-2") return this._tokenColour(name);
        }

        return this._palette.monthNumber;
    }

    /* The colour of the plain text of the panel: the words and the spaces a
     * format can hold around its pieces.  A space draws nothing, so this is the
     * colour of the text role itself. */
    _panelTextColour() {
        return this._palette.panelText;
    }

    _colourStyle(role) {
        let colour = this._palette[role];
        return colour ? "color: " + colour + ";" : "";
    }

    /* The panel date format, built from the pieces in the settings window. */
    _panelFormatText() {
        let pieces = this._panelPieces();
        let text = "";

        for (let i = 0; i < pieces.length; i++) text += pieces[i].piece;

        return text || DEFAULT_PANEL_FORMAT;
    }

    /* A piece that draws nothing: the space between two pieces and the break of
     * a row.  These carry no colour, no size and no weight, and the settings list
     * keeps those three empty for them. */
    _isBlankPiece(piece) {
        if (piece === undefined || piece === null) return true;
        let text = String(piece);
        if (text === "{newline}" || text === "\n") return true;
        return text.trim() === "";
    }

    /* Every row of the settings list, in the shape the list expects.
     *
     * The three look columns are strings, so a row can hold no value at all, and
     * a blank piece is given no value: the applet writes the list back whenever a
     * row says otherwise, which is what keeps those menus from taking a value
     * for a piece that has nothing to show. */
    /* A piece that was a character and a space written together is read as the
     * two pieces it is: the space has a piece of its own, and a pair that hid its
     * space in the list looked like the character beside it. */
    _splitPiece(piece) {
        switch (piece) {
        case ", ":
            return [",", " "];
        case ". ":
            return [".", " "];
        case "/ ":
            return ["/", " "];
        default:
            return null;
        }
    }

    /* A colour written in a row, as a colour: a hex, an rgb() or hsl(), or the
     * name of a colour, in lower case.  Text that is no colour at all is no
     * colour, so the piece falls back to the colour of its role, the way the
     * calendar window does when a part has no colour of its own. */
    _cleanColour(value) {
        let text = value === undefined || value === null ? "" : String(value).trim();
        if (!text) return "";

        let colour = Calendar.normalizeColour(text);
        if (colour) return colour.toLowerCase();

        /* A role name is a colour too: it names one of the palette colours. */
        let wanted = text.toLowerCase();
        let role = Palettes.ROLES.find((name) => name.toLowerCase() === wanted);
        return role || "";
    }

    /* A size written in a row, as a whole number in the range the spin button of
     * the settings window allows. */
    _cleanSize(value) {
        let number = Math.round(Number(value));
        if (!isFinite(number)) return LOOK_DEFAULTS.size;

        return Math.min(SIZE_MAX, Math.max(SIZE_MIN, number));
    }

    /* The look a piece can hold: nothing at all for a piece that draws nothing,
     * the panel font size for a piece that draws and was left without one. */
    _lookFor(piece, size, weight) {
        if (this._isBlankPiece(piece)) return { size: LOOK_DEFAULTS.size, weight: "" };
        return { size: this._cleanSize(size), weight: weight };
    }

    /* The colour button of a piece, if the piece has one. */
    _colourButtonOf(piece) {
        let name = tokenNameOf(piece);
        if (name) {
            let index = PANEL_COLOUR_INDEX.byToken[name];
            return index === undefined ? null : { index: index, key: PANEL_COLOUR_LIST[index].key };
        }

        if (String(piece).length === 1) {
            let index = PANEL_COLOUR_INDEX.byChar[piece];
            return index === undefined ? null : { index: index, key: PANEL_COLOUR_LIST[index].key };
        }

        return null;
    }

    _normalisePieces(parts) {
        let rows = [];
        let moved = [];
        let changed = false;
        let textOf = (value) => (value === undefined || value === null ? "" : String(value));

        /* A colour that used to live in the row moves to the colour button of
         * its piece, once: the list is about the pieces now, and every colour of
         * the panel is a button, the way the window is coloured. */
        let keepColour = (piece, colour) => {
            if (!colour) return;

            let button = this._colourButtonOf(piece);
            let cleaned = this._cleanColour(colour);
            if (!button || !cleaned) return;
            if (cleaned === this._panelColourValue(button.index)) return;

            moved.push({ key: button.key, colour: cleaned });
        };

        for (let i = 0; i < parts.length; i++) {
            let row = parts[i] || {};
            let piece = textOf(row.piece);
            let colour = textOf(row.colour);
            let size = textOf(row.size);
            let weight = textOf(row.weight);

            if (Object.prototype.hasOwnProperty.call(row, "colour")) changed = true;

            let pair = this._splitPiece(piece);
            if (pair) {
                changed = true;
                keepColour(pair[0], colour);
                let look = this._lookFor(pair[0], row.size, weight);
                rows.push({ piece: pair[0], size: look.size, weight: look.weight });
                rows.push({ piece: pair[1], size: LOOK_DEFAULTS.size, weight: "" });
                continue;
            }

            keepColour(piece, colour);

            let look = this._lookFor(piece, row.size, weight);
            let storedSize = Number(row.size);
            if (typeof row.size !== "number" || !isFinite(storedSize) || storedSize !== look.size) {
                changed = true;
            }
            if (look.weight !== weight) changed = true;

            rows.push({ piece: piece, size: look.size, weight: look.weight });
        }

        return { rows: rows, changed: changed, colours: moved };
    }

    /* Put the list right, once, and only when it is not right already. */
    _syncPieces() {
        let parts = this.panelFormatParts;
        if (!parts || typeof parts.length !== "number" || !parts.length) return;
        if (!this._settings || typeof this._settings.setValue !== "function") return;

        let normalised = this._normalisePieces(parts);
        if (!normalised.changed) return;

        try {
            this._settings.setValue("panel-format-parts", normalised.rows);

            for (let i = 0; i < normalised.colours.length; i++) {
                this._settings.setValue(normalised.colours[i].key, normalised.colours[i].colour);
            }
        } catch (error) {
            /* a settings backend that refuses the write leaves the pieces as
             * they are: the list is then only read, never corrected */
        }
    }

    _onPanelChanged() {
        this._syncPieces();
        this._rebuildPanelContent();
        this._updateClock();
        this._scheduleClock();
    }

    _onCalendarChanged() {
        this._applyPopupChrome();
        if (this.menu && this.menu.isOpen) this._renderPopup();
    }

    /* ------------------------------------------------------------------- clock */

    _tokenText(token, date, dateTime) {
        switch (token) {
        case "weekday":
            return dateTime.format("%A");
        case "weekday-short":
            return dateTime.format("%a");
        case "day":
            return String(dateTime.get_day_of_month());
        case "day-2":
            return Calendar.pad2(dateTime.get_day_of_month());
        case "month":
            return dateTime.format("%B");
        case "month-short":
            return dateTime.format("%b");
        case "month-num":
            return String(dateTime.get_month());
        case "month-num-2":
            return Calendar.pad2(dateTime.get_month());
        case "year":
            return String(dateTime.get_year());
        case "year-2":
            return String(dateTime.get_year()).slice(-2);
        case "week":
            return Calendar.pad2(Calendar.isoWeekNumber(date));
        case "time": {
            let format = TIME_FORMAT;
            let text = "";
            try {
                text = dateTime.format(format) || "";
            } catch (error) {
                text = "";
            }
            return text;
        }
        case "percent":
            return "%";
        case "newline":
            return "\n";
        default: {
            let format = TOKEN_STRFTIME[token];
            if (!format) return "{" + token + "}";

            let text = "";
            try {
                text = dateTime.format(format) || "";
            } catch (error) {
                text = "";
            }
            return String(text).trim();
        }
        }
    }

    /* Today, at local midnight, from the same clock Cinnamon hands the panel
     * date: a calendar that says "today" must not disagree with the clock. */
    _today() {
        let now = GLib.DateTime.new_now_local();
        return new Date(now.get_year(), now.get_month() - 1, now.get_day_of_month());
    }

    _updateClock() {
        let now = this._today();
        let dateTime = GLib.DateTime.new_now_local();

        for (let i = 0; i < this._tokenLabels.length; i++) {
            let entry = this._tokenLabels[i];
            if (!entry.token) continue;
            let text = this._tokenText(entry.token, now, dateTime);
            if (entry.label.text !== text) entry.label.set_text(text);
        }

        let key = Calendar.dateKey(now);
        if (key !== this._todayKey) {
            this._todayKey = key;
            this.set_applet_tooltip(
                dateTime.format("%A") + ", " + now.getDate() + " " +
                dateTime.format("%B") + " " + now.getFullYear()
            );
            if (this.menu && this.menu.isOpen) this._renderPopup();
        }
    }

    _scheduleClock() {
        this._clearClock();

        let milliseconds = 30000;
        if (this._usesTime) {
            let seconds = this._usesSeconds;
            milliseconds = seconds ? 1000 : 10000;
        }

        this._clockSourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, milliseconds, () => {
            this._updateClock();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _clearClock() {
        if (this._clockSourceId) {
            GLib.source_remove(this._clockSourceId);
            this._clockSourceId = 0;
        }
    }

    /* -------------------------------------------------------------------- menu */

    _initMenu() {
        this.menu = new Applet.AppletPopupMenu(this, this._orientation);
        this._menuManager = new PopupMenu.PopupMenuManager(this);
        this._menuManager.addMenu(this.menu);

        /* The visible background of a Cinnamon popup lives on the inner
         * "popup-menu-content" box, so our padding, colours and radius are
         * applied there instead of on the outer menu actor. */
        this.menu.box.add_style_class_name("cc-popup");

        this._menuContent = new St.BoxLayout({
            vertical: true,
            style_class: "cc-popup-content"
        });
        this.menu.addActor(this._menuContent);

        this.menu.connect("open-state-changed", (menu, isOpen) => {
            /* The mark of a clicked date belongs to the visit and not to the
             * applet: closing the window forgets it, so the next visit opens on
             * the month of today with no date marked. */
            this._selectedKey = null;

            if (!isOpen) return;

            this._viewMonth = null;
            this._renderPopup();
        });
    }

    _applyPopupChrome() {
        if (!this.menu) return;

        let styles = [];
        let background = this._palette.popupBackground;
        if (background) styles.push("background-color: " + background);

        let radius = Number(this.popupRadius);
        if (radius > 0) styles.push("border-radius: " + radius + "px");

        this.menu.box.set_style(styles.join("; "));
    }

    _renderPopup() {
        if (!this._menuContent) return;

        this._applyPopupChrome();
        this._menuContent.destroy_all_children();

        let size = Number(this.popupFontSize);
        this._menuContent.set_style(size > 0 ? "font-size: " + size + "px;" : "");

        let today = this._today();
        if (!this._viewMonth) {
            this._viewMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        } else {
            this._viewMonth = new Date(this._viewMonth.getFullYear(), this._viewMonth.getMonth(), 1);
        }

        let weeks = Calendar.buildMonth(
            this._viewMonth.getFullYear(),
            this._viewMonth.getMonth(),
            this._weekStartIndex()
        );

        let body = new St.BoxLayout({
            vertical: false,
            style_class: "cc-body",
            x_expand: true
        });
        body.add(this._buildEvents(), { y_fill: true });

        let calendar = new St.BoxLayout({
            vertical: true,
            style_class: "cc-calendar",
            x_expand: true
        });
        calendar.add(this._buildHeader(), { x_expand: true });
        calendar.add(this._buildCalendar(weeks, today), { x_expand: true });

        body.add(calendar, { x_expand: true, y_fill: true });
        this._menuContent.add(body, { x_expand: true });
    }

    /* The events of the visible month.
     *
     * There is no event source in the applet: the box is kept for the calendars
     * of Online Accounts, and reads what a source hands over. */
    _monthEvents() {
        return this._events || [];
    }

    _buildEvents() {
        let box = new St.BoxLayout({
            vertical: true,
            style_class: "cc-events"
        });

        box.add(new St.Label({
            text: "Events",
            style_class: "cc-events-title",
            style: this._colourStyle("events"),
            x_align: Clutter.ActorAlign.START
        }), { x_expand: true });

        let entries = this._monthEvents();
        if (!entries.length) {
            box.add(new St.Label({
                text: "No events",
                style_class: "cc-event-empty",
                style: this._colourStyle("events"),
                x_align: Clutter.ActorAlign.START
            }), { x_expand: true });
            return box;
        }

        for (let i = 0; i < entries.length; i++) {
            let entry = entries[i];
            let row = new St.BoxLayout({
                vertical: false,
                style_class: "cc-event",
                x_expand: true
            });

            row.add(new St.Label({
                text: String(entry.day) + " " + entry.month,
                style_class: "cc-event-day",
                style: this._colourStyle("events")
            }), { y_align: St.Align.START, y_fill: false });

            if (entry.name) {
                row.add(new St.Label({
                    text: entry.name,
                    style_class: "cc-event-name",
                    style: this._colourStyle("events"),
                    x_expand: true
                }), { x_expand: true, y_align: St.Align.START, y_fill: false });
            }

            box.add(row, { x_expand: true });
        }

        return box;
    }

    _buildHeader() {
        let box = new St.BoxLayout({
            vertical: false,
            style_class: "cc-header",
            x_expand: true
        });

        box.add(this._makeNavButton("x-office-calendar-symbolic", () => this._goToday()), {
            y_align: St.Align.MIDDLE,
            y_fill: false
        });
        box.add(this._makeNavButton("go-first-symbolic", () => this._shiftMonth(-12)), {
            y_align: St.Align.MIDDLE,
            y_fill: false
        });
        box.add(this._makeNavButton("go-previous-symbolic", () => this._shiftMonth(-1)), {
            y_align: St.Align.MIDDLE,
            y_fill: false
        });

        let title = new St.BoxLayout({
            vertical: false,
            style_class: "cc-title",
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER
        });

        let tokens = Calendar.parseFormat(HEADER_FORMAT);
        for (let i = 0; i < tokens.length; i++) {
            let piece = tokens[i];
            if (piece.type === "text") {
                if (!piece.text) continue;
                let textColour = this._panelTextColour();
                title.add(new St.Label({
                    text: piece.text,
                    style: textColour ? "color: " + textColour + ";" : ""
                }), { y_align: St.Align.MIDDLE, y_fill: false });
                continue;
            }

            let text = this._headerTokenText(piece.name);
            let colour = (piece.name === "month-num" || piece.name === "month-num-2")
                ? this._monthNumberColour()
                : this._panelColourFor(piece.name);
            title.add(new St.Label({
                text: text,
                style: colour ? "color: " + colour + ";" : ""
            }), { y_align: St.Align.MIDDLE, y_fill: false });
        }

        box.add(title, { x_expand: true, x_fill: true });
        box.add(this._makeNavButton("go-next-symbolic", () => this._shiftMonth(1)), {
            y_align: St.Align.MIDDLE,
            y_fill: false
        });
        box.add(this._makeNavButton("go-last-symbolic", () => this._shiftMonth(12)), {
            y_align: St.Align.MIDDLE,
            y_fill: false
        });

        return box;
    }

    _makeNavButton(iconName, callback) {
        let button = new St.Button({
            style_class: "cc-nav",
            can_focus: true,
            track_hover: true,
            child: new St.Icon({
                icon_name: iconName,
                icon_size: 16,
                style_class: "cc-nav-icon"
            })
        });

        button.set_style(this._colourStyle("nav"));
        button.connect("clicked", callback);

        return button;
    }

    _headerTokenText(token) {
        let now = this._today();
        let view = this._viewMonth || now;
        let month = view.getMonth() + 1;
        let year = view.getFullYear();
        let dateTime = GLib.DateTime.new_local(year, month, 1, 12, 0, 0);

        switch (token) {
        case "month":
            return dateTime.format("%B");
        case "month-short":
            return dateTime.format("%b");
        case "month-num":
            return String(month);
        case "month-num-2":
            return Calendar.pad2(month);
        case "year":
            return String(year);
        case "year-2":
            return String(year).slice(-2);
        case "percent":
            return "%";
        case "newline":
            return "\n";
        default: {
            let format = TOKEN_STRFTIME[token];
            if (!format) return "{" + token + "}";

            let text = "";
            try {
                text = dateTime.format(format) || "";
            } catch (error) {
                text = "";
            }
            return String(text).trim();
        }
        }
    }

    /* The calendar: the row of day names and the weeks under it.
     *
     * One Clutter.GridLayout with homogeneous columns, a few pixels between the
     * rows and the columns.  Equal columns are the only way a number can sit
     * under the name above it, and a fixed size per cell is the only way the
     * text can sit in the middle of it: the width and the height of a cell come
     * from the stylesheet, and the text is centred inside that box, the way the
     * calendar of Cinnamon itself does it.
     *
     * A day that belongs to another month is left out.  Its cell keeps its
     * place, so the days of the month stay under their weekdays, but the cell
     * is empty: the month shows the days the month really has. */
    _buildCalendar(weeks, today) {
        let layout = new Clutter.GridLayout({
            column_homogeneous: true,
            column_spacing: GRID_COLUMN_SPACING,
            row_spacing: GRID_ROW_SPACING
        });
        let grid = new St.Widget({
            style_class: "cc-month",
            layout_manager: layout,
            x_expand: true
        });

        /* The names of the days are coloured like the weekday piece of the
         * panel, and the name of the day that holds the selected date is marked,
         * so a click on a number says which column it belongs to. */
        let nameColour = this._panelRoleColour("panelWeekday");
        let selectedWeekday = this._selectedWeekday();
        let weekStart = this._weekStartIndex();
        for (let i = 0; i < 7; i++) {
            let weekday = (weekStart + i) % 7;
            let cellClass = "cc-cell cc-weekday-cell";
            let isSelectedName = selectedWeekday === weekday;
            if (isSelectedName) cellClass += " cc-weekday-selected";

            layout.attach(this._nameCell(this._weekdayName(weekday), {
                colour: nameColour,
                cellClass: cellClass,
                outline: isSelectedName
            }), i, 0, 1, 1);
        }

        for (let w = 0; w < weeks.length; w++) {
            let row = w + 1;

            for (let d = 0; d < 7; d++) {
                let day = weeks[w][d];
                if (!day.inMonth) continue;
                layout.attach(this._buildDayCell(day, today), d, row, 1, 1);
            }
        }

        /* A month of five weeks keeps a sixth row as an empty one, so the window
         * is the same height for every month and the calendar never jumps while
         * the months and the years are walked through. */
        for (let w = weeks.length; w < MONTH_ROWS; w++) {
            layout.attach(new St.Widget({
                style_class: "cc-cell cc-row-spacer",
                x_expand: true
            }), 0, w + 1, 7, 1);
        }

        return grid;
    }

    /* The day of the month, as something that can be clicked.
     *
     * The number is the label of the button, so the stylesheet centres it in a
     * cell of a fixed size, and a click selects the date: the day keeps the mark
     * and the name of its weekday is marked with it.  Its colour is the colour
     * of the day piece of the panel, so the grid and the panel say the same
     * thing in the same colour, and the day of today carries a ring in that same
     * colour: an outline, with nothing inside it to hide a colour. */
    _buildDayCell(day, today) {
        let isToday = Calendar.sameDay(day.date, today);
        let isSelected = this._selectedKey === Calendar.dateKey(day.date);

        let styles = [];
        let colour = this._panelRoleColour("panelDay");
        if (colour) styles.push("color: " + colour);

        /* Today wears a ring and nothing inside it: an outline in the colour the
         * numbers already have, so the date reads as the same date the panel
         * shows and the ring never hides a colour behind a background.  Every
         * cell carries a border of the same thickness, transparent until a ring
         * or a selection asks for it, so a ring never changes the size of a cell
         * and never moves the numbers around it. */
        if (isToday) styles.push("border-color: " + this._ringColour(colour));

        /* The mark of the clicked date has a colour of its own in the settings,
         * so the day it falls on can be as loud or as quiet as the rest of the
         * window. */
        if (isSelected && this._palette.selected) {
            styles.push("background-color: " + this._palette.selected);
        }

        let cellClass = "cc-cell cc-day-cell";
        if (isToday) cellClass += " cc-today";
        if (isSelected) cellClass += " cc-selected";

        let baseStyle = styles.join("; ");
        let button = new St.Button({
            label: String(day.day),
            style_class: cellClass,
            style: baseStyle,
            can_focus: true,
            track_hover: true
        });

        /* The colour a number wears while the pointer is over it, before it is
         * clicked: the mark of the day that is about to be chosen.  A selected
         * day keeps its own colour, so hovering it changes nothing. */
        let hover = this._palette.hover;
        if (hover && !isSelected) {
            button.connect("enter-event", () => {
                button.set_style((baseStyle ? baseStyle + "; " : "") + "background-color: " + hover);
                return false;
            });
            button.connect("leave-event", () => {
                button.set_style(baseStyle);
                return false;
            });
        }

        button.connect("clicked", () => this._selectDay(day));

        return button;
    }

    /* The colour of a ring or an outline: the colour the words are drawn in, or
     * the colour the role starts with when the panel names none. */
    _ringColour(colour) {
        return colour || this._palette.panelDay;
    }

    /* A cell that is not a day: the name of a weekday.
     *
     * It is a button that never reacts, because a button is the only thing this
     * applet has ever centred properly: a label grows to the width of its column
     * and holds its text at the left edge, however the stylesheet asks, while a
     * box of a fixed size centres what it says - the same box a day number sits
     * in, which is what keeps the name of a weekday over the numbers of its own
     * column. */
    _nameCell(text, options) {
        let styles = [];

        /* An outlined name draws its border in the colour the name itself has,
         * so the mark and the words are always one colour.  Only the colour of
         * the border changes: its thickness is the same on every cell, which is
         * what keeps the row from moving when a name is marked. */
        if (options.colour) styles.push("color: " + options.colour);
        if (options.outline) styles.push("border-color: " + this._ringColour(options.colour));

        return new St.Button({
            label: text,
            style_class: options.cellClass || "cc-cell",
            style: styles.join("; "),
            reactive: false,
            can_focus: false,
            track_hover: false
        });
    }

    /* The date that was clicked last, and the weekday it falls on. */
    _selectedWeekday() {
        if (!this._selectedKey) return null;

        let parts = String(this._selectedKey).split("-");
        if (parts.length !== 3) return null;

        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getDay();
    }

    _selectDay(day) {
        this._selectedKey = Calendar.dateKey(day.date);
        this._renderPopup();
    }

    /* ------------------------------------------------------------------ dates */

    _weekStartIndex() {
        switch (String(this.weekStart)) {
        case "sunday":
            return 0;
        case "monday":
            return 1;
        case "saturday":
            return 6;
        default:
            try {
                let start = Cinnamon.util_get_week_start();
                if (typeof start === "number" && start >= 0 && start < 7) return start;
            } catch (error) {
                /* fall through to Monday */
            }
            return 1;
        }
    }

    _weekdayName(weekday) {
        /* 7 January 2024 was a Sunday, so this always maps weekday 0-6. */
        let dateTime = GLib.DateTime.new_local(2024, 1, 7 + weekday, 12, 0, 0);
        return dateTime.format("%a");
    }

    /* Back from a month of another year to the month of today, the way the
     * calendar of a phone brings the day back. */
    _goToday() {
        let today = this._today();
        this._viewMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        this._selectedKey = null;
        this._renderPopup();
    }

    _shiftMonth(delta) {
        let view = this._viewMonth || this._today();
        this._viewMonth = new Date(view.getFullYear(), view.getMonth() + delta, 1);
        this._selectedKey = null;
        this._renderPopup();
    }

    /* --------------------------------------------------------------- lifecycle */

    on_applet_clicked(event) {
        this.menu.toggle();
    }

    on_applet_middle_clicked(event) {
        this._viewMonth = null;
        if (this.menu.isOpen) this._renderPopup();
    }

    on_panel_height_changed() {
        if (this.panel) this._panelHeightPx = this._panelHeight;
        this._applyTokenStyles();
    }

    on_orientation_changed(orientation) {
        this._orientation = orientation;
        if (this.menu) this.menu.setOrientation(orientation);
        this._buildPanel();
    }

    on_applet_removed_from_panel() {
        this._clearClock();

        if (this._settings) {
            this._settings.finalize();
            this._settings = null;
        }

        if (this.menu) {
            this.menu.destroy();
            this.menu = null;
        }
    }
}

function main(metadata, orientation, panelHeight, instanceId) {
    return new ColcalApplet(orientation, panelHeight, instanceId);
}
