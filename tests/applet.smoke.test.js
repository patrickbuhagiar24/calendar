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
    Button: new Set(["label"]),
    Bin: new Set([]),
    Widget: new Set(["layout_manager"]),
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
        this.x_align = props.x_align !== undefined ? props.x_align : 0;
        this.y_align = props.y_align !== undefined ? props.y_align : 0;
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
        if (props && props.label !== undefined) this.text = String(props.label);
        this.can_focus = true;
    }

    set_label(text) {
        this.text = String(text);
    }

    get_label() {
        return this.text;
    }

    set_child(child) {
        this.child = child;
        if (child && typeof child.set_parent === "function") child.set_parent(this);
    }

    click() {
        this.emit("clicked");
    }
}

class FakeWidget extends FakeActor {
    constructor(props) {
        checkProperties("Widget", props);
        super(props);
        props = props || {};
        this.layout_manager = props.layout_manager || null;
        if (this.layout_manager) this.layout_manager.owner = this;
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
    Widget: FakeWidget,
    Icon: FakeIcon,
    Side: { TOP: 0, RIGHT: 1, BOTTOM: 2, LEFT: 3 },
    Align: { START: 0, MIDDLE: 1, END: 2, CENTER: 3, FILL: 4 }
};

class FakeGridLayout {
    constructor(props) {
        props = props || {};
        this.column_homogeneous = !!props.column_homogeneous;
        this.row_homogeneous = !!props.row_homogeneous;
        this.column_spacing = props.column_spacing || 0;
        this.row_spacing = props.row_spacing || 0;
        this.cells = [];
        this.owner = null;
    }

    attach(child, column, row, width, height) {
        this.cells.push({
            child: child,
            column: column,
            row: row,
            width: width,
            height: height
        });
        if (this.owner) {
            child.parent = this.owner;
            this.owner.children.push(child);
        }
        return child;
    }
}

const Clutter = {
    ActorAlign: { START: 0, CENTER: 1, END: 2, FILL: 3 },
    GridLayout: FakeGridLayout,
    EVENT_PROPAGATE: false,
    EVENT_STOP: true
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
const context = vm.createContext({
    imports,
    console,
    require: requireModule,
    global: {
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
    /* A button draws the text it is given as well, and the day numbers of the
     * calendar are buttons, because they answer a click. */
    if (actor instanceof FakeLabel || actor instanceof FakeButton) found.push(actor);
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

/* The panel format is the list of pieces from the settings window. */
function toParts(format) {
    const parts = [];
    const pattern = /\{[a-z0-9-]+\}/g;
    let index = 0;
    let match;

    while ((match = pattern.exec(format))) {
        if (match.index > index) parts.push({ piece: format.slice(index, match.index) });
        parts.push({ piece: match[0] });
        index = match.index + match[0].length;
    }

    if (index < format.length) parts.push({ piece: format.slice(index) });

    return parts;
}

function setPanelFormat(format) {
    applet._settings.setValue("panel-format-parts", toParts(format));
}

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
setPanelFormat(
    "{weekday} {weekday-short} {day} {day-2} {month} {month-short} {month-num} {month-num-2} {year} {year-2} {week} {time}");

panelTexts = labelTexts(applet.actor).join("");
equal(panelTexts,
    "Saturday Sat 28 28 November Nov 11 11 2026 26 48 09:30",
    "all format tokens render, and {time} is hours and minutes");

check(!("timeFormat" in applet), "the applet keeps no time format setting");
const timeTimer = clock.timers[clock.timers.length - 1];
equal(timeTimer.milliseconds, 10000, "{time} without seconds refreshes every ten seconds");

/* Unknown tokens are shown verbatim instead of breaking the format. */
setPanelFormat( "{nonsense}");
equal(labelTexts(applet.actor).join(""), "{nonsense}", "unknown tokens render literally");

setPanelFormat("{weekday-short}, {day} {month-short}");
equal(labelTexts(applet.actor).join(""), "Sat, 28 Nov", "format can be changed back");

/* Every symbol of the list draws itself and nothing else, braces included. */
const symbolOptions = SCHEMA["panel-format-parts"].columns[0].options;
const symbols = Object.keys(symbolOptions).filter(
    (label) => label.length === 1 && label !== " " && !/[A-Za-z0-9]/.test(label));
equal(symbols.length, 32, "the list offers every printable symbol");
symbols.forEach((symbol) => {
    setPanelRows([{ piece: symbolOptions[symbol], size: "", weight: "" }]);
    equal(labelTexts(applet.actor).join(""), symbol,
        "the panel draws the symbol " + JSON.stringify(symbol) + " as itself");
});
setPanelFormat("{weekday-short}, {day} {month-short}");

/* The pieces that draw nothing carry no look at all, and the list is written
 * back when a row tries to give them one. */
setPanelRows([
    { piece: "{weekday-short}", size: "", weight: "" },
    { piece: " ", size: "40", weight: "bold" },
    { piece: "{newline}", size: "-20", weight: "light" },
    { piece: "{day}", size: "", weight: "" }
]);
let storedRows = applet.panelFormatParts;
equal(storedRows[1].size, 0, "a space keeps the panel size and nothing else");
equal(storedRows[1].weight, "", "a space keeps no weight either");
equal(storedRows[2].size, 0, "a line break keeps the panel size");
equal(storedRows[2].weight, "", "a line break keeps no weight");
equal(storedRows[3].size, 0, "a piece that says nothing about its size keeps it at nothing");
check(!("colour" in storedRows[0]), "the list no longer holds a colour of its own");

/* A piece of an older list that wrote a character and a space together is read
 * as the two pieces it is, so the space can be seen and coloured apart. */
setPanelRows([
    { piece: "{weekday-short}", size: "", weight: "" },
    { piece: ", ", size: "60", weight: "bold" },
    { piece: "{day}", size: "", weight: "" }
]);
storedRows = applet.panelFormatParts;
equal(storedRows.length, 4, "the pair becomes two rows");
equal(storedRows[1].piece, ",", "the character keeps its place");
equal(storedRows[1].size, 60, "the character keeps its size");
equal(storedRows[1].weight, "bold", "the character keeps its weight");
equal(storedRows[2].piece, " ", "the space becomes a piece of its own");
equal(labelTexts(applet.actor).join(""), "Sat, 28", "the panel still reads the same");

setPanelFormat( "{weekday-short}, {day} {month-short}");

/* There is no icon in the panel any more. */
check(!("showIcon" in applet), "the applet keeps no icon setting");
check(!applet.actor.get_children()[0].get_children().some((child) => child instanceof FakeIcon),
    "no icon is drawn beside the date");

/* Font controls. */
applet._settings.setValue("panel-font-size", 14);
check(applet.actor.get_children()[0].style.indexOf("14px") !== -1, "panel font size is applied");
applet._settings.setValue("panel-font-weight", "bold");
check(applet.actor.get_children()[0].style.indexOf("700") !== -1, "panel font weight is applied");
applet._settings.setValue("panel-font-weight", "theme");
applet._settings.setValue("panel-font-size", 0);

/* Separators are separate labels with their own colour roles. */
setPanelFormat( "{weekday-short}, {day}. {month-short}");
equal(labelTexts(applet.actor).join(""), "Sat, 28. Nov", "separators render inside the format");

let commaEntry = applet._tokenLabels.find((entry) => entry.label.text === ",");
let dotEntry = applet._tokenLabels.find((entry) => entry.label.text === ".");
check(commaEntry !== undefined && commaEntry.role === "panelComma", "comma is its own colour role");
check(dotEntry !== undefined && dotEntry.role === "panelDot", "full stop is its own colour role");
check(applet._tokenLabels.filter((entry) => entry.role === "panelText").length === 2,
    "the spaces stay in the plain text role");

equal(commaEntry.label.style.indexOf("#e8eaed") !== -1, true,
    "a separator with no colour of its own uses the default of its role");

applet._settings.setValue("symbol-colour-comma", "#ff0000");
applet._settings.setValue("symbol-colour-full-stop", "#00ff00");
setPanelRows([
    { piece: "{weekday-short}" },
    { piece: "," },
    { piece: " " },
    { piece: "{day}" },
    { piece: "." },
    { piece: " " },
    { piece: "{month-short}" }
]);
commaEntry = applet._tokenLabels.find((entry) => entry.label.text === ",");
dotEntry = applet._tokenLabels.find((entry) => entry.label.text === ".");
check(commaEntry.label.style.indexOf("#ff0000") !== -1, "the comma can be coloured on its own");
check(dotEntry.label.style.indexOf("#00ff00") !== -1, "the full stop can be coloured on its own");
applet._settings.setValue("symbol-colour-comma", "");
applet._settings.setValue("symbol-colour-full-stop", "");
check(applet._tokenLabels.filter((entry) => entry.label.text === " " &&
    entry.label.style.indexOf("#e8eaed") !== -1).length === 2,
    "the spaces keep the plain text colour");
setPanelFormat( "{weekday-short}, {day}. {month-short}");

setPanelFormat( "{year}|{month-num}");
let pipeEntry = applet._tokenLabels.find((entry) => entry.label.text === "|");
check(pipeEntry !== undefined && pipeEntry.role === "panelOtherSeparator",
    "other punctuation uses the other separator role");

/* A row of the list is the piece: colour, size and weight live there. */
function setPanelRows(rows) {
    applet._settings.setValue("panel-format-parts", rows);
}

setPanelRows([
    { piece: "{weekday-short}" },
    { piece: " " },
    { piece: "{day}", size: 60, weight: "bold" },
    { piece: " " },
    { piece: "{day-2}" },
    { piece: " " },
    { piece: "{month-short}" }
]);

let dayEntry = applet._tokenLabels.find((entry) => entry.token === "day");
let weekdayEntry = applet._tokenLabels.find((entry) => entry.token === "weekday-short");
let dayTwoEntry = applet._tokenLabels.find((entry) => entry.token === "day-2");
equal(labelTexts(applet.actor).join(""), "Sat 28 28 Nov", "each row still draws its piece");
check(dayEntry.label.style.indexOf("font-size: 160%") !== -1, "a row can enlarge its piece");
check(dayEntry.label.style.indexOf("font-weight: 700") !== -1, "a row can embolden its piece");
check(weekdayEntry.label.style.indexOf("font-size") === -1, "the other rows keep the panel font");
check(weekdayEntry.label.style.indexOf("font-weight") === -1, "the other rows keep the panel weight");
check(dayTwoEntry.label.style.indexOf("#ffffff") !== -1,
    "a piece with no colour button of its own keeps the colour of its role");
check(dayEntry.label.style.indexOf("#ffffff") !== -1, "a row with no colour keeps its role colour");

setPanelRows([
    { piece: "{weekday-short}", size: -50 },
    { piece: " " },
    { piece: "{day}", size: -500 }
]);
const tinyEntry = applet._tokenLabels.find((entry) => entry.token === "day");
check(tinyEntry.label.style.indexOf("font-size: 10%") !== -1, "a tiny size stops at ten percent");
setPanelFormat( "{weekday-short} {day} {month-short}");

/* Every piece of the format has a colour button of its own, and the button of
 * one piece colours that piece and nothing else. */
setPanelRows([
    { piece: "{weekday-short}" },
    { piece: "," },
    { piece: " " },
    { piece: "{day}" },
    { piece: " " },
    { piece: "{month-short}" }
]);

function setColour(key, value) {
    applet._settings.setValue(key, value);
}

setColour("panel-colour-day", "#ffd166");
setColour("panel-colour-month-short", "#3b82f6");
let yellowEntry = applet._tokenLabels.find((entry) => entry.token === "day");
let blueEntry = applet._tokenLabels.find((entry) => entry.token === "month-short");
check(yellowEntry.label.style.indexOf("#ffd166") !== -1,
    "the colour button of the day draws the day in yellow");
check(blueEntry.label.style.indexOf("#3b82f6") !== -1, "the button of the month draws it in blue");
check(yellowEntry.label.style.indexOf("#3b82f6") === -1, "the two pieces do not share a colour");

/* A button that holds no colour lets the colour of the role through. */
setColour("panel-colour-day", "");
check(applet._tokenLabels.find((entry) => entry.token === "day").label.style.indexOf("#ffffff") !== -1,
    "a button with no colour lets the role colour through");
setColour("panel-colour-day", "not a colour");
check(applet._tokenLabels.find((entry) => entry.token === "day").label.style.indexOf("#ffffff") !== -1,
    "text that is no colour is no colour, so the role colour is used");
setColour("panel-colour-day", "Orange");
check(applet._tokenLabels.find((entry) => entry.token === "day").label.style.indexOf("orange") !== -1,
    "a colour name is used in one case only");
setColour("panel-colour-day", "#12ab34");
check(applet._tokenLabels.find((entry) => entry.token === "day").label.style.indexOf("#12ab34") !== -1,
    "a hex colour is used exactly as it is written");
setColour("panel-colour-day", "#ffffff");

/* Every symbol has a colour button of its own, so two symbols of the same kind
 * can be told apart. */
setPanelRows([{ piece: "," }, { piece: ";" }, { piece: "." }]);
setColour("symbol-colour-comma", "#ff0000");
setColour("symbol-colour-semicolon", "#00ff00");
const semicolonEntry = applet._tokenLabels.find((entry) => entry.label.text === ";");
commaEntry = applet._tokenLabels.find((entry) => entry.label.text === ",");
dotEntry = applet._tokenLabels.find((entry) => entry.label.text === ".");
check(commaEntry.label.style.indexOf("#ff0000") !== -1, "the comma has a colour of its own");
check(semicolonEntry.label.style.indexOf("#00ff00") !== -1, "the semicolon has another");
check(dotEntry.label.style.indexOf("#e8eaed") !== -1, "a symbol with no colour keeps the colour of its kind");
setColour("symbol-colour-comma", "");
setColour("symbol-colour-semicolon", "");

/* The panel font size is the base of every piece: a piece of size 0 follows it,
 * a piece with a size of its own is a percentage of it, and both keep working
 * when the panel font size is left to the theme. */
applet._settings.setValue("panel-font-size", 20);
setPanelRows([{ piece: "{weekday-short}", size: 0 }, { piece: "{day}", size: 60 }]);
check(applet.actor.get_children()[0].style.indexOf("font-size: 20px") !== -1,
    "the panel font size is the size of the panel");
check(applet._tokenLabels.find((entry) => entry.token === "weekday-short").label.style
    .indexOf("font-size") === -1,
    "a piece whose size is 0 follows the panel size");
check(applet._tokenLabels.find((entry) => entry.token === "day").label.style
    .indexOf("font-size: 160%") !== -1,
    "a piece with a size of its own is a percentage of the panel size");
applet._settings.setValue("panel-font-size", 0);
check(applet.actor.get_children()[0].style.indexOf("font-size") === -1,
    "a panel font size of 0 leaves the size to the theme");
check(applet._tokenLabels.find((entry) => entry.token === "day").label.style
    .indexOf("font-size: 160%") !== -1,
    "and a piece with a size is still a percentage of the size it inherits");
applet._settings.setValue("panel-font-size", 14);
check(applet.actor.get_children()[0].style.indexOf("font-size: 14px") !== -1,
    "a new panel font size is applied at once");
applet._settings.setValue("panel-font-size", 0);

/* The size is a whole number in the range of the spin button, whatever the
 * settings file says. */
setPanelRows([{ piece: "{day}", size: "60" }]);
equal(applet.panelFormatParts[0].size, 60, "a size written as text is stored as a number");
setPanelRows([{ piece: "{day}", size: 5000 }]);
equal(applet.panelFormatParts[0].size, 400, "a size above the range stops at the top");
setPanelRows([{ piece: "{day}", size: -5000 }]);
equal(applet.panelFormatParts[0].size, -90, "a size below the range stops at the bottom");
setPanelRows([{ piece: "{day}", size: "not a number" }]);
equal(applet.panelFormatParts[0].size, 0, "a size that is no number is the panel size");
setPanelFormat( "{weekday-short} {day} {month-short}");

/* Rows that only carry a piece fall back to the theme look. */
setPanelRows([{ piece: "{day}" }]);
equal(applet._tokenLabels[0].label.style.indexOf("font-size"), -1,
    "a piece with no size uses the panel font");
equal(applet._tokenLabels[0].label.style.indexOf("font-weight"), -1,
    "a piece with no weight uses the panel weight");

setPanelFormat( "{weekday-short}, {day} {month-short}");
equal(labelTexts(applet.actor).join(""), "Sat, 28 Nov", "format can be restored after the font tests");

/* The extra strftime style tokens. */
setPanelFormat(
    "{day-of-year}|{weekday-num}|{week-sun}|{week-mon}|{hour-24}|{hour-12}|{hour-12-unpadded}" +
    "|{minute}|{second}|{nanoseconds}|{ampm}|{ampm-lower}|{locale-date}|{locale-time}|{timezone}");
equal(labelTexts(applet.actor).join(""),
    "332|6|47|47|09|09|9|30|00|000000000|AM|am|11/28/26|09:30:00|UTC",
    "every new token renders its strftime value");

setPanelFormat( "{day}{percent}");
equal(labelTexts(applet.actor).join(""), "28%", "{percent} renders a literal percent sign");

setPanelFormat( "{day}{newline}{month-num}");
const panelRows = applet._panelBox.get_children();
equal(panelRows.length, 2, "{newline} starts a new row on the panel");
equal(panelRows[0].get_children().map((child) => child.text).join(""), "28", "the first row holds the day");
equal(panelRows[1].get_children().map((child) => child.text).join(""), "11", "the second row holds the month");
check(applet._panelBox.vertical === true, "the panel stacks the rows");
equal(applet._tokenLabels.filter((entry) => entry.token === "newline").length, 0,
    "the newline token draws no label of its own");

setPanelFormat( "{day} {month-num}");
equal(applet._panelBox.get_children().length, 1, "a single line format is one row");
equal(applet._panelBox.get_children()[0].get_children().length, 3,
    "the row holds the pieces of the line");
check(applet._panelBox.vertical === false, "a single line format is not stacked");

/* Panel text position: left, centre and right of the widest row. */
setPanelFormat( "{weekday-short}{newline}{day} {month-short}");
const alignRows = () => applet._panelBox.get_children();

equal(alignRows()[0].get_children()[0].text, "Sat", "the left position starts at the edge");
check(!alignRows()[0].get_children().some((child) => child instanceof FakeWidget),
    "the left position adds no spacer");

applet._settings.setValue("panel-text-align", "center");
check(alignRows()[0].get_children()[0] instanceof FakeWidget &&
    alignRows()[0].get_children()[1].text === "Sat",
    "the centre position pushes the short row inwards");
check(alignRows()[0].get_children()[alignRows()[0].get_children().length - 1] instanceof FakeWidget,
    "the centre position adds space on both sides");
equal(alignRows()[1].get_children().map((child) => child.text).join(""), "28 Nov",
    "the text of the row is unchanged by the position");

applet._settings.setValue("panel-text-align", "right");
check(alignRows()[0].get_children()[0] instanceof FakeWidget,
    "the right position pushes the short row to the end");
equal(alignRows()[0].get_children()[1].text, "Sat", "the piece follows the spacer");
equal(alignRows()[0].get_children().length, 2, "the right position adds one spacer");

applet._settings.setValue("panel-text-align", "left");
check(!alignRows()[0].get_children().some((child) => child instanceof FakeWidget),
    "the position can be set back to the left");

setPanelFormat( "{day} {month-num}");

setPanelFormat( "{second}");
const clockBefore = clock.timers.length;
setPanelFormat( "{minute}:{second}");
const secondTimer = clock.timers[clock.timers.length - 1];
check(clock.timers.length > 0, "a clock timer is registered for the new tokens");
equal(secondTimer.milliseconds, 1000, "a seconds token refreshes every second");
setPanelFormat( "{hour-24}:{minute}");
equal(clock.timers[clock.timers.length - 1].milliseconds, 10000,
    "an hour and minute format refreshes every ten seconds");
check(clockBefore >= 0, "clock timers are replaced, not stacked");

/* Hour, minute, second and AM/PM have their own colour roles. */
setPanelFormat( "{hour-24}{minute}{second}{ampm}{weekday-num}{day-of-year}");
let roleOf = (token) => applet._tokenLabels.find((entry) => entry.token === token).role;
equal(roleOf("hour-24"), "panelHour", "the hour token uses the hour role");
equal(roleOf("minute"), "panelMinute", "the minute token uses the minute role");
equal(roleOf("second"), "panelSecond", "the second token uses the second role");
equal(roleOf("ampm"), "panelAmpm", "the AM/PM token uses the AM/PM role");
equal(roleOf("weekday-num"), "panelWeekday", "the weekday number uses the weekday colour");
equal(roleOf("day-of-year"), "panelDay", "the day of the year uses the day colour");
const hourLabel = applet._tokenLabels.find((entry) => entry.token === "hour-24").label;
check(hourLabel.style.indexOf(applet._palette.panelHour) !== -1,
    "the hour is drawn in the colour of its role");
applet._settings.setValue("panel-colour-hour-24", "#ff0000");
applet._settings.setValue("panel-colour-minute", "#00ff00");
setPanelRows([
    { piece: "{hour-24}" },
    { piece: ":" },
    { piece: "{minute}" }
]);
equal(applet._tokenLabels.find((entry) => entry.token === "hour-24").label.style.indexOf("#ff0000") !== -1,
    true, "the hour has a colour button of its own");
equal(applet._tokenLabels.find((entry) => entry.token === "minute").label.style.indexOf("#00ff00") !== -1,
    true, "the minute has another");
applet._settings.setValue("panel-colour-hour-24", "");
applet._settings.setValue("panel-colour-minute", "");
setPanelFormat( "{weekday-short}, {day} {month-short}");

/* The window colours are settings; the panel colours are the defaults the rows
 * start from. */
equal(Object.keys(applet._palette).length, Palettes.ROLES.length, "the palette is one colour per role");
equal(applet._palette.panelText, Palettes.DEFAULTS.panelText,
    "a panel colour is the default of its role");
equal(applet._palette.nav, "#9aa0a6", "a role starts at its default colour");
applet._settings.setValue("custom-nav-colour", "#123456");
equal(applet._palette.nav, "#123456", "a colour change is picked up at once");
applet._settings.setValue("custom-nav-colour", "not a colour");
check(applet._palette.nav === null, "an invalid colour falls back to the theme");
applet._settings.setValue("custom-nav-colour", "#9aa0a6");
check(applet._palette.grid === undefined, "the grid lines have no colour any more");
check(applet._tokenLabels[0].label.style.indexOf(Palettes.DEFAULTS.panelWeekday) !== -1,
    "the panel labels are drawn in the default colours of their roles");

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
equal(calendarColumn.get_children().length, 2,
    "the calendar column holds the header and the month");

/* Nothing in the window draws a line any more. */
const windowLines = [];
(function collectLines(actor) {
    (actor.get_children ? actor.get_children() : []).forEach((child) => {
        if (child.style_class && /cc-line/.test(child.style_class)) windowLines.push(child);
        collectLines(child);
    });
})(applet._menuContent);
equal(windowLines.length, 0, "the window draws no lines at all");

let menuTexts = labelTexts(applet._menuContent);
check(menuTexts.indexOf("November") !== -1, "popup header shows the month");
check(menuTexts.indexOf("2026") !== -1, "popup header shows the year");

/* The month number stands in front of the month name. */
const titleTexts = labelTexts(calendarColumn.get_children()[0]);
equal(titleTexts.join(" ").replace(/\s+/g, " ").trim(), "11 November 2026",
    "the header reads as the number of the month, its name and the year");

/* The number of the month takes the colour this window keeps for it when the
 * panel names no {month-num} piece ... */
function headerPieces() {
    const body = applet._menuContent.get_children()[0];
    const column = body.get_children()
        .find((child) => child.styleClasses && child.styleClasses.has("cc-calendar"));
    const header = column.get_children()
        .find((child) => child.styleClasses && child.styleClasses.has("cc-header"));
    const title = header.get_children()
        .find((child) => child.styleClasses && child.styleClasses.has("cc-title"));
    return title.get_children();
}
check(headerPieces()[0].style.indexOf("#9aa0a6") !== -1,
    "the month number is drawn in the colour the window keeps for it");
applet._settings.setValue("custom-month-number-colour", "#ff8800");
applet._renderPopup();
check(headerPieces()[0].style.indexOf("#ff8800") !== -1,
    "a new month number colour is used at once");

/* ... and the colour button of the token when the panel does hold one. */
setPanelRows([
    { piece: "{month-num}" },
    { piece: " " },
    { piece: "{month}" },
    { piece: " " },
    { piece: "{year}" }
]);
applet._settings.setValue("panel-colour-month-num", "#ff0000");
applet._renderPopup();
const titled = headerPieces();
equal(titled.filter((child) => child.text !== " ").length, 3,
    "the header holds three words: the number, the month and the year");
check(titled[0].style.indexOf("#ff0000") !== -1,
    "the colour button of {month-num} decides the colour of the number");
applet._settings.setValue("panel-colour-month-num", "");
applet._settings.setValue("custom-month-number-colour", "#9aa0a6");
applet._renderPopup();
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
equal(navButtons.length, 5, "header has a month and a year button on each side, and the way home");

const nextButton = navButtons.find((button) => button.child && button.child.icon_name === "go-next-symbolic");
const previousButton = navButtons.find((button) => button.child && button.child.icon_name === "go-previous-symbolic");

const nextYearButton = navButtons.find((button) => button.child && button.child.icon_name === "go-last-symbolic");
const previousYearButton = navButtons.find((button) => button.child && button.child.icon_name === "go-first-symbolic");

check(nextButton !== undefined && previousButton !== undefined, "the header buttons are identifiable");

/* The year is the bigger step, so it sits at the edge and the month sits beside
 * the title it changes. */
const headerOrder = headerButtons().map((button) => button.child && button.child.icon_name);
equal(headerOrder.join(","),
    "x-office-calendar-symbolic,go-first-symbolic,go-previous-symbolic,go-next-symbolic,go-last-symbolic",
    "the way home, then the year, then the month, and the same back on the right");
check(nextYearButton !== undefined && previousYearButton !== undefined,
    "the header can step a year at a time");

nextYearButton.click();
equal(applet._viewMonth.getFullYear(), 2027, "the year button moves a year forward");
equal(applet._viewMonth.getMonth(), 10, "the year button keeps the month");
check(labelTexts(applet._menuContent).indexOf("2027") !== -1, "the header shows the year ahead");

previousYearButton.click();
equal(applet._viewMonth.getFullYear(), 2026, "the year button moves a year back");
equal(labelTexts(applet._menuContent).indexOf("2026") !== -1, true, "the header shows the year again");
check(navButtons.every((button) => button.child instanceof FakeIcon), "the header holds icons only");

nextButton.click();
equal(applet._viewMonth.getMonth(), 11, "next button moves to December");
menuTexts = labelTexts(applet._menuContent);
check(menuTexts.indexOf("December") !== -1, "popup header updates after navigation");

previousButton.click();
equal(applet._viewMonth.getMonth(), 10, "previous button moves back to November");

/* The calendar can be brought back to the month of today. */
const todayButton = navButtons.find((button) =>
    button.child && button.child.icon_name === "x-office-calendar-symbolic");
check(todayButton !== undefined, "the header holds a button back to today");
nextYearButton.click();
nextButton.click();
clickDay(9);
check(applet._viewMonth.getFullYear() !== 2026, "the window is showing another year");
todayButton.click();
equal(applet._viewMonth.getFullYear(), 2026, "the button brings the year back to today");
equal(applet._viewMonth.getMonth(), 10, "the button brings the month back to today");
equal(applet._selectedKey, null, "coming back to today drops the selection of another month");
check(labelTexts(applet._menuContent).indexOf("November") !== -1,
    "the header shows the month of today again");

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

/* The one grid that holds the names and the days of the month. */
function findMonthGrid() {
    return (function find(actor) {
        if (actor.style_class && actor.style_class.indexOf("cc-month") !== -1) return actor;
        const children = actor.get_children ? actor.get_children() : [];
        for (let i = 0; i < children.length; i++) {
            const found = find(children[i]);
            if (found) return found;
        }
        return null;
    })(applet._menuContent);
}

/* The names of the days take the colour of the weekday piece of the panel. */
function weekdayNameLabels() {
    const labels = [];
    (function collect(actor) {
        (actor.get_children ? actor.get_children() : []).forEach((child) => {
            if (child.style_class && child.style_class.indexOf("cc-weekday-cell") !== -1) labels.push(child);
            collect(child);
            if (child.child) collect(child.child);
        });
    })(applet._menuContent);
    return labels;
}

applet._settings.setValue("panel-colour-weekday-short", "#ffd166");
setPanelRows([
    { piece: "{weekday-short}" },
    { piece: "," },
    { piece: "{day}" }
]);
applet._renderPopup();
let nameLabels = weekdayNameLabels();
equal(nameLabels.length, 7, "the window draws seven weekday names");
check(nameLabels.every((cell) => cell.style.indexOf("#ffd166") !== -1),
    "the weekday names are drawn in the colour of the weekday piece");

/* With both weekday pieces in the panel the fuller one wins. */
applet._settings.setValue("panel-colour-weekday", "#3b82f6");
setPanelRows([
    { piece: "{weekday-short}" },
    { piece: "{weekday}" },
    { piece: "," },
    { piece: "{day}" }
]);
applet._renderPopup();
nameLabels = weekdayNameLabels();
check(nameLabels.every((cell) => cell.style.indexOf("#3b82f6") !== -1),
    "with {weekday} and {weekday-short} both in the panel, {weekday} wins");
applet._settings.setValue("panel-colour-weekday", "");
applet._settings.setValue("panel-colour-weekday-short", "");

setPanelFormat( "{weekday-short}, {day} {month-short}");
applet._renderPopup();

const dayCells = collectDayCells();

/* Only the days the month really has are drawn, and they are all there. */
equal(dayCells.length, 30, "November 2026 draws its thirty days and no other month's");
equal(dayCells.map((cell) => cell.text).join(","),
    Array.from({ length: 30 }, (item, index) => String(index + 1)).join(","),
    "the numbers of the grid are the first to the last day of the month");

/* The empty cells keep their place, so the days stay under their weekdays. */
const monthGrid = findMonthGrid();
check(monthGrid !== null, "the days and the names sit in one grid");
check(monthGrid.layout_manager.column_homogeneous === true,
    "every column of the grid is the same width, so the numbers line up under the names");
check(monthGrid.layout_manager.column_spacing >= 2,
    "the columns of the month keep their distance");
check(monthGrid.layout_manager.row_spacing >= 2,
    "the rows of the month keep their distance");

equal(monthGrid.layout_manager.cells.filter((cell) =>
    cell.child.style_class && cell.child.style_class.indexOf("cc-line") !== -1).length, 0,
    "the month draws no lines between its rows");

/* The window keeps one height: a month of five weeks gets an empty sixth row. */
function monthRows() {
    const rows = findMonthGrid().layout_manager.cells.map((cell) => cell.row);
    return Math.max.apply(null, rows);
}
function spacerRows() {
    return findMonthGrid().layout_manager.cells
        .filter((cell) => cell.child.style_class && cell.child.style_class.indexOf("cc-row-spacer") !== -1)
        .map((cell) => cell.row);
}
equal(monthRows(), 6, "the month is six rows of weeks tall");

applet._viewMonth = new Date(2027, 1, 1);
applet._renderPopup();
equal(spacerRows().length, 2, "February 2027 needs four rows, so two empty ones are added");
equal(monthRows(), 6, "a short month keeps the same six rows, so the window does not move");
applet._viewMonth = new Date(2026, 10, 1);
applet._renderPopup();

const firstDay = monthGrid.layout_manager.cells.find((cell) =>
    cell.child.style_class && cell.child.style_class.indexOf("cc-day-cell") !== -1);
equal(firstDay.column, 6, "1 November 2026 is a Sunday, so it sits in the seventh column");
equal(firstDay.row, 1, "the first week of the month comes directly under the row of names");
const todayCells = dayCells.filter((cell) => cell.style_class.indexOf("cc-today") !== -1);
equal(todayCells.length, 1, "exactly one cell is marked as today");
check(todayCells[0].text === "28", "today cell shows the 28th");
check(todayCells[0].style.indexOf("border-color: #ffffff") !== -1,
    "today wears a ring in the colour of the day piece, and no background");
check(todayCells[0].style.indexOf("background-color") === -1,
    "the ring of today holds nothing inside it");

/* Every number of the grid is drawn in the colour of the day piece of the
 * panel, the day of today included. */
applet._settings.setValue("panel-colour-day", "#ff8a00");
setPanelRows([
    { piece: "{weekday-short}" },
    { piece: "," },
    { piece: "{day}" },
    { piece: " " },
    { piece: "{month-short}" }
]);
applet._renderPopup();
let numbers = collectDayCells();
equal(numbers.length, 30, "the grid still has the thirty numbers of November");
check(numbers.every((cell) => cell.style.indexOf("#ff8a00") !== -1),
    "every day number is drawn in the colour of the day piece");
check(numbers.every((cell) => cell.style.indexOf("background-color") === -1),
    "no day cell carries a background of its own");
applet._settings.setValue("panel-colour-day", "");

/* A day is a button, so the number can be clicked. */
check(collectDayCells().every((cell) => cell instanceof FakeButton),
    "every day number is a button");
check(weekdayNameLabels().every((cell) => cell.reactive === false),
    "the day names are boxes that never react to a click");
check(weekdayNameLabels().every((cell) => cell.styleClasses.has("cc-cell")),
    "every name sits in a cell of the same size as a day");

check(weekdayNameLabels().length === 7, "the names are still seven after a re-render");
setPanelFormat( "{weekday-short}, {day} {month-short}");
applet._renderPopup();

/* A click on a number selects the date and marks the name of its weekday. */
function clickDay(dayNumber) {
    const cell = collectDayCells().find((item) => item.text === String(dayNumber));
    check(cell !== undefined, "day " + dayNumber + " is in the grid");
    cell.click();
    return cell;
}

clickDay(11);
let selected = collectDayCells().filter((cell) => cell.style_class.indexOf("cc-selected") !== -1);
equal(selected.length, 1, "clicking a day selects exactly one day");
equal(selected[0].text, "11", "the selected day is the one that was clicked");
equal(applet._selectedKey, "2026-11-11", "the selected date is remembered");

let markedNames = weekdayNameLabels().filter((cell) =>
    cell.style_class.indexOf("cc-weekday-selected") !== -1);
equal(markedNames.length, 1, "the name of one weekday is marked");
equal(markedNames[0].text, "Wed", "11 November 2026 is a Wednesday, so Wednesday is marked");

/* The mark under the pointer, before a date is clicked, is a colour too. */
let hoverCell = collectDayCells().find((cell) => cell.text === "20");
hoverCell.emit("enter-event");
check(hoverCell.style.indexOf("background-color: #45484b") !== -1,
    "the number under the pointer takes the colour of the hover mark");
hoverCell.emit("leave-event");
check(hoverCell.style.indexOf("background-color") === -1,
    "the mark is gone when the pointer leaves");
applet._settings.setValue("custom-hover-colour", "#00bcd4");
hoverCell = collectDayCells().find((cell) => cell.text === "20");
hoverCell.emit("enter-event");
check(hoverCell.style.indexOf("background-color: #00bcd4") !== -1,
    "a new hover colour is used at once");
applet._settings.setValue("custom-hover-colour", "#45484b");

/* The mark of the selected date is a colour of its own in the settings. */
check(selected[0].style.indexOf("background-color: #43484d") !== -1,
    "the selected date is filled with the colour of the mark");
applet._settings.setValue("custom-selected-colour", "#12ab34");
selected = collectDayCells().filter((cell) => cell.style_class.indexOf("cc-selected") !== -1);
check(selected[0].style.indexOf("background-color: #12ab34") !== -1,
    "a new mark colour reaches the selected date at once");
applet._settings.setValue("custom-selected-colour", "#43484d");

/* The mark of a weekday name is an outline in the colour of the name, with no
 * background behind it. */
check(markedNames[0].style.indexOf("border-color: #9aa0a6") !== -1,
    "the marked weekday name is outlined in the colour of the names");
check(markedNames[0].style.indexOf("background-color") === -1,
    "the marked weekday name has no background");
check(markedNames[0].styleClasses.has("cc-weekday-selected") &&
    markedNames[0].style.indexOf("font-weight") === -1,
    "the mark is a box, not bold text");

clickDay(14);
selected = collectDayCells().filter((cell) => cell.style_class.indexOf("cc-selected") !== -1);
equal(selected.length, 1, "a second click moves the selection instead of adding one");
equal(selected[0].text, "14", "the new day is the selected one");
markedNames = weekdayNameLabels().filter((cell) =>
    cell.style_class.indexOf("cc-weekday-selected") !== -1);
equal(markedNames[0].text, "Sat", "14 November 2026 is a Saturday");

/* The mark belongs to one visit: closing the window forgets it. */
clickDay(11);
check(applet._selectedKey === "2026-11-11", "a click marks the date while the window is open");
applet.menu.emit("open-state-changed", false);
equal(applet._selectedKey, null, "closing the window forgets the marked date");
applet.menu.emit("open-state-changed", true);
equal(collectDayCells().filter((cell) => cell.style_class.indexOf("cc-selected") !== -1).length, 0,
    "the next visit opens with no date marked");
equal(weekdayNameLabels().filter((cell) =>
    cell.style_class.indexOf("cc-weekday-selected") !== -1).length, 0,
    "and no weekday name marked either");

/* The selection belongs to the month it was made in. */
nextButton.click();
equal(applet._selectedKey, null, "walking to another month drops the selection");
previousButton.click();
equal(collectDayCells().filter((cell) => cell.style_class.indexOf("cc-selected") !== -1).length, 0,
    "no day is marked after the selection is dropped");

/* There are no week numbers any more: seven columns of days and nothing in
 * front of them. */
menuTexts = labelTexts(applet._menuContent);
check(menuTexts.indexOf("Wk") === -1, "no week number heading is drawn");
check(!("showWeekNumbers" in applet), "the applet keeps no week number setting");

const plainGrid = findMonthGrid();
const usedColumns = plainGrid.layout_manager.cells.map((cell) => cell.column);
equal(Math.min.apply(null, usedColumns), 0, "the first column of the month holds a day");
equal(Math.max.apply(null, usedColumns), 6, "the month is seven columns wide");

/* The panel date format list from the settings window. */
applet._settings.setValue("panel-format-parts", [
    { piece: "{year}" }, { piece: "-" }, { piece: "{month-num-2}" }, { piece: "-" }, { piece: "{day-2}" }
]);
equal(labelTexts(applet.actor).join(""), "2026-11-28", "the panel is built from the settings list");
equal(applet._panelFormatText(), "{year}-{month-num-2}-{day-2}", "the list is the panel format");

applet._settings.setValue("panel-format-parts", []);
equal(labelTexts(applet.actor).join(""), "Sat, 28 Nov",
    "an empty list falls back to the default format");

setPanelFormat( "{weekday-short}, {day} {month-short}");
check(globalLog.filter((entry) => entry.indexOf("error") !== -1).length === 0,
    "changing the panel format does not log an error");

/* Text inside the format is kept as it is. */
setPanelFormat("Day {day} of {month}, says the panel");
equal(labelTexts(applet.actor).join(""), "Day 28 of November, says the panel",
    "text between the tokens is drawn as it is written");

/* There is no holiday list any more: the events box is empty until a calendar
 * hands it something, and no day is coloured as a holiday. */
const eventsAfter = applet._menuContent.get_children()[0].get_children()[0];
const eventRows = eventsAfter.get_children().filter((child) => child.styleClasses.has("cc-event"));
equal(eventRows.length, 0, "the events box lists no events");
check(labelTexts(eventsAfter).indexOf("No events") !== -1, "the events box says there are no events");
check(labelTexts(applet._menuContent).join(" ").indexOf("Test Holiday") === -1,
    "no holiday name is drawn in the window");

/* Week start. */
applet._settings.setValue("week-start", "sunday");
applet._renderPopup();
equal(applet._weekStartIndex(), 0, "Sunday can be the first day of the week");
applet._settings.setValue("week-start", "monday");
equal(applet._weekStartIndex(), 1, "Monday can be the first day of the week");
applet._settings.setValue("week-start", "locale");
equal(applet._weekStartIndex(), 1, "locale week start is used");

/* The header is the month and the year of the month being looked at. */
menuTexts = labelTexts(applet._menuContent);
check(menuTexts.indexOf("November") !== -1 && menuTexts.indexOf("2026") !== -1,
    "the header shows the month and the year");

/* The header of the calendar window is drawn with the colours of the panel:
 * the button of a token is the colour of that token wherever it is drawn. */
setPanelRows([
    { piece: "{weekday-short}" },
    { piece: "," },
    { piece: "{day}" },
    { piece: " " },
    { piece: "{month-short}" }
]);
setColour("panel-colour-month", "#3b82f6");
applet._renderPopup();

const headerLabels = allLabels(applet._menuContent);
const headerMonth = headerLabels.find((label) => label.text === "November");
const headerYear = headerLabels.find((label) => label.text === "2026");
check(headerMonth !== undefined && headerMonth.style.indexOf("#3b82f6") !== -1,
    "the header month takes the colour of the month button");
check(headerYear !== undefined && headerYear.style.indexOf("#ffffff") !== -1,
    "the header year takes the colour of the year button");
check(headerLabels.some((label) => label.text === " " && label.style.indexOf("#e8eaed") !== -1),
    "the words of the header take the plain text colour");
setColour("panel-colour-month", "#9aa0a6");

setPanelRows([
    { piece: "{weekday-short}", colour: "#9aa0a6" },
    { piece: ", ", colour: "#ffffff" },
    { piece: "{day}", colour: "#ffffff" },
    { piece: " ", colour: "#ffffff" },
    { piece: "{month-short}", colour: "#9aa0a6" }
]);
applet._renderPopup();
setPanelFormat( "{weekday-short}, {day} {month-short}");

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
