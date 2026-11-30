#!/usr/bin/env python3
"""Static validation for the Colcal applet.

Checks that the applet, its metadata, its settings schema and its palette
tables all agree with each other, and that nothing in the project ships text
that is not plain English ASCII.

Exit status is non zero when a check fails, so this can run in CI.
"""

import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UUID = "colcal@patrickbuhagiar24"
APPLET_DIR = os.path.join(ROOT, "applet", UUID)

errors = []
checks = 0


def check(condition, message):
    global checks
    checks += 1
    if not condition:
        errors.append(message)


def read(path):
    with open(path, "r", encoding="utf-8") as handle:
        return handle.read()


HEX_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
FUNC_COLOUR_RE = re.compile(r"^(?:rgba?|hsla?)\([^()]*\)$", re.IGNORECASE)
NAMED = {
    "transparent", "black", "white", "red", "green", "blue", "yellow", "orange",
    "purple", "pink", "brown", "gray", "grey", "silver", "gold", "teal",
    "navy", "maroon", "olive", "lime", "aqua", "cyan", "magenta", "fuchsia",
    "coral", "crimson", "indigo", "violet", "salmon", "khaki", "beige",
    "ivory", "lavender", "turquoise", "tan", "plum", "orchid", "azure",
}


def is_colour(value):
    if not isinstance(value, str) or not value.strip():
        return False
    text = value.strip()
    if HEX_RE.match(text) or FUNC_COLOUR_RE.match(text):
        return True
    return text.lower() in NAMED


def main():
    # ------------------------------------------------------------- metadata
    metadata_path = os.path.join(APPLET_DIR, "metadata.json")
    check(os.path.isfile(metadata_path), "metadata.json exists")
    metadata = json.loads(read(metadata_path))

    check(metadata.get("uuid") == UUID, "metadata uuid matches the applet directory")
    check(bool(metadata.get("name")), "metadata has a name")
    check(bool(metadata.get("description")), "metadata has a description")
    check(bool(metadata.get("icon")), "metadata has an icon")
    versions = metadata.get("cinnamon-version")
    check(isinstance(versions, list) and versions, "metadata lists supported Cinnamon versions")
    for version in versions or []:
        check(re.match(r"^\d+\.\d+$", str(version)) is not None, "cinnamon-version %r looks like X.Y" % (version,))

    # ---------------------------------------------------------------- files
    expected = {"applet.js", "calendar.js", "palettes.js", "metadata.json",
                "settings-schema.json", "stylesheet.css"}
    present = set(os.listdir(APPLET_DIR))
    check(expected <= present, "applet directory contains %s" % sorted(expected - present))

    applet_js = read(os.path.join(APPLET_DIR, "applet.js"))
    palettes_js = read(os.path.join(APPLET_DIR, "palettes.js"))

    # --------------------------------------------------------------- schema
    schema_path = os.path.join(APPLET_DIR, "settings-schema.json")
    schema = json.loads(read(schema_path))

    widget_types = {
        "entry", "textview", "switch", "checkbox", "spinbutton", "scale",
        "combobox", "radiogroup", "colorchooser", "fontchooser",
        "iconfilechooser", "filechooser", "soundfilechooser", "datechooser",
        "timechooser", "keybinding", "list", "button", "generic", "label",
        "section", "header", "separator",
    }

    settings_keys = []
    colour_keys = []

    for key, info in schema.items():
        check(isinstance(info, dict), "schema entry %s is an object" % key)
        widget = info.get("type")
        check(widget in widget_types, "schema entry %s has a known type (%r)" % (key, widget))

        if widget == "section":
            check(bool(info.get("description")), "section %s has a description" % key)
            continue

        settings_keys.append(key)
        check(bool(info.get("description")), "setting %s has a description" % key)

        if widget == "colorchooser":
            colour_keys.append(key)
            check(is_colour(info.get("default")), "setting %s has a valid colour default" % key)

        if widget == "combobox":
            options = info.get("options")
            check(isinstance(options, dict) and len(options) >= 2, "combobox %s has options" % key)
            if isinstance(options, dict):
                check(info.get("default") in options.values(),
                      "combobox %s default is one of its options" % key)

        if widget == "spinbutton":
            check(isinstance(info.get("default"), (int, float)), "spinbutton %s has a numeric default" % key)
            check("min" in info and "max" in info, "spinbutton %s has min and max" % key)

        dependency = info.get("dependency")
        if dependency:
            dep_key = re.split(r"(?:<=|>=|!=|=|<|>)", dependency, maxsplit=1)[0].lstrip("!")
            check(dep_key in schema, "dependency of %s refers to a real setting (%s)" % (key, dependency))

    # -------------------------------------------------- JS / schema coupling
    # Literal keys only: the token font settings are bound from a loop that
    # builds the key from the token name.
    bound = set(re.findall(r'settings\.bind\(\s*"([^"]+)"\s*,', applet_js))
    check(bound, "applet.js binds settings")

    tokens_source = read(os.path.join(APPLET_DIR, "calendar.js"))
    token_names = re.findall(r'"([a-z0-9-]+)"', re.search(
        r"var TOKEN_NAMES = \[(.*?)\];", tokens_source, re.S).group(1))

    for key in bound:
        check(key in schema, "applet.js binds a setting that exists in the schema: %s" % key)
        check(schema[key]["type"] != "section", "applet.js does not bind a section: %s" % key)

    for key in settings_keys:
        if key in colour_keys:
            check(key in palettes_js or key.startswith("panel-colour-")
                  or key.startswith("symbol-colour-"),
                  "colour setting %s is mapped in palettes.js" % key)
        else:
            check(key in bound, "setting %s is bound in applet.js" % key)

    # The buttons of the panel are bound from one table, so the table is what
    # has to name them all.
    check('Palettes.tokenColourKey(token)' in applet_js,
          "applet.js builds the colour key of a token from palettes.js")
    check('Palettes.symbolColourKey(symbol.name)' in applet_js,
          "applet.js builds the colour key of a symbol from palettes.js")

    roles = re.findall(r'"([A-Za-z]+)",', palettes_js.split("var CUSTOM_COLOUR_KEYS")[0])
    check(len(roles) >= 20, "palettes.js defines the colour roles")

    # Every separator kind the tokenizer knows must be colourable.
    calendar_js = read(os.path.join(APPLET_DIR, "calendar.js"))
    separator_kinds = re.search(r"var SEPARATOR_KINDS = \[(.*?)\];", calendar_js, re.S)
    check(separator_kinds is not None, "calendar.js lists the separator kinds")
    for kind in re.findall(r'"([a-z]+)"', separator_kinds.group(1) if separator_kinds else ""):
        role = "panel" + kind[0].upper() + kind[1:]
        if kind == "other":
            role = "panelOtherSeparator"
        check(role in roles, "the %s separator has the %s colour role" % (kind, role))
        check("\"%s\": \"%s\"" % (kind, role) in applet_js,
              "applet.js maps the %s separator to its role" % kind)

    # The appearance of a piece lives in its row of the format list, so every
    # token is an option of the piece column and needs no setting of its own.
    tokens = re.findall(r'"([a-z0-9-]+)"', re.search(r"var TOKEN_NAMES = \[(.*?)\];", calendar_js, re.S).group(1))
    check(len(tokens) >= 28, "calendar.js knows every token (%d)" % len(tokens))

    format_list = schema["panel-format-parts"]
    check(format_list.get("height", 0) >= 300, "the format list is tall enough to show its rows")

    list_columns = {column["id"]: column for column in schema["panel-format-parts"]["columns"]}
    check("colour" not in list_columns,
          "the list holds no colour: every colour of the panel is a button")
    size_column = list_columns.get("size", {})
    check(size_column.get("type") == "integer",
          "the size of a piece is a spin button, like the panel font size")
    check(isinstance(size_column.get("min"), int) and isinstance(size_column.get("max"), int),
          "the size has a range")
    check(size_column.get("min", 0) < 0 < size_column.get("max", 0),
          "the size can grow and shrink")
    check(isinstance(size_column.get("step"), int) and size_column.get("step") > 0,
          "the size has a step")
    check(size_column.get("units") == "%", "the size is measured in per cent")
    check("weight" in list_columns, "a piece has a weight column")
    for token in tokens:
        check("{%s}" % token in list_columns["piece"]["options"].values(),
              "the format list can add the %s token" % token)
        check("token-%s-font-size" % token not in schema,
              "the %s token needs no font size setting of its own" % token)

    # Every token the tokenizer knows must have a colour role in applet.js.
    for token in token_names:
        check('"%s":' % token in applet_js.split("const HEADER_TOKEN_ROLES")[0],
              "applet.js maps the %s token to a colour role" % token)

    # Roles referenced by the applet must exist in the palette table.
    for role in sorted(set(re.findall(r'_(?:colourStyle|backgroundStyle)\("([A-Za-z]+)"\)', applet_js))):
        check('"%s"' % role in palettes_js, "applet.js uses a known colour role: %s" % role)

    # Cinnamon 6.6 xlets load sibling modules with require(); the
    # getCurrentExtension() API only exists from Cinnamon 6.8.
    for module in re.findall(r'require\(\s*"\./([A-Za-z0-9_]+)"\s*\)', applet_js):
        check(os.path.isfile(os.path.join(APPLET_DIR, module + ".js")),
              "require(\"./%s\") resolves to a file" % module)
    check('require("./calendar")' in applet_js, "applet.js loads calendar.js")
    check('require("./palettes")' in applet_js, "applet.js loads palettes.js")
    # There are no colour schemes: every colour role has one setting, and the
    # settings are what the applet draws with.
    check("colour-scheme" not in schema, "there is no colour scheme setting")
    check("custom-colours" not in schema, "there is no colour-everything switch")
    gated = [key for key, info in schema.items()
             if isinstance(info, dict) and "dependency" in info and "colour" in str(info["dependency"])]
    check(not gated, "no colour setting is hidden behind another one")
    check("SCHEMES" not in palettes_js, "palettes.js has no schemes left")
    check("var DEFAULTS" in palettes_js, "palettes.js lists the default colour of every role")

    # Every piece of the panel that draws something has a colour button of its
    # own: one per token and one per symbol, the way the window has one per part.
    palette_js = read(os.path.join(APPLET_DIR, "palettes.js"))
    symbol_names = re.findall(r'\{ name: "([a-z-]+)", char:', palette_js)
    check(len(symbol_names) == 32, "palettes.js lists every symbol (%d)" % len(symbol_names))

    panel_colour_keys = [key for key in schema if key.startswith("panel-colour-")]
    symbol_colour_keys = [key for key in schema if key.startswith("symbol-colour-")]

    check(len(panel_colour_keys) == len([t for t in token_names if t != "newline"]),
          "there is one colour button for every token of the format (%d)" % len(panel_colour_keys))
    check(len(symbol_colour_keys) == len(symbol_names),
          "there is one colour button for every symbol (%d)" % len(symbol_colour_keys))

    for token in token_names:
        if token == "newline":
            check("panel-colour-" + token not in schema,
                  "the line break has no colour, because it draws nothing")
            continue
        info = schema.get("panel-colour-" + token, {})
        check(info.get("type") == "colorchooser", "the token %s has a colour chooser" % token)
        check(is_colour(info.get("default")), "the colour of %s starts as a real colour" % token)

    for name in symbol_names:
        info = schema.get("symbol-colour-" + name, {})
        check(info.get("type") == "colorchooser", "the symbol %s has a colour chooser" % name)
        check(is_colour(info.get("default")), "the colour of %s starts as a real colour" % name)

    for row in schema["panel-format-parts"].get("default", []):
        check("colour" not in row,
              "the default row %r holds no colour of its own" % row.get("piece"))

    # Cinnamon 6.6 binds settings with bind(key, property, callback); passing
    # the applet as a second argument shifts the callback into the property
    # slot and Cinnamon fails with "second argument to Lang.bind() must be a
    # function, not string".
    check(not re.search(r"settings\.bind\([^;]*,\s*this\s*,", applet_js),
          "settings.bind() uses the Cinnamon 6.6 argument order")
    check("imports.ui.extension" not in applet_js,
          "applet.js does not depend on the Cinnamon 6.8 extension API")

    # -------------------------------------------------------------- JS syntax
    for name in ("applet.js", "calendar.js", "palettes.js"):
        path = os.path.join(APPLET_DIR, name)
        result = subprocess.run(["node", "--check", path], capture_output=True, text=True)
        check(result.returncode == 0, "node --check passes for %s: %s" % (name, result.stderr.strip()))

    # ------------------------------------------------------------ English only
    text_files = []
    for base, _dirs, files in os.walk(ROOT):
        if "/.git" in base:
            continue
        for name in files:
            if name.endswith((".js", ".json", ".css", ".md", ".sh", ".py", ".yml",
                              ".yaml", ".html", ".svg", ".1", ".txt")):
                text_files.append(os.path.join(base, name))

    for path in text_files:
        try:
            data = read(path)
        except UnicodeDecodeError:
            errors.append("cannot read as UTF-8: %s" % path)
            continue
        for lineno, line in enumerate(data.splitlines(), start=1):
            for char in line:
                if ord(char) > 127:
                    errors.append("non ASCII character %r in %s:%d" % (char, os.path.relpath(path, ROOT), lineno))
                    break
            else:
                continue
            break

    # ---------------------------------------------------------------- report
    if errors:
        for message in errors:
            print("FAIL: " + message)
        print("%d checks, %d failure(s)" % (checks, len(errors)))
        return 1

    print("%d checks, 0 failure(s)" % checks)
    return 0


if __name__ == "__main__":
    sys.exit(main())
