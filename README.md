# Colour Calendar

A calendar applet for the Cinnamon desktop of Linux Mint where **every part of the date format
and every part of the calendar window has its own colour**: weekday, day, month, year, week
number, time, weekend days, days of other months, today, holidays, the week number column, the
grid lines and the window background.

The project is written in English, packaged as a Debian package and published from a signed APT
repository, so the applet is installed and updated with `apt` only.

![Colour Calendar preview](docs/preview.svg)

## Features

- **Every format token can be coloured separately.** The panel label is built from tokens such as
  `{weekday}`, `{day}`, `{month}`, `{year}`, `{week}` and `{time}`. Each token picks up its own
  colour, so `Sat` can be grey, `28` white, `Nov` blue and `09:30` green.
- **Every day type can be coloured separately.** Weekend days (and their background), days of the
  previous and next month, today (text and background), holidays (text and background), the week
  number column and the grid lines all have their own setting.
- **Six colour schemes.** Mint dark, Mint light, Solarized dark, Nord, *follow the Cinnamon
  theme*, and fully custom colours.
- **Holidays from a plain text list.** `12-25:Christmas Day` repeats every year,
  `2026-08-17:Independence Day` happens once. Holidays are coloured in the grid and listed under
  the calendar.
- **Uses the locale.** Day and month names come from the system locale, ISO week numbers follow
  ISO 8601, and the first day of the week can follow the system setting or be forced to Sunday,
  Monday or Saturday.
- **Fits the panel.** Works in horizontal and vertical panels, with optional icon, font size and
  font weight settings.

## Requirements

- Linux Mint with Cinnamon 6.0 or newer (Linux Mint 22.x and the 27 release line ship Cinnamon
  6.x). The package declares `Depends: cinnamon (>= 6.0)`.
- `apt` - the package is installed from the signed repository described below.

## Install with apt

### 1. Add the signed repository (once)

```bash
sudo install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://patrickbuhagiar24.github.io/calendar/keys/colour-calendar-archive-keyring.gpg \
  | sudo tee /etc/apt/keyrings/colour-calendar-archive-keyring.gpg >/dev/null
echo "deb [signed-by=/etc/apt/keyrings/colour-calendar-archive-keyring.gpg] https://patrickbuhagiar24.github.io/calendar stable main" \
  | sudo tee /etc/apt/sources.list.d/colour-calendar.list
sudo apt update
```

The keyring is the public half of the key that signs the repository, and `signed-by` makes apt
verify every download against it. The signing key itself never leaves GitHub Actions secrets.

To check the key before trusting it, compare the fingerprint printed by

```bash
gpg --show-keys /etc/apt/keyrings/colour-calendar-archive-keyring.gpg
```

with the one published at
`https://patrickbuhagiar24.github.io/calendar/keys/colour-calendar-archive-keyring.fingerprint`.

### 2. Install the applet

```bash
sudo apt install cinnamon-applet-colour-calendar
```

### 3. Add it to the panel

Right-click the panel, choose **Applets**, select **Colour Calendar** and press **Add to panel**.

If the applet does not appear in the list, restart Cinnamon once (`Ctrl+Alt+Esc`, or log out and
back in) so that it rescans `/usr/share/cinnamon/applets`.

## Updating and removing

```bash
sudo apt update && sudo apt upgrade          # update the applet with the rest of the system
sudo apt remove cinnamon-applet-colour-calendar
```

Removing the package leaves the per-user settings in place; delete
`~/.config/cinnamon/spices/colour-calendar@patrickbuhagiar24/` to reset them.

## Colouring the calendar

Open the applet settings with **Configure** in the right-click menu of the applet.

### Colour schemes

| Scheme | What it does |
| --- | --- |
| Mint dark | Dark window with Mint green accents (default) |
| Mint light | Light window with dark text and red weekends |
| Solarized dark | Ethan Schoonover's Solarized palette |
| Nord | Cool blue grey palette |
| Follow the Cinnamon theme | No colours at all: the desktop theme decides |
| Custom colours | Every colour below is taken from its own setting |

### Panel formats

The panel format is a template. Plain text is drawn in the *separators and plain text* colour,
every `{token}` is drawn in the colour of that token.

| Token | Example | Colour setting |
| --- | --- | --- |
| `{weekday}` | Saturday | Weekday |
| `{weekday-short}` | Sat | Weekday |
| `{day}` / `{day-2}` | 8 / 08 | Day number |
| `{month}` / `{month-short}` | November / Nov | Month |
| `{month-num}` / `{month-num-2}` | 11 / 11 | Month |
| `{year}` / `{year-2}` | 2026 / 26 | Year |
| `{week}` | 48 | Week number |
| `{time}` | 09:30 | Time |

Examples:

```text
{weekday-short}, {day} {month-short}          Sat, 28 Nov
{weekday} {day} {month} {year}                Saturday 28 November 2026
{year}-{month-num-2}-{day-2} {time}           2026-11-28 09:30
```

The time itself is formatted with the *Time format* setting (any GLib `strftime` pattern, for
example `%H:%M`, `%I:%M %p` or `%H:%M:%S`).

The calendar header has its own small format: `{month} {year}`, `{month-short} {year-2}`, and so
on. The month uses the *Header month* colour, the year uses the *Header year* colour.

### Colour roles

| Role | Where it is used |
| --- | --- |
| Window background | The whole calendar window |
| Header month / Header year | The month and the year in the window header |
| Previous and next arrows | The navigation buttons |
| Weekday headings (+ background) | The `Mon` to `Sun` row |
| Days of this month | Normal day numbers |
| Weekend days (+ background) | Days that count as weekend |
| Days of other months | Leading and trailing days |
| Today text / Today background | The current day |
| Holiday text / Holiday background | Holidays from the holiday list |
| Week number text / background | The ISO week column |
| Grid lines | Separators and the outline of the header |
| Holiday list in the footer | The line under the calendar |

Weekend days, the first day of the week and the ISO week column are configured in the
**Calendar window** section of the settings.

### Holidays

The *Holidays* setting takes one entry per line (commas and semicolons work too):

```text
12-25:Christmas Day
01-01:New Year
2026-08-17:Independence Day
```

- `MM-DD` entries repeat every year.
- `YYYY-MM-DD` entries happen once.
- The name after the colon is optional; it is used in the footer.

Holiday colours are applied on top of weekend and other-month colours, but today always keeps its
own colour so the current day stays visible.

## Install a locally built package (still apt)

A package built on your own machine is installed with `apt` as well, so dependencies are resolved
and the package is registered exactly like a repository install:

```bash
sudo apt install ./build/cinnamon-applet-colour-calendar_1.0.0_all.deb
```

## Build from source

The build only needs `dpkg` and `python3`, which are part of a standard Linux Mint installation:

```bash
git clone https://github.com/patrickbuhagiar24/calendar.git
cd calendar
bash scripts/build-deb.sh
sudo apt install ./build/cinnamon-applet-colour-calendar_1.0.0_all.deb
```

`scripts/build-deb.sh` stages the applet in `build/root`, fills in `packaging/control` and calls
`dpkg-deb --build`, so the result is the same package that the publishing workflow puts into the
APT repository.

To rebuild the APT repository locally (unsigned, useful for testing):

```bash
bash scripts/make-apt-repo.sh --site build/site --deb build/cinnamon-applet-colour-calendar_1.0.0_all.deb
```

With `--key-id <fingerprint>` and `--passphrase <passphrase>` the repository is signed the same way
as in CI.

## Repository layout

| Path | What it contains |
| --- | --- |
| `applet/colour-calendar@patrickbuhagiar24/` | The applet: `applet.js`, `calendar.js` (date logic), `palettes.js` (colour roles and schemes), `settings-schema.json`, `stylesheet.css`, `metadata.json` |
| `packaging/` | `control`, `changelog` and `copyright` used to build the package |
| `scripts/` | `build-deb.sh`, `make-apt-repo.sh`, `apt_repo.py` and `publish-apt-repo.sh` |
| `pages/` | Landing page template published on GitHub Pages |
| `docs/` | Preview image and packaging documentation |
| `tests/` | Node tests for the date logic and the applet, plus a static validator |
| `.github/workflows/` | CI and the APT repository publishing workflow |

See [docs/PACKAGING.md](docs/PACKAGING.md) for the publishing pipeline and the GPG secrets it uses.

## Development and tests

```bash
node tests/logic.test.js         # date math, holidays, colour parsing, palettes
node tests/applet.smoke.test.js  # runs applet.js against a fake Cinnamon runtime
python3 tests/validate-applet.py # settings/metadata/palette consistency, JS syntax, English only
gjs tests/gjs-import.test.js     # loads the modules the way Cinnamon does (needs gjs)
```

The smoke test exercises the real `applet.js` with a small fake of `St`, `GLib`, the applet base
class and the settings backend, so panel formats, palette changes, navigation, holidays and
teardown are all covered without a running desktop. `tests/gjs-import.test.js` runs under `gjs`
and checks the module exports and `GLib` formatting in the same interpreter Cinnamon uses.

## Troubleshooting

**The applet is not listed in the Applets dialog.**
Check that the files are installed:

```bash
dpkg -L cinnamon-applet-colour-calendar | head
```

then restart Cinnamon (`Ctrl+Alt+Esc`).

**`apt update` complains about the repository.**
The keyring must be readable by `_apt`; `/etc/apt/keyrings` with mode `0755` and the downloaded
file with mode `0644` work. Re-run step 1 of the installation.

**A colour setting has no effect.**
Individual colours are only used when the colour scheme is **Custom colours**; the four built-in
palettes, and *Follow the Cinnamon theme*, ignore them.

**The colours of the panel text are hard to read.**
The default scheme is *Mint dark*, which assumes the dark panel that Linux Mint ships with. On a
light panel choose **Mint light** or **Follow the Cinnamon theme** as the colour scheme.

**The date is not in my language.**
Day and month names come from the system locale (`LANG`), which is what Cinnamon itself uses.

## License

MIT, see [LICENSE](LICENSE).
