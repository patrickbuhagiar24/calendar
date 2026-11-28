/* Colcal - colour roles and built-in palettes.
 *
 * Every visual part of the applet has a "role".  A palette maps roles to CSS
 * colours.  The applet resolves the active palette from the "colour-scheme"
 * setting:
 *
 *   theme          -> every role is null, so the Cinnamon theme is used
 *   mint-dark      -> built-in palette
 *   mint-light     -> built-in palette
 *   solarized-dark -> built-in palette
 *   nord           -> built-in palette
 *   custom         -> the individual "custom-*-colour" settings are used
 *
 * This module has no GJS imports so it can be unit tested with Node.
 */

var ROLES = [
    "panelText",
    "panelWeekday",
    "panelDay",
    "panelMonth",
    "panelYear",
    "panelTime",
    "panelHour",
    "panelMinute",
    "panelSecond",
    "panelAmpm",
    "panelWeek",
    "panelComma",
    "panelDot",
    "panelDash",
    "panelSlash",
    "panelColon",
    "panelOtherSeparator",
    "popupBackground",
    "header",
    "headerYear",
    "nav",
    "weekdayHeader",
    "weekdayHeaderBackground",
    "dayCell",
    "weekendCell",
    "weekendCellBackground",
    "otherMonthCell",
    "todayCell",
    "todayBackground",
    "holidayCell",
    "holidayBackground",
    "weekNumber",
    "weekNumberBackground",
    "grid",
    "footer"
];

/* Settings key used by each role when "colour-scheme" is "custom". */
var CUSTOM_COLOUR_KEYS = {
    panelText: "custom-panel-text-colour",
    panelWeekday: "custom-panel-weekday-colour",
    panelDay: "custom-panel-day-colour",
    panelMonth: "custom-panel-month-colour",
    panelYear: "custom-panel-year-colour",
    panelTime: "custom-panel-time-colour",
    panelHour: "custom-panel-hour-colour",
    panelMinute: "custom-panel-minute-colour",
    panelSecond: "custom-panel-second-colour",
    panelAmpm: "custom-panel-ampm-colour",
    panelWeek: "custom-panel-week-colour",
    panelComma: "custom-panel-comma-colour",
    panelDot: "custom-panel-dot-colour",
    panelDash: "custom-panel-dash-colour",
    panelSlash: "custom-panel-slash-colour",
    panelColon: "custom-panel-colon-colour",
    panelOtherSeparator: "custom-panel-other-separator-colour",
    popupBackground: "custom-popup-background-colour",
    header: "custom-header-colour",
    headerYear: "custom-header-year-colour",
    nav: "custom-nav-colour",
    weekdayHeader: "custom-weekday-header-colour",
    weekdayHeaderBackground: "custom-weekday-header-background-colour",
    dayCell: "custom-day-cell-colour",
    weekendCell: "custom-weekend-cell-colour",
    weekendCellBackground: "custom-weekend-cell-background-colour",
    otherMonthCell: "custom-other-month-colour",
    todayCell: "custom-today-colour",
    todayBackground: "custom-today-background-colour",
    holidayCell: "custom-holiday-colour",
    holidayBackground: "custom-holiday-background-colour",
    weekNumber: "custom-week-number-colour",
    weekNumberBackground: "custom-week-number-background-colour",
    grid: "custom-grid-colour",
    footer: "custom-footer-colour"
};

var PRESETS = {
    "theme": {},

    "mint-dark": {
        panelText: "#e8eaed",
        panelWeekday: "#9aa0a6",
        panelDay: "#ffffff",
        panelMonth: "#9aa0a6",
        panelYear: "#ffffff",
        panelTime: "#e8eaed",
        panelWeek: "#9aa0a6",
        panelComma: "#e8eaed",
        panelDot: "#e8eaed",
        panelDash: "#e8eaed",
        panelSlash: "#e8eaed",
        panelColon: "#e8eaed",
        panelOtherSeparator: "#e8eaed",
        popupBackground: "#2b2e31",
        header: "#ffffff",
        headerYear: "#9aa0a6",
        nav: "#9aa0a6",
        weekdayHeader: "#9aa0a6",
        weekdayHeaderBackground: "#34383c",
        dayCell: "#e8eaed",
        weekendCell: "#ff8a80",
        weekendCellBackground: "#302c2c",
        otherMonthCell: "#6b7075",
        todayCell: "#ffffff",
        todayBackground: "#3f7a1f",
        holidayCell: "#ffd166",
        holidayBackground: "#3b352a",
        weekNumber: "#7f858b",
        weekNumberBackground: "#34383c",
        grid: "#3b3f43",
        footer: "#9aa0a6"
    },

    "mint-light": {
        panelText: "#1f2328",
        panelWeekday: "#57606a",
        panelDay: "#1f2328",
        panelMonth: "#57606a",
        panelYear: "#1f2328",
        panelTime: "#1f2328",
        panelWeek: "#57606a",
        panelComma: "#1f2328",
        panelDot: "#1f2328",
        panelDash: "#1f2328",
        panelSlash: "#1f2328",
        panelColon: "#1f2328",
        panelOtherSeparator: "#1f2328",
        popupBackground: "#ffffff",
        header: "#1f2328",
        headerYear: "#57606a",
        nav: "#57606a",
        weekdayHeader: "#57606a",
        weekdayHeaderBackground: "#f1f3f5",
        dayCell: "#1f2328",
        weekendCell: "#cf222e",
        weekendCellBackground: "#fdf0f0",
        otherMonthCell: "#8c959f",
        todayCell: "#ffffff",
        todayBackground: "#4e8a2a",
        holidayCell: "#8a5a00",
        holidayBackground: "#fff3cd",
        weekNumber: "#8c959f",
        weekNumberBackground: "#f1f3f5",
        grid: "#e3e7ea",
        footer: "#57606a"
    },

    "solarized-dark": {
        panelText: "#eee8d5",
        panelWeekday: "#93a1a1",
        panelDay: "#fdf6e3",
        panelMonth: "#93a1a1",
        panelYear: "#fdf6e3",
        panelTime: "#eee8d5",
        panelWeek: "#93a1a1",
        panelComma: "#eee8d5",
        panelDot: "#eee8d5",
        panelDash: "#eee8d5",
        panelSlash: "#eee8d5",
        panelColon: "#eee8d5",
        panelOtherSeparator: "#eee8d5",
        popupBackground: "#002b36",
        header: "#eee8d5",
        headerYear: "#93a1a1",
        nav: "#93a1a1",
        weekdayHeader: "#93a1a1",
        weekdayHeaderBackground: "#073642",
        dayCell: "#93a1a1",
        weekendCell: "#cb4b16",
        weekendCellBackground: "#073642",
        otherMonthCell: "#586e75",
        todayCell: "#fdf6e3",
        todayBackground: "#268bd2",
        holidayCell: "#b58900",
        holidayBackground: "#073642",
        weekNumber: "#586e75",
        weekNumberBackground: "#073642",
        grid: "#073642",
        footer: "#93a1a1"
    },

    "nord": {
        panelText: "#eceff4",
        panelWeekday: "#d8dee9",
        panelDay: "#eceff4",
        panelMonth: "#d8dee9",
        panelYear: "#eceff4",
        panelTime: "#eceff4",
        panelWeek: "#d8dee9",
        panelComma: "#eceff4",
        panelDot: "#eceff4",
        panelDash: "#eceff4",
        panelSlash: "#eceff4",
        panelColon: "#eceff4",
        panelOtherSeparator: "#eceff4",
        popupBackground: "#2e3440",
        header: "#eceff4",
        headerYear: "#88c0d0",
        nav: "#d8dee9",
        weekdayHeader: "#d8dee9",
        weekdayHeaderBackground: "#3b4252",
        dayCell: "#e5e9f0",
        weekendCell: "#bf616a",
        weekendCellBackground: "#3b4252",
        otherMonthCell: "#616e88",
        todayCell: "#2e3440",
        todayBackground: "#88c0d0",
        holidayCell: "#ebcb8b",
        holidayBackground: "#3b4252",
        weekNumber: "#616e88",
        weekNumberBackground: "#3b4252",
        grid: "#434c5e",
        footer: "#d8dee9"
    }
};

var SCHEMES = ["mint-dark", "mint-light", "solarized-dark", "nord", "theme", "custom"];

/* Resolve the palette for a scheme.
 *
 * customValues maps role -> raw setting value.  Values are returned as given;
 * the applet validates them with Calendar.normalizeColour() so invalid input
 * falls back to the theme instead of breaking the whole calendar.
 */
function resolve(scheme, customValues) {
    let resolved = {};

    if (scheme === "custom") {
        let values = customValues || {};
        for (let i = 0; i < ROLES.length; i++) {
            let role = ROLES[i];
            let value = values[role];
            resolved[role] = value === undefined ? null : value;
        }
        return resolved;
    }

    let preset = PRESETS[scheme] || PRESETS.theme;
    for (let i = 0; i < ROLES.length; i++) {
        let role = ROLES[i];
        resolved[role] = preset[role] === undefined ? null : preset[role];
    }
    return resolved;
}

/* Hour, minute, second and AM/PM default to the time and week colours of the
 * preset, so a preset only lists the colours it really needs. */
function withTimeRoles(preset) {
    let keys = Object.keys(preset);
    if (!keys.length) return preset;

    let copy = Object.assign({}, preset);
    if (copy.panelHour === undefined) copy.panelHour = copy.panelTime;
    if (copy.panelMinute === undefined) copy.panelMinute = copy.panelTime;
    if (copy.panelSecond === undefined) copy.panelSecond = copy.panelWeek;
    if (copy.panelAmpm === undefined) copy.panelAmpm = copy.panelWeek;
    return copy;
}

for (let scheme in PRESETS) {
    PRESETS[scheme] = withTimeRoles(PRESETS[scheme]);
}

function presetFor(scheme) {
    return PRESETS[scheme] || PRESETS.theme;
}
