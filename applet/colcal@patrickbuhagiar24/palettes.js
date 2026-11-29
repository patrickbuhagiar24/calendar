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
    "nav",
    "selected",
    "hover",
    "monthNumber",
    "events"
];

/* Settings key of each role that has a colour setting.
 *
 * The colours of the panel are not settings: every piece of the panel format
 * names its own colour, and the colours below are what a piece that names none
 * is drawn in.  The day names and the day numbers of the window are drawn in
 * those panel colours as well, so what is left here is the frame of the window:
 * its background, its arrows, the mark of the selected date, the mark under
 * the pointer, the number of the month and the events box. */
var CUSTOM_COLOUR_KEYS = {
    popupBackground: "custom-popup-background-colour",
    nav: "custom-nav-colour",
    selected: "custom-selected-colour",
    hover: "custom-hover-colour",
    monthNumber: "custom-month-number-colour",
    events: "custom-events-colour"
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
    nav: "#9aa0a6",
    selected: "#43484d",
    hover: "#45484b",
    monthNumber: "#9aa0a6",
    events: "#9aa0a6"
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
