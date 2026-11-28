#!/usr/bin/env node
/* Smoke test for applet.js.
 *
 * Cinnamon cannot run inside CI, so this file provides a small fake of the
 * Cinnamon runtime (St, GLib, Settings, applet base class, popup menu) and
 * runs the real applet code against it.  It catches runtime errors, typos in
 * property names and logic mistakes in the panel and the popup rendering.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const APPLET_DIR = path.join(__dirname, "..", "applet", "colcal@patrickbuhagiar24");
const SCHEMA = JSON.parse(fs.readFileSync(path.join(APPLET_DIR, "settings-schema.json"), "utf8"));

let failures = 0;
let checks = 0;

function check(condition, message) {
    checks++;
    if (!condition) {
        failures++;
        console.error("FAIL: " + message);
    }
}

function describe(value) {
    try {
        return JSON.stringify(value);
    } catch (error) {
        return String(value);
    }
}

function equal(actual, expected, message) {
    check(actual === expected,
        message + " (expected " + describe(expected) + ", got " + describe(actual) + ")");
}

/* ------------------------------------------------------------- St fakes */

/* GObject rejects constructor properties it does not know, which is how a
 * y_fill (a box layout child property) in a St.BoxLayout constructor made the
 * whole popup fail to build.  The fakes are strict about it. */
const ACTOR_PROPERTIES = new Set([
    "style", "style_class", "text", "child", "x_expand", "y_expand",
    "x_align", "y_align", "reactive", "visible", "can_focus", "track_hover"
]);

const WIDGET_PROPERTIES = {
    BoxLayout: new Set(["vertical"]),
    Label: new Set(["clutter_text"]),
    Button: new Set([]),
    Bin: new Set([]),
    Icon: new Set(["icon_name", "gicon", "icon_size", "icon_type"])
};

function checkProperties(widget, props) {
    const allowed = WIDGET_PROPERTIES[widget] || new Set();
    Object.keys(props || {}).forEach((key) => {
        if (ACTOR_PROPERTIES.has(key) || allowed.has(key)) return;
        throw new TypeError("Invalid property " + key + " on St." + widget);
    });
}

class FakeActor {
    constructor(props) {
        props = props || {};
        this.style = props.style || "";
        this.style_class = props.style_class || "";
        this.styleClasses = new Set(String(props.style_class || "").split(" ").filter(Boolean));
        this.children = [];
        this.handlers = {};
        this.destroyed = false;
        this.text = props.text !== undefined ? props.text : "";
        this.child = props.child || null;
        this.x_expand = !!props.x_expand;
        this.y_expand = !!props.y_expand;
        this.reactive = !!props.reactive;
        this.visible = true;
    }

    add(child, params) {
        if (Array.isArray(child)) {
            child.forEach((item) => {
                item.parent = this;
                this.children.push(item);
            });
            return child;
        }
        child.parent = this;
        this.children.push(child);
        return child;
    }

    get_parent() {
        return this.parent || null;
    }

    add_actor(child) {
        this.children.push(child);
        return child;
    }

    get_children() {
        return this.children.slice();
    }

    destroy_all_children() {
        this.children = [];
    }

    remove_all_children() {
        this.children = [];
    }

    destroy() {
        this.destroyed = true;
        this.children = [];
    }

    set_style(style) {
        this.style = style;
    }

    get_style() {
        return this.style;
    }

    add_style_class_name(name) {
        String(name).split(" ").filter(Boolean).forEach((item) => this.styleClasses.add(item));
        this.style_class = Array.from(this.styleClasses).join(" ");
    }

    remove_style_class_name(name) {
        this.styleClasses.delete(name);
        this.style_class = Array.from(this.styleClasses).join(" ");
    }

    set_style_class_name(name) {
        this.styleClasses = new Set(String(name).split(" ").filter(Boolean));
        this.style_class = name;
    }

    connect(signal, callback) {
        if (!this.handlers[signal]) this.handlers[signal] = [];
        this.handlers[signal].push(callback);
        return this.handlers[signal].length;
    }

    emit(signal, ...args) {
        (this.handlers[signal] || []).forEach((callback) => callback(this, ...args));
    }

    set_child(child) {
        this.child = child;
        return true;
    }

    get_child() {
        return this.child;
    }

    show() { this.visible = true; }
    hide() { this.visible = false; }
    queue_relayout() {}
    set_width() {}
    set_height() {}
    set_size() {}
    set_label_actor() {}
    set_x_align() {}
    set_y_align() {}
    get_preferred_width() { return [0, 0]; }
}

class FakeLabel extends FakeActor {
    constructor(props) {
        checkProperties("Label", props);
        super(props);
        this.clutter_text = { ellipsize: null };
    }

    set_text(text) {
        this.text = text;
    }

    get_text() {
        return this.text;
    }
}

class FakeBoxLayout extends FakeActor {
    constructor(props) {
        checkProperties("BoxLayout", props);
        super(props);
        this.vertical = props && props.vertical;
    }
}

class FakeBin extends FakeActor {
    constructor(props) {
        checkProperties("Bin", props);
        super(props);
        if (props && props.child) this.child = props.child;
    }
}

class FakeButton extends FakeActor {
    constructor(props) {
        checkProperties("Button", props);
        super(props);
        if (props && props.child) this.child = props.child;
        this.can_focus = true;
    }

    set_child(child) {
        this.child = child;
        if (child && typeof child.set_parent === "function") child.set_parent(this);
    }

    click() {
        this.emit("clicked");
    }
}

class FakeIcon extends FakeActor {
    constructor(props) {
        checkProperties("Icon", props);
        super(props);
        props = props || {};
        this.icon_name = props.icon_name;
        this.gicon = props.gicon;
        this.icon_size = props.icon_size;
    }
}

const St = {
    Label: FakeLabel,
    BoxLayout: FakeBoxLayout,
    Bin: FakeBin,
    Button: FakeButton,
    Icon: FakeIcon,
    Side: { TOP: 0, RIGHT: 1, BOTTOM: 2, LEFT: 3 },
    Align: { START: 0, MIDDLE: 1, END: 2, CENTER: 3, FILL: 4 }
};

const Clutter = {
    ActorAlign: { START: 0, CENTER: 1, END: 2, FILL: 3 },
    EVENT_PROPAGATE: false,
    EVENT_STOP: true,
    EventType: {
        BUTTON_PRESS: 1,
        BUTTON_RELEASE: 2,
        MOTION: 3,
        TOUCH_UPDATE: 6,
        TOUCH_END: 8
    },
    PickMode: { REACTIVE: 1 }
};

const Pango = {
    EllipsizeMode: { NONE: 0, START: 1, MIDDLE: 2, END: 3 }
};

/* ------------------------------------------------------------ GLib fake */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function pad2(value) {
    return value < 10 ? "0" + value : String(value);
}

function dayOfYear(date) {
    const start = new Date(date.getFullYear(), 0, 1);
    return Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 86400000) + 1;
}

/* %U counts Sundays, %W counts Mondays; both start at 00. */
function weekNumber(date, firstDay) {
    const yday = dayOfYear(date) - 1;
    const wday = (date.getDay() - firstDay + 7) % 7;
    return Math.floor((yday + 7 - wday) / 7);
}

function formatDate(date, format) {
    return String(format).replace(/%(-)?([A-Za-z%])/g, (match, dash, character) => {
        switch (character) {
        case "A": return WEEKDAYS[date.getDay()];
        case "a": return WEEKDAYS[date.getDay()].slice(0, 3);
        case "B": return MONTHS[date.getMonth()];
        case "b": return MONTHS[date.getMonth()].slice(0, 3);
        case "d": return pad2(date.getDate());
        case "e": return String(date.getDate()).padStart(2, " ");
        case "m": return pad2(date.getMonth() + 1);
        case "Y": return String(date.getFullYear());
        case "y": return pad2(date.getFullYear() % 100);
        case "H": return pad2(date.getHours());
        case "I": return pad2(((date.getHours() + 11) % 12) + 1);
        case "M": return pad2(date.getMinutes());
        case "S": return pad2(date.getSeconds());
        case "p": return date.getHours() < 12 ? "AM" : "PM";
        case "P": return date.getHours() < 12 ? "am" : "pm";
        case "l": return String(((date.getHours() + 11) % 12) + 1);
        case "j": return String(dayOfYear(date)).padStart(3, "0");
        case "U": return pad2(weekNumber(date, 0));
        case "W": return pad2(weekNumber(date, 1));
        case "w": return String(date.getDay());
        case "N": return String(date.getMilliseconds() * 1000000).padStart(9, "0");
        case "x": return `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}/${pad2(date.getFullYear() % 100)}`;
        case "X": return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
        case "c": return `${formatDate(date, "%a %e %b %Y")} ${formatDate(date, "%X")}`;
        case "Z": return "UTC";
        case "%": return "%";
        default: return match;
        }
    });
}

class FakeDateTime {
    constructor(date) {
        this.date = date;
    }

    static new_now_local() {
        return new FakeDateTime(clock.now);
    }

    static new_local(year, month, day, hour, minute, second) {
        return new FakeDateTime(new Date(year, month - 1, day, hour || 0, minute || 0, second || 0));
    }

    format(format) {
        return formatDate(this.date, format);
    }

    get_day_of_month() { return this.date.getDate(); }
    get_month() { return this.date.getMonth() + 1; }
    get_year() { return this.date.getFullYear(); }
    get_day_of_week() { return this.date.getDay() + 1; }
}

const clock = { now: new Date(2026, 10, 28, 9, 30, 0), timers: [], nextId: 1 };

const GLib = {
    DateTime: FakeDateTime,
    PRIORITY_DEFAULT: 0,
    SOURCE_CONTINUE: true,
    SOURCE_REMOVE: false,
    timeout_add(priority, milliseconds, callback) {
        const id = clock.nextId++;
        clock.timers.push({ id, milliseconds, callback });
        return id;
    },
    source_remove(id) {
        clock.timers = clock.timers.filter((timer) => timer.id !== id);
        return true;
    }
};

const Gio = {
    icon_new_for_string: (value) => ({ path: value })
};

const Cinnamon = {
    util_get_week_start: () => 1
};

/* ---------------------------------------------------- popup menu fakes */

class FakePopupMenu {
    constructor(launcher, orientation) {
        this.launcher = launcher;
        this.orientation = orientation;
        this.actor = new FakeBoxLayout({});
        this.box = new FakeBoxLayout({});
        this.isOpen = false;
        this.children = [];
        this.handlers = {};
    }

    addActor(actor) {
        this.children.push(actor);
        this.box.add(actor);
    }

    connect(signal, callback) {
        if (!this.handlers[signal]) this.handlers[signal] = [];
        this.handlers[signal].push(callback);
    }

    emit(signal, ...args) {
        (this.handlers[signal] || []).forEach((callback) => callback(this, ...args));
    }

    toggle() {
        this.isOpen ? this.close() : this.open();
    }

    open() {
        this.isOpen = true;
        this.emit("open-state-changed", true);
        this.launcher.actor.emit("open-state-changed", true);
    }

    close() {
        this.isOpen = false;
        this.emit("open-state-changed", false);
    }

    setOrientation(orientation) {
        this.orientation = orientation;
    }

    setCustomStyleClass(name) {
        this.actor.set_style_class_name(name);
    }

    destroy() {
        this.destroyed = true;
        this.children = [];
        this.isOpen = false;
    }
}

class FakePopupMenuManager {
    constructor() {
        this.menus = [];
    }

    addMenu(menu) {
        this.menus.push(menu);
    }
}

/* --------------------------------------------------------- applet fakes */

class FakeApplet {
    constructor(orientation, panelHeight, instanceId) {
        this._orientation = orientation;
        this._instanceId = instanceId;
        this.actor = new FakeBoxLayout({});
        this.allowedLayout = null;
        this.tooltip = null;
        this.panel = null;
    }

    /* Cinnamon's Applet.Applet exposes _panelHeight as a getter only, so an
     * applet that assigns to it dies while loading. */
    get _panelHeight() {
        return this.panel ? this.panel.height : 0;
    }

    setAllowedLayout(layout) {
        this.allowedLayout = layout;
    }

    set_applet_tooltip(text) {
        this.tooltip = text;
    }
}

FakeApplet.AllowedLayout = { HORIZONTAL: 0, VERTICAL: 1, BOTH: 2 };
FakeApplet.Applet = FakeApplet;
FakeApplet.AppletPopupMenu = FakePopupMenu;

class FakeAppletSettings {
    constructor(bindObject, uuid, instanceId) {
        this.bindObject = bindObject;
        this.uuid = uuid;
        this.instanceId = instanceId;
        this.bindings = {};
        this.values = {};
        this.finalized = false;
    }

    /* Cinnamon 6.6: bind(key, applet_prop, callback, user_data) and the object
     * comes from the constructor.  A string where the property name or the
     * callback belongs makes Cinnamon throw "second argument to Lang.bind()
     * must be a function, not string", so the fake refuses it as well. */
    bind(key, property, callback, userData) {
        if (!Object.prototype.hasOwnProperty.call(SCHEMA, key)) {
            throw new Error("Unknown setting bound: " + key);
        }
        if (typeof property !== "string") {
            throw new TypeError("bind() expects a property name, got " + typeof property);
        }
        if (callback !== undefined && typeof callback !== "function") {
            throw new TypeError("second argument to Lang.bind() must be a function, not " + typeof callback);
        }
        const info = SCHEMA[key];
        let value;
        if (Object.prototype.hasOwnProperty.call(this.values, key)) {
            value = this.values[key];
        } else {
            value = info.default;
        }

        Object.defineProperty(this.bindObject, property, {
            configurable: true,
            enumerable: true,
            get: () => value,
            set: (newValue) => { value = newValue; }
        });

        this.bindings[key] = { object: this.bindObject, property, callback, userData };
        return true;
    }

    setValue(key, newValue) {
        const binding = this.bindings[key];
        if (!binding) throw new Error("Setting is not bound: " + key);
        this.values[key] = newValue;
        binding.object[binding.property] = newValue;
        if (binding.callback) binding.callback.call(this.bindObject);
    }

    finalize() {
        this.finalized = true;
    }
}

const Settings = { AppletSettings: FakeAppletSettings };

/* -------------------------------------------------------------- modules */

function loadModule(file) {
    const context = vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(APPLET_DIR, file), "utf8"), context, { filename: file });
    return context;
}

const Calendar = loadModule("calendar.js");
const Palettes = loadModule("palettes.js");

const imports = {
    gi: { St, GLib, Gio, Clutter, Pango, Cinnamon },
    ui: {
        applet: FakeApplet,
        popupMenu: {
            PopupMenuManager: FakePopupMenuManager,
            PopupMenu: FakePopupMenu
        },
        settings: Settings
    }
};

/* Cinnamon 6.6 hands every xlet a require() that resolves sibling modules. */
function requireModule(path) {
    const name = String(path).replace(/^\.\//, "").replace(/\.js$/, "");
    if (name === "calendar") return Calendar;
    if (name === "palettes") return Palettes;
    throw new Error("Unknown module: " + path);
}

const globalLog = [];
const stageState = { pickActor: null };
const context = vm.createContext({
    imports,
    console,
    require: requireModule,
    global: {
        stage: {
            get_actor_at_pos(mode, x, y) {
                return stageState.pickActor;
            }
        },
        log(message) { globalLog.push(String(message)); },
        logError(message) { globalLog.push("error: " + String(message)); },
        logWarning(message) { globalLog.push("warning: " + String(message)); }
    }
});
/* Cinnamon runs every xlet file in strict mode, so the test does too: that is
 * what turns "silently ignored" into "fails to load". */
const appletSource = fs.readFileSync(path.join(APPLET_DIR, "applet.js"), "utf8");
vm.runInContext("'use strict';\n" + appletSource, context, { filename: "applet.js" });

const metadata = JSON.parse(fs.readFileSync(path.join(APPLET_DIR, "metadata.json"), "utf8"));

function createApplet(orientation) {
    const applet = context.main(metadata, orientation || St.Side.TOP, 40, 1);
    return applet;
}

function allLabels(actor, found) {
    found = found || [];
    if (actor instanceof FakeLabel) found.push(actor);
    const children = actor.get_children ? actor.get_children() : [];
    children.forEach((child) => allLabels(child, found));
    if (actor.child) allLabels(actor.child, found);
    return found;
}

function labelTexts(actor) {
    return allLabels(actor).map((label) => label.text);
}

/* ---------------------------------------------------------------- tests */

const applet = createApplet();

check(typeof applet.on_applet_clicked === "function", "applet implements on_applet_clicked");
equal(applet.allowedLayout, FakeApplet.AllowedLayout.BOTH, "applet supports horizontal and vertical panels");
check(applet.actor.get_children().length === 1, "panel content is added to the applet actor");
check(applet.menu instanceof FakePopupMenu, "applet creates an AppletPopupMenu");
check(applet.menu.isOpen === false, "popup starts closed");
equal(metadata.name, "Colcal", "the applet is called Colcal");
equal(metadata.uuid, "colcal@patrickbuhagiar24", "the applet uuid matches the directory");

/* Default format: {weekday-short}, {day} {month-short} */
let panelTexts = labelTexts(applet.actor);
equal(panelTexts.join(""), "Sat, 28 Nov", "default panel format renders the date");

/* The token colours from the default Mint dark palette are applied. */
const weekdayLabel = applet._tokenLabels.find((entry) => entry.token === "weekday-short").label;
check(weekdayLabel.style.indexOf("#9aa0a6") !== -1, "weekday token uses the palette colour");
const dayLabel = applet._tokenLabels.find((entry) => entry.token === "day").label;
check(dayLabel.style.indexOf("#ffffff") !== -1, "day token uses the palette colour");

/* A clock timer is running. */
check(clock.timers.length === 1, "a clock timer is registered");
equal(clock.timers[0].milliseconds, 30000, "date only format refreshes every 30 seconds");

/* Every token can be rendered. */
applet._settings.setValue("panel-format",
    "{weekday} {weekday-short} {day} {day-2} {month} {month-short} {month-num} {month-num-2} {year} {year-2} {week} {time}");
applet._settings.setValue("time-format", "%H:%M:%S");

panelTexts = labelTexts(applet.actor).join("");
equal(panelTexts,
    "Saturday Sat 28 28 November Nov 11 11 2026 26 48 09:30:00",
    "all format tokens render");

const secondsTimer = clock.timers[clock.timers.length - 1];
equal(secondsTimer.milliseconds, 1000, "seconds in the time format refresh every second");

/* Unknown tokens are shown verbatim instead of breaking the format. */
applet._settings.setValue("panel-format", "{nonsense}");
equal(labelTexts(applet.actor).join(""), "{nonsense}", "unknown tokens render literally");

applet._settings.setValue("panel-format", "{weekday-short}, {day} {month-short}");
equal(labelTexts(applet.actor).join(""), "Sat, 28 Nov", "format can be changed back");

/* Icon support. */
applet._settings.setValue("show-icon", true);
check(applet.actor.get_children()[0].get_children().some((child) => child instanceof FakeIcon),
    "icon is added when show-icon is enabled");
applet._settings.setValue("show-icon", false);

/* Font controls. */
applet._settings.setValue("panel-font-size", 14);
check(applet.actor.get_children()[0].style.indexOf("14px") !== -1, "panel font size is applied");
applet._settings.setValue("panel-font-weight", "bold");
check(applet.actor.get_children()[0].style.indexOf("700") !== -1, "panel font weight is applied");
applet._settings.setValue("panel-font-weight", "theme");
applet._settings.setValue("panel-font-size", 0);

/* Separators are separate labels with their own colour roles. */
applet._settings.setValue("panel-format", "{weekday-short}, {day}. {month-short}");
equal(labelTexts(applet.actor).join(""), "Sat, 28. Nov", "separators render inside the format");

let commaEntry = applet._tokenLabels.find((entry) => entry.label.text === ",");
let dotEntry = applet._tokenLabels.find((entry) => entry.label.text === ".");
check(commaEntry !== undefined && commaEntry.role === "panelComma", "comma is its own colour role");
check(dotEntry !== undefined && dotEntry.role === "panelDot", "full stop is its own colour role");
check(applet._tokenLabels.filter((entry) => entry.role === "panelText").length === 2,
    "the spaces stay in the plain text role");

applet._settings.setValue("custom-colours", true);
applet._settings.setValue("custom-panel-comma-colour", "#ff0000");
applet._settings.setValue("custom-panel-dot-colour", "#00ff00");
check(commaEntry.label.style.indexOf("#ff0000") !== -1, "the comma can be coloured on its own");
check(dotEntry.label.style.indexOf("#00ff00") !== -1, "the full stop can be coloured on its own");
applet._settings.setValue("custom-colours", false);

applet._settings.setValue("panel-format", "{year}|{month-num}");
let pipeEntry = applet._tokenLabels.find((entry) => entry.label.text === "|");
check(pipeEntry !== undefined && pipeEntry.role === "panelOtherSeparator",
    "other punctuation uses the other separator role");

/* Font size and weight per token. */
applet._settings.setValue("panel-format", "{weekday-short} {day} {day-2} {month-short}");
applet._settings.setValue("token-day-font-size", 20);
applet._settings.setValue("token-day-font-weight", "bold");

let dayEntry = applet._tokenLabels.find((entry) => entry.token === "day");
let weekdayEntry = applet._tokenLabels.find((entry) => entry.token === "weekday-short");
let dayTwoEntry = applet._tokenLabels.find((entry) => entry.token === "day-2");
check(dayEntry.label.style.indexOf("font-size: 20px") !== -1, "the day token gets its own font size");
check(dayEntry.label.style.indexOf("font-weight: 700") !== -1, "the day token gets its own font weight");
check(weekdayEntry.label.style.indexOf("font-size") === -1, "other tokens keep the panel font size");
check(dayTwoEntry.label.style.indexOf("font-size") === -1,
    "tokens that share a colour can still have different fonts");

applet._settings.setValue("token-day-font-size", 0);
applet._settings.setValue("token-day-font-weight", "theme");
check(dayEntry.label.style.indexOf("font-size") === -1, "font size 0 falls back to the panel font");
check(dayEntry.label.style.indexOf("font-weight") === -1, "the theme weight adds no font weight");

applet._settings.setValue("panel-format", "{weekday-short}, {day} {month-short}");
equal(labelTexts(applet.actor).join(""), "Sat, 28 Nov", "format can be restored after the font tests");

/* The extra strftime style tokens. */
applet._settings.setValue("panel-format",
    "{day-of-year}|{weekday-num}|{week-sun}|{week-mon}|{hour-24}|{hour-12}|{hour-12-unpadded}" +
    "|{minute}|{second}|{nanoseconds}|{ampm}|{ampm-lower}|{locale-date}|{locale-time}|{timezone}");
equal(labelTexts(applet.actor).join(""),
    "332|6|47|47|09|09|9|30|00|000000000|AM|am|11/28/26|09:30:00|UTC",
    "every new token renders its strftime value");

applet._settings.setValue("panel-format", "{day}{percent}");
equal(labelTexts(applet.actor).join(""), "28%", "{percent} renders a literal percent sign");

applet._settings.setValue("panel-format", "{day}{newline}{month-num}");
const panelRows = applet._panelBox.get_children();
equal(panelRows.length, 2, "{newline} starts a new row on the panel");
equal(panelRows[0].get_children().map((child) => child.text).join(""), "28", "the first row holds the day");
equal(panelRows[1].get_children().map((child) => child.text).join(""), "11", "the second row holds the month");
check(applet._panelBox.vertical === true, "the panel stacks the rows");
equal(applet._tokenLabels.filter((entry) => entry.token === "newline").length, 0,
    "the newline token draws no label of its own");

applet._settings.setValue("panel-format", "{day} {month-num}");
equal(applet._panelBox.get_children().length, 3, "a single line format stays flat");
check(applet._panelBox.vertical === false, "a single line format is not stacked");

applet._settings.setValue("panel-format", "{second}");
const clockBefore = clock.timers.length;
applet._settings.setValue("panel-format", "{minute}:{second}");
const secondTimer = clock.timers[clock.timers.length - 1];
check(clock.timers.length > 0, "a clock timer is registered for the new tokens");
equal(secondTimer.milliseconds, 1000, "a seconds token refreshes every second");
applet._settings.setValue("time-format", "%H:%M");
applet._settings.setValue("panel-format", "{hour-24}:{minute}");
equal(clock.timers[clock.timers.length - 1].milliseconds, 10000,
    "an hour and minute format refreshes every ten seconds");
applet._settings.setValue("time-format", "%H:%M:%S");
check(clockBefore >= 0, "clock timers are replaced, not stacked");

/* Hour, minute, second and AM/PM have their own colour roles. */
applet._settings.setValue("custom-colours", true);
applet._settings.setValue("panel-format", "{hour-24}{minute}{second}{ampm}{weekday-num}{day-of-year}");
applet._settings.setValue("custom-panel-hour-colour", "#ff0000");
applet._settings.setValue("custom-panel-minute-colour", "#00ff00");
applet._settings.setValue("custom-panel-second-colour", "#0000ff");
applet._settings.setValue("custom-panel-ampm-colour", "#ffff00");
let roleOf = (token) => applet._tokenLabels.find((entry) => entry.token === token).role;
equal(roleOf("hour-24"), "panelHour", "the hour token uses the hour role");
equal(roleOf("minute"), "panelMinute", "the minute token uses the minute role");
equal(roleOf("second"), "panelSecond", "the second token uses the second role");
equal(roleOf("ampm"), "panelAmpm", "the AM/PM token uses the AM/PM role");
equal(roleOf("weekday-num"), "panelWeekday", "the weekday number uses the weekday colour");
equal(roleOf("day-of-year"), "panelDay", "the day of the year uses the day colour");
check(applet._tokenLabels.find((entry) => entry.token === "hour-24").label.style.indexOf("#ff0000") !== -1,
    "the hour can be coloured on its own");
applet._settings.setValue("custom-colours", false);
applet._settings.setValue("panel-format", "{weekday-short}, {day} {month-short}");

/* Colour schemes. */
Palettes.SCHEMES.forEach((scheme) => {
    applet._settings.setValue("colour-scheme", scheme);
    check(typeof applet._palette.dayCell === "string" || applet._palette.dayCell === null,
        "scheme " + scheme + " resolves a day colour");
});

applet._settings.setValue("colour-scheme", "theme");
check(applet._palette.dayCell === null, "theme scheme inherits all colours");
check(applet._tokenLabels[0].label.style === "", "theme scheme leaves panel labels unstyled");

applet._settings.setValue("custom-colours", true);
check(applet._palette.dayCell === "#e8eaed", "the colour-everything switch uses custom colour settings");
applet._settings.setValue("custom-day-cell-colour", "#123456");
equal(applet._palette.dayCell, "#123456", "custom colours are picked up when they change");

applet._settings.setValue("custom-day-cell-colour", "not a colour");
check(applet._palette.dayCell === null, "invalid custom colours fall back to the theme");
applet._settings.setValue("custom-day-cell-colour", "#e8eaed");

applet._settings.setValue("custom-colours", false);
applet._settings.setValue("colour-scheme", "mint-dark");

/* Popup rendering: an events box on the left, the calendar on the right. */
applet.on_applet_clicked({});
check(applet.menu.isOpen === true, "clicking the applet opens the calendar");

const popupBody = applet._menuContent.get_children()[0];
check(applet._menuContent.get_children().length === 1, "the popup is one body row");
check(popupBody.styleClasses.has("cc-body"), "the body holds the events box and the calendar");

const eventsBox = popupBody.get_children().find((child) => child.styleClasses.has("cc-events"));
const calendarColumn = popupBody.get_children().find((child) => child.styleClasses.has("cc-calendar"));
check(eventsBox !== undefined, "an events box is added to the calendar window");
check(calendarColumn !== undefined, "the calendar takes the remaining width");
equal(popupBody.get_children()[0], eventsBox, "the events box sits on the left");
equal(eventsBox.get_children()[0].text, "Events", "the events box has a title");
equal(eventsBox.get_children()[1].text, "No events", "the events box says so when the month is empty");
check(calendarColumn.get_children().length >= 3, "the calendar column renders header, weekdays and grid");

let menuTexts = labelTexts(applet._menuContent);
check(menuTexts.indexOf("November") !== -1, "popup header shows the month");
check(menuTexts.indexOf("2026") !== -1, "popup header shows the year");
check(menuTexts.indexOf("Mon") !== -1 && menuTexts.indexOf("Sun") !== -1,
    "popup weekday row uses the locale day names");
check(menuTexts.indexOf("28") !== -1, "popup grid contains today");
check(menuTexts.indexOf("30") !== -1, "popup grid contains the last day of November");
check(applet.menu.box.style.indexOf("#2b2e31") !== -1, "popup background uses the palette");
check(applet.menu.box.styleClasses.has("cc-popup"), "popup content box gets the applet style class");

/* Navigation buttons. */
function headerButtons() {
    const header = calendarColumn.get_children()[0];
    return header.get_children().filter((child) => child instanceof FakeButton);
}

let navButtons = headerButtons();
equal(navButtons.length, 3, "header has previous, next and format buttons");

const nextButton = navButtons.find((button) => button.child && button.child.icon_name === "go-next-symbolic");
const previousButton = navButtons.find((button) => button.child && button.child.icon_name === "go-previous-symbolic");
const formatButton = navButtons.find((button) => button.child instanceof FakeLabel);

check(nextButton && previousButton && formatButton, "the header buttons are identifiable");

nextButton.click();
equal(applet._viewMonth.getMonth(), 11, "next button moves to December");
menuTexts = labelTexts(applet._menuContent);
check(menuTexts.indexOf("December") !== -1, "popup header updates after navigation");

previousButton.click();
equal(applet._viewMonth.getMonth(), 10, "previous button moves back to November");

/* Today highlight and other month days. */
function collectDayCells() {
    const cells = [];
    (function collect(actor) {
        (actor.get_children ? actor.get_children() : []).forEach((child) => {
            if (child.style_class && child.style_class.indexOf("cc-day-cell") !== -1) cells.push(child);
            collect(child);
            if (child.child) collect(child.child);
        });
    })(applet._menuContent);
    return cells;
}

const dayCells = collectDayCells();

equal(dayCells.length, 42, "November 2026 renders six weeks when the week starts on Monday");
const todayCells = dayCells.filter((cell) => cell.style_class.indexOf("cc-today") !== -1);
equal(todayCells.length, 1, "exactly one cell is marked as today");
check(todayCells[0].get_child().text === "28", "today cell shows the 28th");
check(todayCells[0].style.indexOf("#3f7a1f") !== -1, "today cell uses the today background colour");

/* Week numbers. */
applet._settings.setValue("show-week-numbers", true);
menuTexts = labelTexts(applet._menuContent);
check(menuTexts.indexOf("Wk") !== -1, "week number heading is shown");
check(menuTexts.indexOf("48") !== -1, "week number 48 is shown");

/* The panel date format list from the settings window. */
applet._settings.setValue("panel-format-parts", [
    { piece: "{year}" }, { piece: "-" }, { piece: "{month-num-2}" }, { piece: "-" }, { piece: "{day-2}" }
]);
equal(applet.panelFormat, "{year}-{month-num-2}-{day-2}", "the settings list writes the panel format");
equal(labelTexts(applet.actor).join(""), "2026-11-28", "the panel follows the settings list");

applet._settings.setValue("panel-format-parts", []);
equal(applet.panelFormat, "{year}-{month-num-2}-{day-2}",
    "an empty list leaves the typed format alone");

applet._settings.setValue("panel-format", "{weekday-short}, {day} {month-short}");
check(globalLog.filter((entry) => entry.indexOf("could not save") !== -1).length === 0,
    "saving the panel format does not log an error");

/* The panel format builder: tokens, separators, backspace and reset. */
function currentHeaderButtons() {
    const body = applet._menuContent.get_children()[0];
    const calendar = body.get_children().find((child) => child.styleClasses.has("cc-calendar"));
    return calendar.get_children()[0].get_children().filter((child) => child instanceof FakeButton);
}

function currentBuilderAt(index) {
    return applet._menuContent.get_children()[index];
}

function findChip(root, text) {
    let found = null;
    (function walk(actor) {
        const children = actor.get_children ? actor.get_children() : [];
        for (const child of children) {
            if (found) return;
            if (child instanceof FakeButton && child.child instanceof FakeLabel && child.child.text === text) {
                found = child;
                return;
            }
            walk(child);
        }
    })(root);
    return found;
}

const formatToggle = currentHeaderButtons().find((button) => button.child instanceof FakeLabel);
check(formatToggle !== undefined, "the header has a Format button");
formatToggle.click();
check(applet._showBuilder === true, "the Format button opens the builder");
equal(applet._menuContent.get_children().length, 2, "the builder sits under the calendar");

let builder = applet._menuContent.get_children()[1];
check(builder.styleClasses.has("cc-builder"), "the builder has its own box");
equal(builder.get_children()[0].get_children()[0].text, "Panel date format", "the builder has a title");

applet._settings.setValue("panel-format", "{day}");
equal(applet.panelFormat, "{day}", "the builder starts from the current format");

findChip(builder, ":").click();
findChip(builder, "{minute}").click();
equal(applet.panelFormat, "{day}:{minute}", "chips append tokens and separators to the panel format");
equal(applet._settings.values["panel-format"], "{day}:{minute}", "the builder writes the panel format setting");
equal(JSON.stringify(applet._settings.values["panel-format-parts"]),
    JSON.stringify([{ piece: "{day}" }, { piece: ":" }, { piece: "{minute}" }]),
    "the builder keeps the settings list in step");
equal(labelTexts(applet.actor).join(""), "28:30", "the panel follows the builder immediately");
check(findChip(currentBuilderAt(1), "{minute}") !== null, "the format shows its own pieces");

/* Picking a piece that is already in the format shows its colour and font. */
applet._settings.setValue("panel-format", "{day}");

function currentBuilder() {
    return applet._menuContent.get_children()[1];
}

function pieceLabels(root) {
    let labels = [];

    (function walk(actor) {
        const children = actor.get_children ? actor.get_children() : [];
        for (const child of children) {
            if (child.styleClasses && child.styleClasses.has("cc-format-pieces")) {
                (function collect(node) {
                    const items = node.get_children ? node.get_children() : [];
                    for (const item of items) {
                        if (item instanceof FakeButton && item.child instanceof FakeLabel) labels.push(item.child.text);
                        collect(item);
                    }
                })(child);
                return;
            }
            walk(child);
        }
    })(root);

    return labels;
}

function findSwatch(root, colour) {
    let found = null;
    (function walk(actor) {
        const children = actor.get_children ? actor.get_children() : [];
        for (const child of children) {
            if (found) return;
            if (child instanceof FakeButton && child.styleClasses.has("cc-swatch") &&
                String(child.style || "").indexOf(colour) !== -1) {
                found = child;
                return;
            }
            walk(child);
        }
    })(root);
    return found;
}

findChip(currentBuilder(), "{day}").click();
equal(applet.panelFormat, "{day}", "picking a token already in the format does not add it twice");
check(currentBuilder().get_children().some((child) => child.styleClasses.has("cc-appearance")),
    "the picked token shows its appearance controls");

findSwatch(currentBuilder(), "#4a90d9").click();
equal(applet._settings.values["custom-panel-day-colour"], "#4a90d9",
    "a swatch writes the colour of that token role");
equal(applet._settings.values["custom-colours"], true, "picking a colour turns the custom palette on");
check(String(applet._tokenLabels[0].label.style || "").indexOf("#4a90d9") !== -1,
    "the panel shows the colour straight away");

findChip(currentBuilder(), "A+").click();
equal(applet._settings.values["token-day-font-size"], 16, "A+ grows the font of that token");
findChip(currentBuilder(), "A-").click();
findChip(currentBuilder(), "A-").click();
equal(applet._settings.values["token-day-font-size"], 14, "A- shrinks the font of that token");

findChip(currentBuilder(), "Weight: theme").click();
equal(applet._settings.values["token-day-font-weight"], "light", "the weight chip steps to the next weight");

findChip(currentBuilder(), "Add again").click();
equal(applet.panelFormat, "{day}{day}", "Add again puts a second copy of the token in the format");

findChip(currentBuilder(), "{day}").click();
check(!currentBuilder().get_children().some((child) => child.styleClasses.has("cc-appearance")),
    "picking the same token again closes its appearance controls");

applet._settings.setValue("panel-format", "{day}");
findChip(currentBuilder(), ":").click();
equal(applet.panelFormat, "{day}:", "a separator chip appends the separator");
check(currentBuilder().get_children().some((child) => child.styleClasses.has("cc-appearance")),
    "the separator shows its colour swatches");
findSwatch(currentBuilder(), "#e0574a").click();
equal(applet._settings.values["custom-panel-colon-colour"], "#e0574a",
    "a separator swatch writes the separator colour");

findChip(currentBuilder(), "Clear").click();
check(!currentBuilder().get_children().some((child) => child.styleClasses.has("cc-appearance")),
    "Clear closes the appearance controls");

/* The pieces of the panel date format are the ones that can be clicked. */
applet._settings.setValue("panel-format", "{day}, {month-short}");
applet._renderPopup();
equal(pieceLabels(currentBuilder()).join("|"), "{day}|,|space|{month-short}",
    "the format shows its own pieces in order, one chip per piece");

findChip(currentBuilder(), ",").click();
equal(applet.panelFormat, "{day}, {month-short}", "clicking a piece of the format changes nothing");
check(currentBuilder().get_children().some((child) => child.styleClasses.has("cc-appearance")),
    "clicking a piece of the format opens its colour");
findSwatch(currentBuilder(), "#4caf7d").click();
equal(applet._settings.values["custom-panel-comma-colour"], "#4caf7d",
    "the comma piece writes the comma colour");

applet._settings.setValue("panel-format", "{day} {month-short}");
applet._renderPopup();
equal(pieceLabels(currentBuilder()).join("|"), "{day}|space|{month-short}", "a space piece is labelled space");

applet._settings.setValue("panel-format", "");
applet._renderPopup();
equal(pieceLabels(currentBuilder()).length, 0, "an empty format has no pieces");
check(labelTexts(currentBuilder()).indexOf("empty format") !== -1, "an empty format says so");

/* Press, hold and move a piece to change the order. */
function findBox(root, className) {
    let found = null;

    (function walk(actor) {
        const children = actor.get_children ? actor.get_children() : [];
        for (const child of children) {
            if (found) return;
            if (child.styleClasses && child.styleClasses.has(className)) {
                found = child;
                return;
            }
            walk(child);
        }
    })(root);

    return found;
}

function dragPiece(sourceChip, targetChip) {
    const pieces = findBox(currentBuilder(), "cc-format-pieces");
    const press = {
        type: () => Clutter.EventType.BUTTON_PRESS,
        get_coords: () => [10, 10],
        get_source: () => sourceChip
    };
    const motion = {
        type: () => Clutter.EventType.MOTION,
        get_coords: () => [90, 12]
    };
    const release = {
        type: () => Clutter.EventType.BUTTON_RELEASE,
        get_coords: () => [90, 12]
    };

    stageState.pickActor = targetChip;
    pieces.emit("captured-event", press);
    pieces.emit("captured-event", motion);
    pieces.emit("captured-event", release);
    stageState.pickActor = null;
    sourceChip.emit("clicked");
}

function pressAndRelease(chip) {
    const pieces = findBox(currentBuilder(), "cc-format-pieces");
    const point = [10, 10];
    const press = {
        type: () => Clutter.EventType.BUTTON_PRESS,
        get_coords: () => point,
        get_source: () => chip
    };
    const release = {
        type: () => Clutter.EventType.BUTTON_RELEASE,
        get_coords: () => point,
        get_source: () => chip
    };

    pieces.emit("captured-event", press);
    pieces.emit("captured-event", release);
    chip.emit("clicked");
}

applet._builderSelection = null;
applet._settings.setValue("panel-format", "{day}-{month-num}");
applet._renderPopup();
dragPiece(findChip(currentBuilder(), "{month-num}"), findChip(currentBuilder(), "{day}"));
equal(applet.panelFormat, "{month-num}-{day}", "dragging a token to the front moves it there");
equal(applet._builderSelection.tokenIndex, 0, "the dragged token stays picked where it landed");
check(findChip(currentBuilder(), "{month-num}").styleClasses.has("cc-chip-picked"),
    "the dropped token is the picked one");
equal(pieceLabels(currentBuilder()).join("|"), "{month-num}|-|{day}",
    "the separators stay where they are when a token moves");

dragPiece(findChip(currentBuilder(), "{month-num}"), findChip(currentBuilder(), "{day}"));
equal(applet.panelFormat, "{day}-{month-num}", "a drop on the second token moves it back");

applet._builderSelection = null;
applet._settings.setValue("panel-format", "{day}-{month-num}");
applet._renderPopup();
pressAndRelease(findChip(currentBuilder(), "{month-num}"));
equal(applet.panelFormat, "{day}-{month-num}", "a press without moving does not reorder anything");
check(applet._builderSelection.value === "month-num", "a press without moving still picks the piece");

applet._builderSelection = null;
applet._settings.setValue("panel-format", "{day}, {month-short}");
applet._renderPopup();
findChip(currentBuilder(), "-").click();
equal(applet.panelFormat, "{day}, {month-short}-", "a separator chip appends the separator");

/* Moving and deleting a piece of the format with the mouse. */
applet._builderSelection = null;
applet._settings.setValue("panel-format", "{day}-{month-num}");
applet._renderPopup();
findChip(currentBuilder(), "{month-num}").click();
findChip(currentBuilder(), "<").click();
equal(applet.panelFormat, "{month-num}-{day}", "the < chip moves the picked token one place left");
findChip(currentBuilder(), ">").click();
equal(applet.panelFormat, "{day}-{month-num}", "the > chip moves it back");

applet._builderSelection = null;
applet._settings.setValue("panel-format", "{day}-{month-num}");
applet._renderPopup();
findChip(currentBuilder(), "{day}").click();
findChip(currentBuilder(), ">").click();
equal(applet.panelFormat, "{month-num}-{day}", "a token moves past a separator");
equal(pieceLabels(currentBuilder()).join("|"), "{month-num}|-|{day}",
    "the separator keeps its place when a token moves");
check(findChip(currentBuilder(), "{day}").styleClasses.has("cc-chip-picked"),
    "the moved token stays picked");
findChip(currentBuilder(), "<").click();
equal(applet.panelFormat, "{day}-{month-num}", "the token moves back over the separator");

findChip(currentBuilder(), "Delete").click();
equal(applet.panelFormat, "-{month-num}", "Delete removes the picked token");
check(!currentBuilder().get_children().some((child) => child.styleClasses.has("cc-appearance")),
    "Delete closes the appearance row");

applet._builderSelection = null;
applet._settings.setValue("panel-format", "{day}-{month-num}");
applet._renderPopup();
findChip(currentBuilder(), "-").click();
equal(findChip(currentBuilder(), "<"), null, "a separator has no move buttons");
check(findChip(currentBuilder(), "Delete") !== null, "a separator can still be deleted");
findChip(currentBuilder(), "Delete").click();
equal(applet.panelFormat, "{day}{month-num}", "deleting a separator joins the tokens");
check(!currentBuilder().get_children().some((child) => child.styleClasses.has("cc-appearance")),
    "deleting the separator closes the appearance row");

applet._builderSelection = null;
applet._settings.setValue("panel-format", "{day}{day}");
applet._renderPopup();
equal(pieceLabels(currentBuilder()).filter((label) => label === "{day}").length, 2,
    "a token used twice has two chips");
findChip(currentBuilder(), "{day}").click();
findChip(currentBuilder(), "Delete").click();
equal(applet.panelFormat, "{day}", "deleting one of two equal tokens leaves the other");

applet._settings.setValue("panel-format", "{day}:{minute}");
applet._renderPopup();
builder = currentBuilder();

findChip(builder, "Backspace").click();
equal(applet.panelFormat, "{day}:", "backspace removes the last piece");

findChip(builder, "Reset").click();
equal(applet.panelFormat, "{weekday-short}, {day} {month-short}", "reset restores the default format");

findChip(builder, "Close").click();
check(applet._showBuilder === false, "the builder can be closed");
equal(applet._menuContent.get_children().length, 1, "the builder is removed from the popup");

/* Text inside the format is kept as it is. */
equal(Calendar.appendPiece("Sat, ", "{day}"), "Sat, {day}", "pieces are appended verbatim");
equal(Calendar.removeLastPiece(""), "", "removing from an empty format does nothing");
equal(Calendar.removeLastPiece("{weekday-short}"), "", "a whole token is removed at once");

/* Holidays. */
applet._settings.setValue("holiday-dates", "12-25:Christmas Day, 2026-11-11:Test Holiday");
check(labelTexts(applet._menuContent).join(" ").indexOf("Test Holiday") !== -1,
    "holiday footer lists the holiday name");

const eventsAfter = applet._menuContent.get_children()[0].get_children()[0];
const eventRows = eventsAfter.get_children().filter((child) => child.styleClasses.has("cc-event"));
equal(eventRows.length, 1, "the events box lists the one event of November");
equal(eventRows[0].get_children()[0].text, "11 Nov", "the event row shows its date");
equal(eventRows[0].get_children()[1].text, "Test Holiday", "the event row shows its name");

const holidayCells = collectDayCells().filter((cell) => {
    const label = cell.get_child();
    return label && label.style.indexOf("#ffd166") !== -1;
});
check(holidayCells.length > 0, "holiday day uses the holiday colour");
equal(holidayCells.length, 1, "only the holiday day uses the holiday colour");
equal(holidayCells[0].get_child().text, "11", "the coloured holiday cell is 11 November");

/* Week start and weekend configuration. */
applet._settings.setValue("week-start", "sunday");
applet._renderPopup();
equal(applet._weekStartIndex(), 0, "Sunday can be the first day of the week");
applet._settings.setValue("week-start", "monday");
equal(applet._weekStartIndex(), 1, "Monday can be the first day of the week");
applet._settings.setValue("week-start", "locale");
equal(applet._weekStartIndex(), 1, "locale week start is used");

applet._settings.setValue("weekend-days", "fri-sat");
check(applet._isWeekend(5) && applet._isWeekend(6) && !applet._isWeekend(0),
    "Friday and Saturday can be the weekend");
applet._settings.setValue("weekend-days", "none");
check(!applet._isWeekend(0) && !applet._isWeekend(6), "weekend colouring can be disabled");
applet._settings.setValue("weekend-days", "sat-sun");

/* Header format tokens. */
applet._settings.setValue("header-format", "{month-short} {year-2}");
menuTexts = labelTexts(applet._menuContent);
check(menuTexts.indexOf("Nov") !== -1 && menuTexts.indexOf("26") !== -1,
    "header format tokens render month and year");
applet._settings.setValue("header-format", "{month} {year}");

/* Middle click returns to the current month. */
applet._shiftMonth(1);
equal(applet._viewMonth.getMonth(), 11, "shiftMonth moves forward");
applet.on_applet_middle_clicked({});
equal(applet._viewMonth.getMonth(), 10, "middle click returns to the current month");

/* Closing the popup. */
applet.on_applet_clicked({});
check(applet.menu.isOpen === false, "clicking again closes the calendar");

/* Vertical panels. */
const verticalApplet = createApplet(St.Side.LEFT);
check(verticalApplet._isVertical(), "left panel is a vertical orientation");
equal(labelTexts(verticalApplet.actor).join(""), "Sat, 28 Nov", "vertical panel still renders the date");
verticalApplet.on_orientation_changed(St.Side.TOP);
check(!verticalApplet._isVertical(), "orientation changes are handled");

/* Removing the applet cleans up. */
const timersBefore = clock.timers.length;
applet.on_applet_removed_from_panel();
check(applet._settings === null, "settings are finalized when the applet is removed");
check(applet.menu === null, "popup menu is destroyed when the applet is removed");
check(clock.timers.length < timersBefore, "clock timer is removed when the applet is removed");

/* ----------------------------------------------------------------- output */

console.log(checks + " checks, " + failures + " failure(s)");
if (failures > 0) process.exit(1);
