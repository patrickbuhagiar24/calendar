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
const Gio = imports.gi.Gio;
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

const HEADER_TOKEN_ROLES = {
    "month": "header",
    "month-short": "header",
    "year": "headerYear",
    "year-2": "headerYear"
};

/* Pieces the format builder can insert between tokens. */
const BUILDER_SEPARATORS = [
    ["space", " "],
    [",", ", "],
    [".", ". "],
    ["-", "-"],
    ["/", "/"],
    [":", ":"]
];

const DEFAULT_PANEL_FORMAT = "{weekday-short}, {day} {month-short}";

/* Swatches offered for the piece picked in the format builder. */
const BUILDER_COLOURS = [
    "#ffffff", "#c7ccd4", "#7a8087", "#1c1f24",
    "#e0574a", "#e08c3a", "#d9b93a", "#4caf7d",
    "#3ea6c4", "#4a90d9", "#9a6ad9", "#d96aa8"
];

const FONT_WEIGHT_ORDER = ["theme", "light", "normal", "bold"];

/* How far the pointer has to travel before a press becomes a drag. */
const DRAG_DISTANCE = 6;

const FONT_WEIGHTS = {
    "theme": "",
    "normal": "400",
    "bold": "700",
    "light": "300"
};

/* "weekday-short" -> "WeekdayShort", used to build the setting property names. */
function camelToken(token) {
    let parts = String(token).split("-");
    let result = parts[0];

    for (let i = 1; i < parts.length; i++) {
        result += parts[i].charAt(0).toUpperCase() + parts[i].slice(1);
    }

    return result.charAt(0).toUpperCase() + result.slice(1);
}

const WEEKEND_DAYS = {
    "sat-sun": [6, 0],
    "fri-sat": [5, 6],
    "sun": [0],
    "fri": [5],
    "sat": [6],
    "none": []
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
        this._showBuilder = false;
        this._builderValue = null;
        this._builderSelection = null;
        this._drag = null;
        this._dropChip = null;
        this._pieceChips = [];

        this.setAllowedLayout(Applet.AllowedLayout.BOTH);

        this._settings = new Settings.AppletSettings(this, UUID, instanceId);
        this._bindSettings();

        this._refreshPalette();
        this._initMenu();
        this._buildPanel();
        this._updateClock();
        this._scheduleClock();
    }

    /* ---------------------------------------------------------------- settings */

    _bindSettings() {
        let settings = this._settings;

        settings.bind("panel-format", "panelFormat", () => this._onPanelChanged());
        settings.bind("panel-format-parts", "panelFormatParts", () => this._onFormatPartsChanged());
        settings.bind("time-format", "timeFormat", () => this._onPanelChanged());
        settings.bind("show-icon", "showIcon", () => this._onPanelChanged());
        settings.bind("icon-name", "iconName", () => this._onPanelChanged());
        settings.bind("panel-font-size", "panelFontSize", () => this._applyPanelStyle());
        settings.bind("panel-font-weight", "panelFontWeight", () => this._applyPanelStyle());

        /* Font size and weight for every token of the panel format. */
        for (let i = 0; i < Calendar.TOKEN_NAMES.length; i++) {
            let token = Calendar.TOKEN_NAMES[i];
            let name = camelToken(token);
            settings.bind("token-" + token + "-font-size", "tokenFont" + name + "Size",
                () => this._applyTokenStyles());
            settings.bind("token-" + token + "-font-weight", "tokenFont" + name + "Weight",
                () => this._applyTokenStyles());
        }

        settings.bind("colour-scheme", "colourScheme", () => this._refreshPalette());
        settings.bind("custom-colours", "customColours", () => this._refreshPalette());
        for (let i = 0; i < Palettes.ROLES.length; i++) {
            let role = Palettes.ROLES[i];
            let key = Palettes.CUSTOM_COLOUR_KEYS[role];
            if (!key) continue;
            settings.bind(key, "custom_" + role, () => this._refreshPalette());
        }

        settings.bind("header-format", "headerFormat", () => this._onCalendarChanged());
        settings.bind("show-week-numbers", "showWeekNumbers", () => this._onCalendarChanged());
        settings.bind("week-start", "weekStart", () => this._onCalendarChanged());
        settings.bind("weekend-days", "weekendDays", () => this._onCalendarChanged());
        settings.bind("popup-radius", "popupRadius", () => this._onCalendarChanged());
        settings.bind("popup-font-size", "popupFontSize", () => this._onCalendarChanged());
        settings.bind("holiday-dates", "holidayDates", () => this._onCalendarChanged());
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

    /* "Colour every part myself" wins over the scheme.  A settings file that
     * still carries the old "custom" scheme value keeps working. */
    _schemeName() {
        if (this.customColours) return "custom";
        return this.colourScheme;
    }

    _refreshPalette() {
        let raw = Palettes.resolve(this._schemeName(), this._customColourValues());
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

    _iconSize() {
        let size = Math.round((this._panelHeightPx || 40) * 0.55);
        return Math.max(16, Math.min(28, size));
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

        if (this.showIcon) this._addIcon();

        let segments = Calendar.parseSegments(this.panelFormat);
        let rows = [[]];

        for (let i = 0; i < segments.length; i++) {
            let segment = segments[i];

            if (segment.type === "token" && segment.name === "newline") {
                rows.push([]);
                continue;
            }

            rows[rows.length - 1].push(segment);
        }

        let stacked = rows.length > 1;
        this._panelBox.vertical = stacked || this._isVertical();

        for (let r = 0; r < rows.length; r++) {
            let container = this._panelBox;

            if (stacked) {
                container = new St.BoxLayout({ style_class: "cc-panel-row" });
                this._panelBox.add(container, { y_align: St.Align.MIDDLE, y_fill: false });

                if (!rows[r].length) {
                    container.add(new St.Label({ text: " ", style_class: "cc-text" }),
                        { y_align: St.Align.MIDDLE, y_fill: false });
                }
            }

            this._addPanelRow(rows[r], container);
        }

        this._applyTokenStyles();
        this._applyPanelStyle();
    }

    _addPanelRow(segments, container) {
        for (let i = 0; i < segments.length; i++) {
            let segment = segments[i];

            if (segment.type === "token") {
                if (Calendar.TOKEN_NAMES.indexOf(segment.name) === -1) {
                    this._addPanelLabel("{" + segment.name + "}", "cc-text", "panelText", null, container);
                    continue;
                }

                if (TIME_TOKENS.indexOf(segment.name) !== -1) this._usesTime = true;
                if (SECOND_TOKENS.indexOf(segment.name) !== -1) this._usesSeconds = true;

                this._addPanelLabel("", "cc-token",
                    TOKEN_ROLES[segment.name] || "panelText", segment.name, container);
                continue;
            }

            if (segment.type === "separator") {
                this._addPanelLabel(segment.text, "cc-separator",
                    SEPARATOR_ROLES[segment.kind] || "panelOtherSeparator", null, container);
                continue;
            }

            this._addPanelLabel(segment.text, "cc-text", "panelText", null, container);
        }
    }

    _addPanelLabel(text, styleClass, role, token, container) {
        if (!text && !token) return;

        let label = new St.Label({
            text: text,
            style_class: styleClass,
            y_align: Clutter.ActorAlign.CENTER
        });
        label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;

        this._tokenLabels.push({ label: label, role: role, token: token });
        (container || this._panelBox).add(label, { y_align: St.Align.MIDDLE, y_fill: false });
    }

    _addIcon() {
        let name = (this.iconName || "").trim();
        if (!name) return;

        let icon = null;
        try {
            if (name.charAt(0) === "/") {
                icon = new St.Icon({
                    gicon: Gio.icon_new_for_string(name),
                    icon_size: this._iconSize(),
                    style_class: "cc-icon"
                });
            } else {
                icon = new St.Icon({
                    icon_name: name,
                    icon_size: this._iconSize(),
                    style_class: "cc-icon"
                });
            }
        } catch (error) {
            icon = null;
        }

        if (icon) this._panelBox.add(icon, { y_align: St.Align.MIDDLE, y_fill: false });
    }

    _applyPanelStyle() {
        if (!this._panelBox) return;

        let styles = [];

        let size = Number(this.panelFontSize);
        if (size > 0) styles.push("font-size: " + size + "px");

        let weight = FONT_WEIGHTS[this.panelFontWeight];
        if (weight) styles.push("font-weight: " + weight);

        this._panelBox.set_style(styles.join("; "));

        let iconColour = this._palette.panelText;
        let children = this._panelBox.get_children();
        for (let i = 0; i < children.length; i++) {
            let child = children[i];
            if (!(child instanceof St.Icon)) continue;
            child.set_style(iconColour ? "color: " + iconColour + ";" : "");
        }
    }

    _applyTokenStyles() {
        for (let i = 0; i < this._tokenLabels.length; i++) {
            let entry = this._tokenLabels[i];
            let styles = [];

            let colour = this._palette[entry.role];
            if (colour) styles.push("color: " + colour);

            let font = this._tokenFontStyle(entry.token);
            if (font) styles.push(font);

            entry.label.set_style(styles.length ? styles.join("; ") + ";" : "");
        }
    }

    /* Font size and weight of one token, from its own two settings. */
    _tokenFontStyle(token) {
        if (!token) return "";

        let prefix = "tokenFont" + camelToken(token);
        let styles = [];

        let size = Number(this[prefix + "Size"]);
        if (size > 0) styles.push("font-size: " + size + "px");

        let weight = FONT_WEIGHTS[this[prefix + "Weight"]];
        if (weight) styles.push("font-weight: " + weight);

        return styles.join("; ");
    }

    _colourStyle(role) {
        let colour = this._palette[role];
        return colour ? "color: " + colour + ";" : "";
    }

    /* The list of pieces in the settings window writes the format string. */
    _onFormatPartsChanged() {
        let parts = this.panelFormatParts;
        if (!parts || typeof parts.length !== "number" || !parts.length) return;

        let text = "";
        for (let i = 0; i < parts.length; i++) {
            let piece = parts[i] ? parts[i].piece : "";
            text += String(piece === undefined || piece === null ? "" : piece);
        }

        if (text === this.panelFormat) return;

        if (this._settings && typeof this._settings.setValue === "function") {
            this._settings.setValue("panel-format", text);
        }

        this.panelFormat = text;
        this._onPanelChanged();
    }

    _onPanelChanged() {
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
            let format = (this.timeFormat || "").trim() || "%H:%M";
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

    _updateClock() {
        let now = new Date();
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
            let seconds = this._usesSeconds || (this.timeFormat || "").indexOf("%S") !== -1;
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
            if (!isOpen) {
                this._showBuilder = false;
                return;
            }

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

        let today = new Date();
        if (!this._viewMonth) {
            this._viewMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        } else {
            this._viewMonth = new Date(this._viewMonth.getFullYear(), this._viewMonth.getMonth(), 1);
        }

        let holidays = Calendar.parseHolidays(this.holidayDates);
        let weeks = Calendar.buildMonth(
            this._viewMonth.getFullYear(),
            this._viewMonth.getMonth(),
            this._weekStartIndex(),
            this._weekendDayNumbers(),
            holidays
        );

        let body = new St.BoxLayout({
            vertical: false,
            style_class: "cc-body",
            x_expand: true
        });
        body.add(this._buildEvents(weeks), { y_fill: true });

        let calendar = new St.BoxLayout({
            vertical: true,
            style_class: "cc-calendar",
            x_expand: true
        });
        calendar.add(this._buildHeader(), { x_expand: true });
        calendar.add(this._buildWeekdayRow(), { x_expand: true });
        calendar.add(this._buildGrid(weeks, today), { x_expand: true });

        let footer = this._buildFooter(weeks);
        if (footer) calendar.add(footer, { x_expand: true });

        body.add(calendar, { x_expand: true, y_fill: true });
        this._menuContent.add(body, { x_expand: true });

        if (this._showBuilder) {
            this._menuContent.add(this._buildFormatBuilder(), { x_expand: true });
        }
    }

    /* Every event of the visible month, in date order. */
    _monthEvents(weeks) {
        let entries = [];
        let seen = {};

        for (let w = 0; w < weeks.length; w++) {
            for (let d = 0; d < weeks[w].length; d++) {
                let day = weeks[w][d];
                if (!day.inMonth || !day.holiday) continue;

                let key = day.month + "-" + day.day;
                if (seen[key]) continue;
                seen[key] = true;

                let monthName = GLib.DateTime.new_local(day.year, day.month + 1, 1, 12, 0, 0).format("%b");
                let name = day.holiday.name;

                entries.push({
                    day: day.day,
                    month: monthName,
                    name: name || ""
                });
            }
        }

        return entries;
    }

    _buildEvents(weeks) {
        let palette = this._palette;
        let box = new St.BoxLayout({
            vertical: true,
            style_class: "cc-events"
        });

        let styles = [];
        if (palette.grid) styles.push("border-right: 1px solid " + palette.grid);
        if (styles.length) box.set_style(styles.join("; "));

        box.add(new St.Label({
            text: "Events",
            style_class: "cc-events-title",
            style: this._colourStyle("footer"),
            x_align: Clutter.ActorAlign.START
        }), { x_expand: true });

        let entries = this._monthEvents(weeks);
        if (!entries.length) {
            box.add(new St.Label({
                text: "No events",
                style_class: "cc-event-empty",
                style: this._colourStyle("otherMonthCell"),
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
                style: this._colourStyle("footer")
            }), { y_align: St.Align.START, y_fill: false });

            if (entry.name) {
                row.add(new St.Label({
                    text: entry.name,
                    style_class: "cc-event-name",
                    style: this._colourStyle("holidayCell"),
                    x_expand: true
                }), { x_expand: true, y_align: St.Align.START, y_fill: false });
            }

            box.add(row, { x_expand: true });
        }

        return box;
    }

    /* The panel date format with buttons instead of typing: every token, the
     * usual separators, backspace and reset. */
    _buildFormatBuilder() {
        let palette = this._palette;
        let box = new St.BoxLayout({
            vertical: true,
            style_class: "cc-builder",
            x_expand: true
        });

        if (palette.grid) box.set_style("border-top: 1px solid " + palette.grid + ";");

        let title = new St.BoxLayout({
            vertical: false,
            style_class: "cc-builder-header",
            x_expand: true
        });
        title.add(new St.Label({
            text: "Panel date format",
            style_class: "cc-builder-title",
            style: this._colourStyle("footer")
        }), { y_align: St.Align.MIDDLE, y_fill: false });

        title.add(new St.Label({
            text: "click a piece to colour it, hold and move it to change the order",
            style_class: "cc-builder-hint",
            style: this._colourStyle("otherMonthCell"),
            x_expand: true,
            x_align: Clutter.ActorAlign.END
        }), { x_expand: true });
        box.add(title, { x_expand: true });
        box.add(this._buildFormatPieces(), { x_expand: true });

        box.add(new St.Label({
            text: "Add a token",
            style_class: "cc-builder-title",
            style: this._colourStyle("footer"),
            x_align: Clutter.ActorAlign.START
        }), { x_expand: true });

        let tokens = Calendar.TOKEN_NAMES;
        let perRow = 6;

        for (let start = 0; start < tokens.length; start += perRow) {
            let row = new St.BoxLayout({ vertical: false, style_class: "cc-chip-row", x_expand: true });

            for (let i = start; i < Math.min(start + perRow, tokens.length); i++) {
                let token = tokens[i];
                let picked = this._builderSelection &&
                    this._builderSelection.type === "token" &&
                    this._builderSelection.value === token;

                row.add(this._makeChip("{" + token + "}", () => this._pickToken(token), picked), { x_expand: true });
            }

            box.add(row, { x_expand: true });
        }

        let separatorRow = new St.BoxLayout({ vertical: false, style_class: "cc-chip-row", x_expand: true });
        for (let i = 0; i < BUILDER_SEPARATORS.length; i++) {
            let piece = BUILDER_SEPARATORS[i][1];
            let kind = Calendar.separatorKind(piece);
            let picked = this._builderSelection &&
                this._builderSelection.type === "separator" &&
                this._builderSelection.value === piece;

            separatorRow.add(this._makeChip(BUILDER_SEPARATORS[i][0], () => this._pickSeparator(piece, kind), picked),
                { x_expand: true });
        }
        box.add(separatorRow, { x_expand: true });

        if (this._builderSelection) box.add(this._buildAppearance(), { x_expand: true });

        let actions = new St.BoxLayout({ vertical: false, style_class: "cc-chip-row", x_expand: true });
        actions.add(this._makeChip("Backspace", () => {
            this._setPanelFormat(Calendar.removeLastPiece(this.panelFormat));
        }), { x_expand: true });
        actions.add(this._makeChip("Reset", () => {
            this._setPanelFormat(DEFAULT_PANEL_FORMAT);
        }), { x_expand: true });
        actions.add(this._makeChip("Close", () => {
            this._showBuilder = false;
            this._builderSelection = null;
            this._renderPopup();
        }), { x_expand: true });
        box.add(actions, { x_expand: true });

        return box;
    }

    _makeChip(text, callback, picked) {
        let button = new St.Button({
            style_class: picked ? "cc-chip cc-chip-picked" : "cc-chip",
            can_focus: true,
            track_hover: true,
            child: new St.Label({
                text: text,
                style_class: "cc-chip-label",
                style: this._colourStyle("panelText")
            })
        });

        button.connect("clicked", callback);
        return button;
    }

    /* The pieces that are in the panel date format right now, clickable. */
    _buildFormatPieces() {
        let box = new St.BoxLayout({
            vertical: true,
            style_class: "cc-format-pieces",
            x_expand: true
        });

        this._pieceChips = [];

        let pieces = this._formatPieces();

        if (!pieces.length) {
            box.add(new St.Label({
                text: "empty format",
                style_class: "cc-builder-hint",
                style: this._colourStyle("otherMonthCell"),
                x_align: Clutter.ActorAlign.START
            }), { x_expand: true });
            return box;
        }

        let perRow = 6;
        for (let start = 0; start < pieces.length; start += perRow) {
            let row = new St.BoxLayout({ vertical: false, style_class: "cc-chip-row", x_expand: true });

            for (let i = start; i < Math.min(start + perRow, pieces.length); i++) {
                let piece = pieces[i];
                let chip = this._makePieceChip(piece.label, this._isPicked(piece.selection));

                chip.connect("clicked", () => this._toggleSelection(piece.selection));

                this._pieceChips.push({ chip: chip, selection: piece.selection });
                row.add(chip, { x_expand: true });
            }

            for (let i = pieces.length - start; i < perRow; i++) {
                row.add(new St.Label({ text: "" }), { x_expand: true });
            }

            box.add(row, { x_expand: true });
        }

        /* A St.Button grabs the pointer when it is pressed, and the capturing
         * phase does not happen while the pointer is grabbed, so the chips are
         * built with an empty button mask and the presses, motion and releases
         * are read here, in the bubble phase.  Every event is passed on. */
        box.connect("button-press-event", (actor, event) => {
            this._dragPress(event);
            return Clutter.EVENT_PROPAGATE;
        });
        box.connect("motion-event", (actor, event) => {
            this._dragMotion(event);
            return Clutter.EVENT_PROPAGATE;
        });
        box.connect("button-release-event", (actor, event) => {
            this._dragRelease(event);
            return Clutter.EVENT_PROPAGATE;
        });

        return box;
    }

    _makePieceChip(text, picked) {
        let button = new St.Button({
            style_class: picked ? "cc-chip cc-chip-picked" : "cc-chip",
            button_mask: 0,
            reactive: true,
            track_hover: true,
            child: new St.Label({
                text: text,
                style_class: "cc-chip-label",
                style: this._colourStyle("panelText")
            })
        });

        return button;
    }

    _eventCoords(event) {
        try {
            if (event && typeof event.get_coords === "function") {
                let coords = event.get_coords();
                if (coords && coords.length >= 2) return [coords[0], coords[1]];
            }
        } catch (error) {
            return null;
        }

        return null;
    }

    _chipEntryFor(actor) {
        let current = actor;
        let guard = 0;

        while (current && guard < 20) {
            for (let i = 0; i < this._pieceChips.length; i++) {
                if (this._pieceChips[i].chip === current) return this._pieceChips[i];
            }

            current = typeof current.get_parent === "function" ? current.get_parent() : null;
            guard++;
        }

        return null;
    }

    _chipUnderPointer(event, coords) {
        let entry = null;

        try {
            entry = this._chipEntryFor(event && typeof event.get_source === "function" ? event.get_source() : null);
        } catch (error) {
            entry = null;
        }

        if (entry) return entry;

        try {
            if (typeof global !== "undefined" && global.stage &&
                typeof global.stage.get_actor_at_pos === "function") {
                let actor = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, coords[0], coords[1]);
                return this._chipEntryFor(actor);
            }
        } catch (error) {
            return null;
        }

        return null;
    }

    _dragPress(event) {
        this._drag = null;

        let entry = null;

        try {
            entry = this._chipEntryFor(event && typeof event.get_source === "function" ? event.get_source() : null);
        } catch (error) {
            entry = null;
        }

        if (!entry) return;

        this._drag = {
            selection: entry.selection,
            start: this._eventCoords(event) || [0, 0],
            target: entry.selection.type === "token" ? entry.selection.tokenIndex : null,
            active: false
        };
    }

    _dragMotion(event) {
        let drag = this._drag;
        if (!drag) return;

        let coords = this._eventCoords(event);
        if (!coords) return;

        if (!drag.active) {
            let moved = Math.abs(coords[0] - drag.start[0]);
            let sideways = Math.abs(coords[1] - drag.start[1]);
            if (moved < DRAG_DISTANCE && sideways < DRAG_DISTANCE) return;
            if (drag.selection.type !== "token") return;
            drag.active = true;
        }

        let entry = this._chipUnderPointer(event, coords);
        if (!entry || entry.selection.type !== "token") return;

        drag.target = entry.selection.tokenIndex;
        this._markDropChip(entry.chip);
    }

    _dragRelease() {
        let drag = this._drag;
        this._drag = null;
        this._clearDropChip();

        if (!drag) return;

        if (!drag.active) {
            this._toggleSelection(drag.selection);
            return;
        }

        if (drag.target === null || drag.target === drag.selection.tokenIndex) return;

        let format = Calendar.moveTokenTo(this.panelFormat, drag.selection.tokenIndex, drag.target);
        if (format === this.panelFormat) return;

        this._builderSelection = {
            type: "token",
            value: drag.selection.value,
            role: drag.selection.role,
            tokenIndex: drag.target
        };

        this._setPanelFormat(format);
        this._renderPopup();
    }

    _markDropChip(chip) {
        if (this._dropChip === chip) return;

        this._clearDropChip();
        this._dropChip = chip;

        if (chip && typeof chip.add_style_class_name === "function") {
            chip.add_style_class_name("cc-chip-drop");
        }
    }

    _clearDropChip() {
        if (!this._dropChip) return;

        if (typeof this._dropChip.remove_style_class_name === "function") {
            this._dropChip.remove_style_class_name("cc-chip-drop");
        }

        this._dropChip = null;
    }

    /* One entry per piece of the current format, in order. */
    _formatPieces() {
        let segments = Calendar.parseSegments(this.panelFormat);
        let pieces = [];
        let tokens = 0;

        for (let i = 0; i < segments.length; i++) {
            let segment = segments[i];

            if (segment.type === "token") {
                pieces.push({
                    label: "{" + segment.name + "}",
                    selection: {
                        type: "token",
                        value: segment.name,
                        role: TOKEN_ROLES[segment.name] || "panelText",
                        index: pieces.length,
                        tokenIndex: tokens
                    }
                });

                tokens++;
                continue;
            }

            if (!segment.text) continue;

            pieces.push({
                label: this._separatorLabel(segment.text),
                selection: {
                    type: "separator",
                    value: segment.text,
                    role: SEPARATOR_ROLES[segment.kind] || "panelOtherSeparator",
                    index: pieces.length
                }
            });
        }

        return pieces;
    }

    _separatorLabel(text) {
        if (!text) return "";
        if (/^[ ]+$/.test(text)) return "space";
        return text;
    }

    _isPicked(selection) {
        let current = this._builderSelection;
        if (!current) return false;
        if (current.type !== selection.type || current.value !== selection.value) return false;

        if (selection.type === "token") {
            if (current.tokenIndex === undefined || selection.tokenIndex === undefined) return true;
            return current.tokenIndex === selection.tokenIndex;
        }

        if (current.index === undefined || selection.index === undefined) return true;
        return current.index === selection.index;
    }

    _pieceIndex(text, fromEnd) {
        let pieces = Calendar.splitPieces(this.panelFormat);

        if (fromEnd) {
            for (let i = pieces.length - 1; i >= 0; i--) {
                if (pieces[i] === text) return i;
            }
            return -1;
        }

        for (let i = 0; i < pieces.length; i++) {
            if (pieces[i] === text) return i;
        }

        return -1;
    }

    _toggleSelection(selection) {
        this._builderSelection = this._isPicked(selection) ? null : selection;
        this._renderPopup();
    }

    /* A token is added when it is new, and shows its own colour and font when
     * it is already part of the format. */
    _pickToken(token) {
        if (!Calendar.hasToken(this.panelFormat, token)) {
            this._setPanelFormat(Calendar.appendPiece(this.panelFormat, "{" + token + "}"));
        }

        let pieceIndex = this._pieceIndex("{" + token + "}", false);

        this._toggleSelection({
            type: "token",
            value: token,
            role: TOKEN_ROLES[token] || "panelText",
            index: pieceIndex,
            tokenIndex: pieceIndex < 0 ? 0 : Calendar.tokenOrdinal(this.panelFormat, pieceIndex)
        });
    }

    _pickSeparator(piece, kind) {
        this._setPanelFormat(Calendar.appendPiece(this.panelFormat, piece));
        this._builderSelection = {
            type: "separator",
            value: piece,
            role: SEPARATOR_ROLES[kind] || "panelOtherSeparator",
            index: this._pieceIndex(piece, true)
        };
        this._renderPopup();
    }

    _buildAppearance() {
        let selection = this._builderSelection;
        let role = selection.role;
        let selectionColour = this._palette[role] || "";
        let box = new St.BoxLayout({
            vertical: true,
            style_class: "cc-appearance",
            x_expand: true
        });

        box.add(new St.Label({
            text: "Colour of " + this._pieceLabel(selection),
            style_class: "cc-appearance-title",
            style: this._colourStyle("footer"),
            x_align: Clutter.ActorAlign.START
        }), { x_expand: true });

        let swatches = new St.BoxLayout({
            vertical: false,
            style_class: "cc-swatch-row",
            x_expand: true
        });

        swatches.add(this._makeSwatch("", "T", () => this._setRoleColour(role, ""), selectionColour === ""),
            { x_expand: true });

        for (let i = 0; i < BUILDER_COLOURS.length; i++) {
            let colour = BUILDER_COLOURS[i];
            swatches.add(this._makeSwatch(colour, "", () => this._setRoleColour(role, colour),
                selectionColour.toLowerCase() === colour), { x_expand: true });
        }

        box.add(swatches, { x_expand: true });

        if (selection.type === "token") {
            let prefix = "tokenFont" + camelToken(selection.value);
            let size = Number(this[prefix + "Size"]) || 0;
            let weight = this[prefix + "Weight"] || "theme";

            let fonts = new St.BoxLayout({
                vertical: false,
                style_class: "cc-chip-row",
                x_expand: true
            });

            fonts.add(this._makeChip("A-", () => this._stepFontSize(selection.value, -1)), { x_expand: true });
            fonts.add(new St.Label({
                text: size > 0 ? size + "px" : "panel size",
                style_class: "cc-chip-label",
                style: this._colourStyle("panelText"),
                x_align: Clutter.ActorAlign.CENTER
            }), { x_expand: true });
            fonts.add(this._makeChip("A+", () => this._stepFontSize(selection.value, 1)), { x_expand: true });
            fonts.add(this._makeChip("Weight: " + weight, () => this._cycleFontWeight(selection.value)),
                { x_expand: true });

            box.add(fonts, { x_expand: true });

            let order = new St.BoxLayout({
                vertical: false,
                style_class: "cc-chip-row",
                x_expand: true
            });
            order.add(this._makeChip("<", () => this._moveSelected(-1)), { x_expand: true });
            order.add(this._makeChip(">", () => this._moveSelected(1)), { x_expand: true });
            order.add(this._makeChip("Delete", () => this._deleteSelected()), { x_expand: true });
            box.add(order, { x_expand: true });

            let extra = new St.BoxLayout({
                vertical: false,
                style_class: "cc-chip-row",
                x_expand: true
            });
            extra.add(this._makeChip("Add again", () => {
                this._setPanelFormat(Calendar.appendPiece(this.panelFormat, "{" + selection.value + "}"));
            }), { x_expand: true });
            extra.add(this._makeChip("Clear", () => {
                this._builderSelection = null;
                this._renderPopup();
            }), { x_expand: true });

            box.add(extra, { x_expand: true });
        } else {
            let order = new St.BoxLayout({
                vertical: false,
                style_class: "cc-chip-row",
                x_expand: true
            });
            order.add(this._makeChip("Delete", () => this._deleteSelected()), { x_expand: true });
            order.add(this._makeChip("Clear", () => {
                this._builderSelection = null;
                this._renderPopup();
            }), { x_expand: true });
            box.add(order, { x_expand: true });
        }

        return box;
    }

    _moveSelected(delta) {
        let selection = this._builderSelection;
        if (!selection || selection.type !== "token" || selection.tokenIndex === undefined) return;

        let format = Calendar.moveTokenStep(this.panelFormat, selection.tokenIndex, delta);
        if (format === this.panelFormat) return;

        selection.tokenIndex += delta;
        selection.index = Calendar.pieceIndexOfToken(format, selection.tokenIndex);

        this._setPanelFormat(format);
        this._renderPopup();
    }

    _deleteSelected() {
        let selection = this._builderSelection;
        if (!selection) return;

        let pieceIndex = selection.type === "token" && selection.tokenIndex !== undefined
            ? Calendar.pieceIndexOfToken(this.panelFormat, selection.tokenIndex)
            : selection.index;

        let format = Calendar.removePieceAt(this.panelFormat, pieceIndex);
        this._builderSelection = null;

        if (format === this.panelFormat) {
            this._renderPopup();
            return;
        }

        this._setPanelFormat(format);
        this._renderPopup();
    }

    _pieceLabel(selection) {
        if (selection.type === "token") return "{" + selection.value + "}";
        return "'" + selection.value + "'";
    }

    _makeSwatch(colour, text, callback, selected) {
        let style = colour ? "background-color: " + colour + ";" : "";
        let child = text ? new St.Label({ text: text, style_class: "cc-chip-label" }) : null;

        let button = new St.Button({
            style_class: selected ? "cc-swatch cc-swatch-selected" : "cc-swatch",
            can_focus: true,
            track_hover: true,
            style: style
        });

        if (child) {
            button.set_child(child);
        }

        button.connect("clicked", callback);
        return button;
    }

    /* Write the colour of one role and keep the rest of the palette as it is. */
    _setRoleColour(role, colour) {
        let key = Palettes.CUSTOM_COLOUR_KEYS[role];
        if (!key) return;

        try {
            if (this._settings && typeof this._settings.setValue === "function") {
                if (!this.customColours) {
                    let current = {};

                    for (let i = 0; i < Palettes.ROLES.length; i++) {
                        let other = Palettes.ROLES[i];
                        let otherKey = Palettes.CUSTOM_COLOUR_KEYS[other];
                        if (!otherKey) continue;
                        current[otherKey] = this._palette[other] || "";
                    }

                    for (let otherKey in current) {
                        this._settings.setValue(otherKey, current[otherKey]);
                    }

                    this._settings.setValue("custom-colours", true);
                }

                this._settings.setValue(key, colour);
            }
        } catch (error) {
            global.logError("Colcal: could not save the colour: " + error);
        }

        this._refreshPalette();
    }

    _stepFontSize(token, delta) {
        let prefix = "tokenFont" + camelToken(token);
        let current = Number(this[prefix + "Size"]) || 0;
        let base = current > 0 ? current : (Number(this.panelFontSize) || 15);
        let next = Math.max(6, Math.min(72, base + delta));

        try {
            if (this._settings && typeof this._settings.setValue === "function") {
                this._settings.setValue("token-" + token + "-font-size", next);
            }
        } catch (error) {
            global.logError("Colcal: could not save the font size: " + error);
        }

        this._refreshPalette();
    }

    _cycleFontWeight(token) {
        let prefix = "tokenFont" + camelToken(token);
        let current = this[prefix + "Weight"] || "theme";
        let index = FONT_WEIGHT_ORDER.indexOf(current);
        let next = FONT_WEIGHT_ORDER[(index + 1) % FONT_WEIGHT_ORDER.length];

        try {
            if (this._settings && typeof this._settings.setValue === "function") {
                this._settings.setValue("token-" + token + "-font-weight", next);
            }
        } catch (error) {
            global.logError("Colcal: could not save the font weight: " + error);
        }

        this._refreshPalette();
    }

    _setPanelFormat(format) {
        let value = String(format === undefined || format === null ? "" : format);

        try {
            if (this._settings && typeof this._settings.setValue === "function") {
                this._settings.setValue("panel-format", value);
                this._settings.setValue("panel-format-parts", Calendar.formatToParts(value));
            }

            this.panelFormat = value;

            this._onPanelChanged();
            if (this._showBuilder && this.menu && this.menu.isOpen) this._renderPopup();
        } catch (error) {
            global.logError("Colcal: could not save the panel format: " + error);
        }
    }

    _buildHeader() {
        let palette = this._palette;
        let box = new St.BoxLayout({
            vertical: false,
            style_class: "cc-header",
            x_expand: true
        });

        if (palette.grid) box.set_style("border-bottom: 1px solid " + palette.grid + ";");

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

        let tokens = Calendar.parseFormat(this.headerFormat);
        for (let i = 0; i < tokens.length; i++) {
            let piece = tokens[i];
            if (piece.type === "text") {
                if (!piece.text) continue;
                title.add(new St.Label({
                    text: piece.text,
                    style: this._colourStyle("header")
                }), { y_align: St.Align.MIDDLE, y_fill: false });
                continue;
            }

            let role = HEADER_TOKEN_ROLES[piece.name];
            let text = this._headerTokenText(piece.name);
            title.add(new St.Label({
                text: text,
                style: this._colourStyle(role || "header")
            }), { y_align: St.Align.MIDDLE, y_fill: false });
        }

        box.add(title, { x_expand: true, x_fill: true });
        box.add(this._makeTextButton("Format", () => {
            this._showBuilder = !this._showBuilder;
            this._renderPopup();
        }), { y_align: St.Align.MIDDLE, y_fill: false });
        box.add(this._makeNavButton("go-next-symbolic", () => this._shiftMonth(1)), {
            y_align: St.Align.MIDDLE,
            y_fill: false
        });

        return box;
    }

    _makeTextButton(text, callback) {
        let button = new St.Button({
            style_class: "cc-nav",
            can_focus: true,
            track_hover: true,
            child: new St.Label({
                text: text,
                style_class: "cc-nav-text",
                style: this._colourStyle("nav")
            })
        });

        button.connect("clicked", callback);

        return button;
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
        let now = new Date();
        let view = this._viewMonth || now;
        let month = view.getMonth() + 1;
        let year = view.getFullYear();
        let dateTime = GLib.DateTime.new_local(year, month, 1, 12, 0, 0);

        switch (token) {
        case "month":
            return dateTime.format("%B");
        case "month-short":
            return dateTime.format("%b");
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

    _buildWeekdayRow() {
        let palette = this._palette;
        let row = new St.BoxLayout({
            vertical: false,
            style_class: "cc-weekdays",
            x_expand: true
        });

        let styles = [];
        if (palette.weekdayHeaderBackground) {
            styles.push("background-color: " + palette.weekdayHeaderBackground);
        }
        if (palette.grid) styles.push("border-bottom: 1px solid " + palette.grid);
        if (styles.length) row.set_style(styles.join("; "));

        if (this.showWeekNumbers) {
            row.add(this._makeCell("Wk", {
                colour: palette.weekNumber,
                background: palette.weekNumberBackground,
                cellClass: "cc-cell cc-week-number-cell",
                extraStyle: palette.grid ? "border-right: 1px solid " + palette.grid + ";" : ""
            }), { y_fill: true });
        }

        let weekStart = this._weekStartIndex();
        for (let i = 0; i < 7; i++) {
            let weekday = (weekStart + i) % 7;
            let role = this._isWeekend(weekday) ? "weekendCell" : "weekdayHeader";
            row.add(this._makeCell(this._weekdayName(weekday), {
                colour: palette[role],
                cellClass: "cc-cell cc-weekday-cell"
            }), { x_expand: true, y_fill: true });
        }

        return row;
    }

    _buildGrid(weeks, today) {
        let palette = this._palette;
        let container = new St.BoxLayout({
            vertical: true,
            style_class: "cc-grid",
            x_expand: true
        });

        for (let w = 0; w < weeks.length; w++) {
            let week = weeks[w];
            let row = new St.BoxLayout({
                vertical: false,
                style_class: "cc-week",
                x_expand: true
            });

            if (palette.grid && w < weeks.length - 1) {
                row.set_style("border-bottom: 1px solid " + palette.grid + ";");
            }

            if (this.showWeekNumbers) {
                row.add(this._makeCell(Calendar.pad2(week[0].weekNumber), {
                    colour: palette.weekNumber,
                    background: palette.weekNumberBackground,
                    cellClass: "cc-cell cc-week-number-cell",
                    extraStyle: palette.grid ? "border-right: 1px solid " + palette.grid + ";" : ""
                }), { y_fill: true });
            }

            for (let d = 0; d < 7; d++) {
                row.add(this._buildDayCell(week[d], today), { x_expand: true, y_fill: true });
            }

            container.add(row, { x_expand: true });
        }

        return container;
    }

    _buildDayCell(day, today) {
        let palette = this._palette;
        let isToday = Calendar.sameDay(day.date, today);
        let holiday = day.holiday;

        let colour = palette.dayCell;
        let background = null;

        if (!day.inMonth && palette.otherMonthCell) colour = palette.otherMonthCell;
        if (day.isWeekend && palette.weekendCell) colour = palette.weekendCell;
        if (holiday && palette.holidayCell) colour = palette.holidayCell;
        if (isToday && palette.todayCell) colour = palette.todayCell;

        if (day.isWeekend && palette.weekendCellBackground) {
            background = palette.weekendCellBackground;
        }
        if (holiday && palette.holidayBackground) background = palette.holidayBackground;
        if (isToday && palette.todayBackground) background = palette.todayBackground;

        let cellStyles = [];
        if (background) cellStyles.push("background-color: " + background);

        let radius = Math.min(Math.max(Number(this.popupRadius), 0), 8);
        if (radius > 0) cellStyles.push("border-radius: " + radius + "px");

        let cellClass = "cc-cell cc-day-cell";
        if (isToday) cellClass += " cc-today";

        let labelStyles = [];
        if (colour) labelStyles.push("color: " + colour);

        let label = new St.Label({
            text: String(day.day),
            style_class: "cc-cell-label",
            style: labelStyles.join("; ")
        });

        let cell = new St.Bin({
            style_class: cellClass,
            style: cellStyles.join("; "),
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            child: label
        });

        return cell;
    }

    _buildFooter(weeks) {
        let entries = [];
        let seen = {};

        for (let w = 0; w < weeks.length; w++) {
            for (let d = 0; d < weeks[w].length; d++) {
                let day = weeks[w][d];
                if (!day.inMonth || !day.holiday) continue;

                let key = day.month + "-" + day.day;
                if (seen[key]) continue;
                seen[key] = true;

                let name = day.holiday.name;
                let monthName = GLib.DateTime.new_local(day.year, day.month + 1, 1, 12, 0, 0).format("%b");

                entries.push(name
                    ? name + " (" + day.day + " " + monthName + ")"
                    : day.day + " " + monthName);
            }
        }

        if (!entries.length) return null;

        return new St.Label({
            text: entries.join("  |  "),
            style_class: "cc-footer",
            style: this._colourStyle("footer"),
            x_align: Clutter.ActorAlign.CENTER
        });
    }

    _makeCell(text, options) {
        let label = new St.Label({
            text: text,
            style_class: "cc-cell-label",
            style: options.colour ? "color: " + options.colour + ";" : ""
        });

        let styles = [];
        if (options.background) styles.push("background-color: " + options.background);
        if (options.extraStyle) styles.push(options.extraStyle);

        return new St.Bin({
            style_class: options.cellClass || "cc-cell",
            style: styles.join("; "),
            x_expand: false,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            child: label
        });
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

    _weekendDayNumbers() {
        let weekend = WEEKEND_DAYS[this.weekendDays];
        return weekend ? weekend : WEEKEND_DAYS["sat-sun"];
    }

    _isWeekend(weekday) {
        return this._weekendDayNumbers().indexOf(weekday) !== -1;
    }

    _weekdayName(weekday) {
        /* 7 January 2024 was a Sunday, so this always maps weekday 0-6. */
        let dateTime = GLib.DateTime.new_local(2024, 1, 7 + weekday, 12, 0, 0);
        return dateTime.format("%a");
    }

    _shiftMonth(delta) {
        let view = this._viewMonth || new Date();
        this._viewMonth = new Date(view.getFullYear(), view.getMonth() + delta, 1);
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
