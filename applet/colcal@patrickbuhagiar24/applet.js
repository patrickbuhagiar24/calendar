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

const Me = imports.ui.extension.getCurrentExtension();
const Calendar = Me.imports.calendar;
const Palettes = Me.imports.palettes;

const UUID = "colcal@patrickbuhagiar24";
const LEGACY_UUID = "colour-calendar@patrickbuhagiar24";

const TOKEN_ROLES = {
    "weekday": "panelWeekday",
    "weekday-short": "panelWeekday",
    "day": "panelDay",
    "day-2": "panelDay",
    "month": "panelMonth",
    "month-short": "panelMonth",
    "month-num": "panelMonth",
    "month-num-2": "panelMonth",
    "year": "panelYear",
    "year-2": "panelYear",
    "week": "panelWeek",
    "time": "panelTime"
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

/* Colcal used to be called Colour Calendar.  Copy the old per-user settings
 * file once, so an upgrade keeps the chosen colours, formats and holidays. */
function migrateLegacySettings() {
    try {
        let spices = GLib.build_filenamev([GLib.get_user_config_dir(), "cinnamon", "spices"]);
        let target = GLib.build_filenamev([spices, UUID, UUID + ".json"]);
        if (GLib.file_test(target, GLib.FileTest.EXISTS)) return;

        let source = GLib.build_filenamev([spices, LEGACY_UUID, LEGACY_UUID + ".json"]);
        if (!GLib.file_test(source, GLib.FileTest.EXISTS)) return;

        let [ok, contents] = GLib.file_get_contents(source);
        if (!ok || !contents) return;

        GLib.mkdir_with_parents(GLib.build_filenamev([spices, UUID]), 0o755);
        GLib.file_set_contents(target, contents);
    } catch (error) {
        /* A missing migration is better than a broken applet. */
    }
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
        this._panelHeight = panelHeight;

        this._viewMonth = null;
        this._clockSourceId = 0;
        this._todayKey = "";
        this._palette = {};
        this._tokenLabels = [];
        this._panelBox = null;
        this._menuContent = null;
        this._usesTime = false;

        this.setAllowedLayout(Applet.AllowedLayout.BOTH);

        migrateLegacySettings();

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

        settings.bind("panel-format", this, "panelFormat", () => this._onPanelChanged());
        settings.bind("time-format", this, "timeFormat", () => this._onPanelChanged());
        settings.bind("show-icon", this, "showIcon", () => this._onPanelChanged());
        settings.bind("icon-name", this, "iconName", () => this._onPanelChanged());
        settings.bind("panel-font-size", this, "panelFontSize", () => this._applyPanelStyle());
        settings.bind("panel-font-weight", this, "panelFontWeight", () => this._applyPanelStyle());

        /* Font size and weight for every token of the panel format. */
        settings.bind("token-weekday-font-size", this, "tokenFontWeekdaySize", () => this._applyTokenStyles());
        settings.bind("token-weekday-font-weight", this, "tokenFontWeekdayWeight", () => this._applyTokenStyles());
        settings.bind("token-weekday-short-font-size", this, "tokenFontWeekdayShortSize", () => this._applyTokenStyles());
        settings.bind("token-weekday-short-font-weight", this, "tokenFontWeekdayShortWeight", () => this._applyTokenStyles());
        settings.bind("token-day-font-size", this, "tokenFontDaySize", () => this._applyTokenStyles());
        settings.bind("token-day-font-weight", this, "tokenFontDayWeight", () => this._applyTokenStyles());
        settings.bind("token-day-2-font-size", this, "tokenFontDay2Size", () => this._applyTokenStyles());
        settings.bind("token-day-2-font-weight", this, "tokenFontDay2Weight", () => this._applyTokenStyles());
        settings.bind("token-month-font-size", this, "tokenFontMonthSize", () => this._applyTokenStyles());
        settings.bind("token-month-font-weight", this, "tokenFontMonthWeight", () => this._applyTokenStyles());
        settings.bind("token-month-short-font-size", this, "tokenFontMonthShortSize", () => this._applyTokenStyles());
        settings.bind("token-month-short-font-weight", this, "tokenFontMonthShortWeight", () => this._applyTokenStyles());
        settings.bind("token-month-num-font-size", this, "tokenFontMonthNumSize", () => this._applyTokenStyles());
        settings.bind("token-month-num-font-weight", this, "tokenFontMonthNumWeight", () => this._applyTokenStyles());
        settings.bind("token-month-num-2-font-size", this, "tokenFontMonthNum2Size", () => this._applyTokenStyles());
        settings.bind("token-month-num-2-font-weight", this, "tokenFontMonthNum2Weight", () => this._applyTokenStyles());
        settings.bind("token-year-font-size", this, "tokenFontYearSize", () => this._applyTokenStyles());
        settings.bind("token-year-font-weight", this, "tokenFontYearWeight", () => this._applyTokenStyles());
        settings.bind("token-year-2-font-size", this, "tokenFontYear2Size", () => this._applyTokenStyles());
        settings.bind("token-year-2-font-weight", this, "tokenFontYear2Weight", () => this._applyTokenStyles());
        settings.bind("token-week-font-size", this, "tokenFontWeekSize", () => this._applyTokenStyles());
        settings.bind("token-week-font-weight", this, "tokenFontWeekWeight", () => this._applyTokenStyles());
        settings.bind("token-time-font-size", this, "tokenFontTimeSize", () => this._applyTokenStyles());
        settings.bind("token-time-font-weight", this, "tokenFontTimeWeight", () => this._applyTokenStyles());

        settings.bind("colour-scheme", this, "colourScheme", () => this._refreshPalette());
        for (let i = 0; i < Palettes.ROLES.length; i++) {
            let role = Palettes.ROLES[i];
            let key = Palettes.CUSTOM_COLOUR_KEYS[role];
            if (!key) continue;
            settings.bind(key, this, "custom_" + role, () => this._refreshPalette());
        }

        settings.bind("header-format", this, "headerFormat", () => this._onCalendarChanged());
        settings.bind("show-week-numbers", this, "showWeekNumbers", () => this._onCalendarChanged());
        settings.bind("week-start", this, "weekStart", () => this._onCalendarChanged());
        settings.bind("weekend-days", this, "weekendDays", () => this._onCalendarChanged());
        settings.bind("popup-radius", this, "popupRadius", () => this._onCalendarChanged());
        settings.bind("popup-font-size", this, "popupFontSize", () => this._onCalendarChanged());
        settings.bind("holiday-dates", this, "holidayDates", () => this._onCalendarChanged());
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
        let raw = Palettes.resolve(this.colourScheme, this._customColourValues());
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
        let size = Math.round((this._panelHeight || 40) * 0.55);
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

        if (this.showIcon) this._addIcon();

        let segments = Calendar.parseSegments(this.panelFormat);
        for (let i = 0; i < segments.length; i++) {
            let segment = segments[i];

            if (segment.type === "token") {
                if (Calendar.TOKEN_NAMES.indexOf(segment.name) === -1) {
                    this._addPanelLabel("{" + segment.name + "}", "cc-text", "panelText", null);
                    continue;
                }

                if (segment.name === "time") this._usesTime = true;

                this._addPanelLabel("", "cc-token",
                    TOKEN_ROLES[segment.name] || "panelText", segment.name);
                continue;
            }

            if (segment.type === "separator") {
                this._addPanelLabel(segment.text, "cc-separator",
                    SEPARATOR_ROLES[segment.kind] || "panelOtherSeparator", null);
                continue;
            }

            this._addPanelLabel(segment.text, "cc-text", "panelText", null);
        }

        this._applyTokenStyles();
        this._applyPanelStyle();
    }

    _addPanelLabel(text, styleClass, role, token) {
        if (!text && !token) return;

        let label = new St.Label({
            text: text,
            style_class: styleClass,
            y_align: Clutter.ActorAlign.CENTER
        });
        label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;

        this._tokenLabels.push({ label: label, role: role, token: token });
        this._panelBox.add(label, { y_align: St.Align.MIDDLE, y_fill: false });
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
        default:
            return "{" + token + "}";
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
            let format = (this.timeFormat || "").indexOf("%S") !== -1;
            milliseconds = format ? 1000 : 10000;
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

        this._menuContent.add(this._buildHeader(), { x_expand: true });
        this._menuContent.add(this._buildWeekdayRow(), { x_expand: true });
        this._menuContent.add(this._buildGrid(weeks, today), { x_expand: true });

        let footer = this._buildFooter(weeks);
        if (footer) this._menuContent.add(footer, { x_expand: true });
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
        box.add(this._makeNavButton("go-next-symbolic", () => this._shiftMonth(1)), {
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
        default:
            return "{" + token + "}";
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
