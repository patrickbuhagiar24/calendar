/* Colcal - colour roles and the colour every role starts with.
 *
 * Every visual part of the applet has a "role", and every role has one colour
 * setting in the settings window.  There are no colour schemes: the applet is
 * drawn with exactly the colours that are set, and the defaults below are what
 * those settings start as.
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

/* Hour, minute, second and AM/PM default to the time and week colours, so the
 * table above only lists the colours it really needs. */
function withTimeRoles(colours) {
    let copy = Object.assign({}, colours);
    if (copy.panelHour === undefined) copy.panelHour = copy.panelTime;
    if (copy.panelMinute === undefined) copy.panelMinute = copy.panelTime;
    if (copy.panelSecond === undefined) copy.panelSecond = copy.panelWeek;
    if (copy.panelAmpm === undefined) copy.panelAmpm = copy.panelWeek;
    return copy;
}

/* The colour every role starts with, and the defaults of the colour settings. */
var DEFAULTS = withTimeRoles({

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
});

/* Resolve role -> colour from the settings.
 *
 * Values are returned as given; the applet validates them with
 * Calendar.normalizeColour() so an invalid colour falls back to the theme
 * instead of breaking the whole calendar.
 */
function resolve(values) {
    let resolved = {};
    let source = values || {};

    for (let i = 0; i < ROLES.length; i++) {
        let role = ROLES[i];
        let value = source[role];
        resolved[role] = value === undefined || value === null ? DEFAULTS[role] : value;
    }

    return resolved;
}
