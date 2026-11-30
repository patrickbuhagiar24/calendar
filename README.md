# Colcal

A calendar applet for the Cinnamon desktop of Linux Mint where **every part of the date format
has its own colour, and the calendar window is drawn in those same colours**: the weekday, the
day, the month and the year of the panel are the weekday names and the day numbers of the grid,
and the events box and the window background have a colour of their own.

The project is written in English, packaged as a Debian package and published from a signed APT
repository, so the applet is installed and updated with `apt` only.

![Colcal preview](docs/preview.svg)

## Features

- **Every format token can be coloured separately.** The panel label is built from 30 tokens that
  follow the [strftime reference](https://cinnamon-spices.linuxmint.com/strftime.php): weekday
  names, day of the year, week numbers, hours, minutes, seconds, AM/PM, time zone and more. Each
  token picks up its own colour, so `Sat` can be grey, `28` white, `Nov` blue and `09:30` green.
- **Every separator can be coloured separately.** Punctuation inside the panel format is split
  into its own pieces, so the comma after `Sat`, the full stop after `28`, a dash, a slash and a
  colon can all have different colours.
- **Every piece is configured where it is listed.** A row of the format list carries the piece,
  its colour, its size and its weight together, so `{weekday-short}` can stay small and grey while
  `{day}` is big and bold, and a comma can borrow any colour of the panel.
- **The grid is drawn in the colours of the panel.** Every day number takes the colour of the day
  piece of the panel and every day name the colour of the weekday piece, so the window and the
  panel never disagree.
- **One month at a time, in straight columns.** The grid holds the days of the month being shown
  and nothing else: a day of the month before or after leaves an empty cell, so the month looks
  the length it really is. Names and numbers sit in one grid of equal columns, each in a cell of
  its own size, so every number stands under the name above it and both sit in the middle.
- **Click a date.** Every number answers a click: the date keeps a round mark and the name of its
  weekday a square one, so a glance at the top of the column tells which day of the week the date
  falls on. Today is ringed rather than filled, in the colour the numbers already have.
- **Nothing is coloured twice.** The window background, its arrows, the events box and the week
  numbers are the only things the window colours on its own.
- **Every colour is yours to pick.** One colour setting per part of the applet, from the panel
  text down to the events box, and no scheme standing between you and them.
- **Build the format with a list, not text.** *Panel date format* in the settings window is a list
  of pieces: add a row, pick a token or a symbol, move the rows with the arrows, delete with the
  minus button, and the panel follows as you go.
- **Panel text position.** The panel date can sit on the left, in the middle or on the right of
  the applet, which lines up the rows of a two row format.
- **An events box.** The calendar window lists the events of the visible month in a box on the
  left, with their date and name. The box is empty until a calendar of the desktop provides
  events.
- **Walk through months and years.** The window header is the number of the month, its name and
  the year - `11 November 2026` - with two arrows on each side: the one beside the title steps a
  month and the one at the edge steps a year, so next January and last November are as close as the
  current month. A calendar button at the left of the header brings the window back to the month of
  today from wherever the arrows have taken it.
- **The window speaks the panel language.** The weekday names and every day number of the window
  are drawn in the colours of the weekday and day pieces of the panel, and when the panel holds
  both `{weekday-short}` and `{weekday}`, the fuller `{weekday}` decides the colour of the names.
- **Uses the locale.** Day and month names come from the system locale, week tokens of the panel
  follow ISO 8601, and the first day of the week can follow the system setting or be forced to
  Sunday, Monday or Saturday.
- **Fits the panel.** Works in horizontal and vertical panels, with font size and font weight
  settings.

## Requirements

- Linux Mint 22.3 "Zena" with Cinnamon 6.6. The package declares
  `Depends: cinnamon (>= 6.6)` and `metadata.json` lists Cinnamon 6.6 only.
- `apt` - the package is installed from the signed repository described below.

## Install on Linux Mint with apt

The applet is distributed only as a Debian package served from an APT repository that GitHub
Actions publishes to the project website on every push to `main`. The repository is
architecture independent (`Architecture: all`), so the same package runs on every supported
Mint release, and every `InRelease` file is signed with a key that only exists as the
`GPG_PRIVATE_KEY` secret in this repository.

You need `bash`, `curl` and `gpg` (package `gnupg`, installed by default on Mint). Do not copy
individual files from the web page into `/usr/share/cinnamon/applets`: the package is the only
supported installation.

### 1. Write down the signing key fingerprint

The full 40-character fingerprint of the current signing key is

```text
EC23C0FDC266D3A8C725A3B8E609FE7E834A9588
```

Confirm it through a channel that is independent of the repository website - the maintainer, a
signed message, or a copy of this `README.md` obtained from the git history - before you type it
in step 2. The script downloads the keyring and then refuses to install anything unless the
fingerprint you type matches the key it actually downloaded, so a compromised download cannot
silently replace the key. The same value is printed by

```bash
gpg --show-keys /etc/apt/keyrings/colcal.gpg
```

after installation, and it is also published as
`https://patrickbuhagiar24.github.io/calendar/archive-keyring.fingerprint.txt` (use that copy
only to cross-check, never as your only source).

### 2. Install the repository and the applet

Run this block as your normal user; `sudo` asks for your password when needed. Nothing is
written outside a temporary directory unless the fingerprint check passes.

<!--install:start-->
```bash
(
  set -euo pipefail
  tmpdir=$(mktemp -d)
  trap 'rm -rf "$tmpdir"' EXIT

  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    --output "$tmpdir/archive-keyring.gpg" \
    https://patrickbuhagiar24.github.io/calendar/archive-keyring.gpg

  fingerprint=$(gpg --batch --with-colons --show-keys "$tmpdir/archive-keyring.gpg" |
    awk -F: '$1 == "fpr" { print $10; exit }')
  [[ $fingerprint =~ ^[A-F0-9]{40}$ ]] ||
    { echo 'The downloaded keyring has no usable signing key.' >&2; exit 1; }

  printf 'Downloaded signing key: %s\n' "$fingerprint"
  read -r -p 'Enter the independently verified fingerprint: ' expected
  expected=${expected//[[:space:]]/}
  [[ ${expected^^} == "$fingerprint" ]] ||
    { echo 'Fingerprints differ; nothing was installed.' >&2; exit 1; }

  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    --output "$tmpdir/colcal.sources" \
    https://patrickbuhagiar24.github.io/calendar/colcal.sources

  sudo install -d -m 0755 /etc/apt/keyrings
  sudo install -m 0644 "$tmpdir/archive-keyring.gpg" /etc/apt/keyrings/colcal.gpg
  sudo install -m 0644 "$tmpdir/colcal.sources" /etc/apt/sources.list.d/colcal.sources
  sudo apt update
  sudo apt install cinnamon-applet-colcal
)
```
<!--install:end-->

The block installs two files:

| File | Purpose |
| --- | --- |
| `/etc/apt/keyrings/colcal.gpg` | the public half of the signing key |
| `/etc/apt/sources.list.d/colcal.sources` | the deb822 source: `URIs: https://patrickbuhagiar24.github.io/calendar`, `Suites: stable`, `Components: main`, `Architectures: all`, `Signed-By: /etc/apt/keyrings/colcal.gpg` |

Both are plain configuration files: delete them to remove the repository again.

### 3. Add it to the panel

Right-click the panel, choose **Applets**, select **Colcal** and press **Add to panel**.

If the applet does not appear in the list, restart Cinnamon once (`Ctrl+Alt+Esc`, or log out and
back in) so that it rescans `/usr/share/cinnamon/applets`.

## Updating and removing

```bash
sudo apt update && sudo apt upgrade          # update the applet with the rest of the system
sudo apt remove cinnamon-applet-colcal
```

Removing the package leaves the per-user settings in place; delete
`~/.config/cinnamon/spices/colcal@patrickbuhagiar24/` to reset them.

## Colouring the calendar

Open the applet settings with **Configure** in the right-click menu of the applet.

### Colours

There are no colour schemes. The applet is drawn with exactly the colours that are set, and
changing one colour changes that one part and nothing else.

The **panel** is coloured in *Panel colours* and *Symbol colours*: one colour button for every
token of the format and one for every printable symbol, so the panel and the window are coloured
with the same kind of control. A button left at the colour it started with gives the piece the
colour of its role, so a piece only stands out when it is told to.

The **calendar window** is coloured in *Calendar window colours*: the window background, the
arrows, the mark of the selected date, the mark under the pointer, the number of the month and the
events box.
The day names and the day numbers are not in those groups: they are drawn in the colours of the
panel. Each group is a list of colour buttons: click one, pick a colour, done.

### Panel formats

The panel format is a template. Every piece of it is drawn in the colour of its own button; a button
that was never touched gives the piece the colour of its role, which is where words and spaces get the plain text colour,
`{token}` gets the colour of that token, and every separator gets the colour of its own group.

Tokens that end in `-2` are the padded ones: `{day}` and `{day-2}` are the same number, but in
March the day 8 is `8` for `{day}` and `08` for `{day-2}`. The same goes for `{month-num}` (`3`)
and `{month-num-2}` (`03`), and for `{year}` (`2026`) and `{year-2}` (`26`). `{day}` always wins
on a panel that has no room for a second digit.

| Token | strftime | Example | Colour setting |
| --- | --- | --- | --- |
| `{weekday}` | `%A` | Saturday | Weekday |
| `{weekday-short}` | `%a` | Sat | Weekday |
| `{weekday-num}` | `%w` | 6 | Weekday |
| `{day}` | `%e` | 8 | Day number |
| `{day-2}` | `%d` | 08 | Day number |
| `{day-of-year}` | `%j` | 332 | Day number |
| `{month}` | `%B` | November | Month |
| `{month-short}` | `%b` | Nov | Month |
| `{month-num}` | `%-m` | 3 | Month |
| `{month-num-2}` | `%m` | 03 | Month |
| `{year}` | `%Y` | 2026 | Year |
| `{year-2}` | `%y` | 26 | Year |
| `{week}` | `%V` | 48 | Week number |
| `{week-sun}` | `%U` | 47 | Week number |
| `{week-mon}` | `%W` | 47 | Week number |
| `{hour-24}` | `%H` | 09 | Hour |
| `{hour-12}` | `%I` | 09 | Hour |
| `{hour-12-unpadded}` | `%l` | 9 | Hour |
| `{minute}` | `%M` | 30 | Minute |
| `{second}` | `%S` | 00 | Second |
| `{nanoseconds}` | `%N` | 000000000 | Second |
| `{ampm}` | `%p` | AM | AM and PM |
| `{ampm-lower}` | `%P` | am | AM and PM |
| `{time}` | `%H:%M` | 09:30 | Time |
| `{locale-time}` | `%X` | 09:30:00 | Time |
| `{locale-date}` | `%x` | 11/28/26 | Plain text |
| `{locale-datetime}` | `%c` | Sat, 28 Nov 2026 09:30:00 | Plain text |
| `{timezone}` | `%Z` | UTC | Plain text |
| `{percent}` | `%%` | % | Plain text |
| `{newline}` | `%n` | line break | Plain text |

Examples:

```text
{weekday-short}, {day} {month-short}          Sat, 28 Nov
{weekday} {day} {month} {year}                Saturday 28 November 2026
{year}-{month-num-2}-{day-2} {time}           2026-11-28 09:30
{hour-24}:{minute}:{second} {ampm-lower}      09:30:00 am
{weekday-short} {day-of-year}/{day-of-year}    Sat 332/332
```

The format is set in one place: **Panel date format** in the settings window is a list of pieces.
Press **+**, pick a piece from the drop down (every token by name, or a separator or a symbol),
use the up and down arrows to order the rows and the minus button to delete one. The panel is built
from the rows as you go, and an empty list falls back to the default format above.

The pieces are added in order, so `{day}`, `,`, ` `, `{month}` gives `{day}, {month}`: a comma is a
comma and a space is a piece of its own, so nothing is ever a character and a space written together.
A single symbol in the list is shown as itself - `,`, `.`, `-`, `/`, `:`, `#`, `@`, `~` - and not by
a name, so a row of the list reads the way the panel does. Every printable symbol is there, the
braces `{` `}` included: a brace on its own has nothing to close, so it is drawn as a brace. The two
pieces that have no character of their own keep a name, *space* and *newline*, because both are
invisible; a format saved by an older version with a comma and a space written together is read as
those two pieces, and the space becomes a row of its own.

Select a row, press **Edit**, and the dialog shows the piece and its shape:

| Column | What it does |
| --- | --- |
| Piece | The token by name, or the symbol as the character it is |
| Size (%) | A number with a stepper, the same kind of field as *Panel font size*: a percentage of the panel font, `0` keeps it, `60` makes the piece 60 per cent larger, `-20` makes it smaller; it moves in fives between `-90` and `400` |

The two sizes work together and only one of them is absolute:

- **Panel font size** is the base, in pixels: it is the size of the panel date as a whole. `0` leaves
  the size to the Cinnamon theme.
- **Size (%)** is a percentage of that base. `0` means "the panel size, whatever it is", so a piece
  with no size of its own always agrees with the panel; `60` means 160 per cent of the base, and
  `-20` means 80 per cent.

So a panel font size of 14 px with a piece size of 60 draws that piece at 22.4 px; change the base
to 20 px and the same piece is 32 px at once, while a piece of size 0 simply becomes 20 px. Nothing
is written in pixels twice, so the date cannot drift apart when the panel font changes.
| Weight | Theme default, normal, bold or light |

*Theme default* in the weight column means "what the piece would be without a row of its own", so a
new row changes nothing until it is told to.

A space and a line break draw nothing, so they carry no shape at all: their weight cell is empty
and their size is `0`, and the applet writes the row back the moment anything is put there. The
size is a stepper, which always shows a number, so `0` is how a piece says "as the panel draws it";
the weight cell is the only one that can be empty.

The colour of a piece is not in the list: it has a button of its own, under *Panel colours* and
*Symbol colours*, one for every token of the format and one for every printable symbol. Press the
colour and pick, the way a part of the calendar window is coloured, so the panel and the window are
coloured with the same kind of control. A button that is left at the colour it starts with, or
emptied, gives the piece the colour of its role, so a piece only stands out when it is told to. The
two pieces that draw nothing, the space and the line break, have no colour button at all, because a
button that changes nothing would be a lie.

A colour saved by an older version inside a row is moved to the button of its piece the first time
that version runs, so an upgraded applet looks exactly as it did.

The list is about ten rows tall, so a long format can be read without scrolling.

The *Panel text position* setting puts the panel date on the left, in the middle or on the right.
The rows share the width of the widest row, so the shortest row of a two row format is the one
that moves.

`{newline}` is a real line break: the panel becomes two rows, so a short weekday can sit above a
large day number.

`{time}` is the clock without seconds, hours and minutes on a 24 hour clock (`%H:%M`). A format
that needs another shape builds it from `{hour-24}`, `{hour-12}`, `{minute}`, `{second}` and
`{ampm}`, and a format that shows seconds refreshes every second instead of every ten.

### Separators

Everything between the tokens that is not a letter or a digit is a separator and can have its own
colour:

| Separator | Characters | Colour setting |
| --- | --- | --- |
| Comma | `,` `;` | Comma and semicolon |
| Full stop | `.` | Full stop |
| Dash | `-` `_` | Dash and underscore |
| Slash | `/` `\` | Slash and backslash |
| Colon | `:` | Colon |
| Everything else | `\|` `(` `)` `[` `]` `@` `#` `+` ... | Other separators |

A space and a line break cannot be seen, so they carry no colour and no font of their own. In the
format `{weekday-short}, {day}. {month-short}` the comma, the full stop and the two spaces are four
separate pieces, and the comma and the full stop keep a colour of their own.

### Font per piece

A row of the format list carries the font of its piece: a size as a percentage of the panel font
and a weight. Rows that share a colour can still differ in font, so this is valid:

| Piece | Size (%) | Weight | Result |
| --- | --- | --- | --- |
| `{weekday-short}` | 0 | Light | `Sat` small and thin |
| `{day}` | 60 | Bold | **28** larger and bold |
| `{month-short}` | 0 | Theme default | `Nov` as the panel draws it |

The panel wide *Panel font size* and *Panel font weight* settings still apply to everything that
does not override them.

The calendar window follows the panel. Its header is always `{month-num} {month} {year}`, drawn
with the colours of the panel: a token that the panel format holds uses the colour of that row, so
`{month}` in the header takes the colour of the `{month-short}` row when that is the one the panel
has, `{month-num}` the colour of the number row, and the words around them the colour of the plain
text of the panel. The weekday names of the
window take the colour of the weekday piece of the panel, and the fuller token wins: on a panel
that holds both `{weekday-short}` and `{weekday}`, `{weekday}` decides the colour of every name.
The month being shown can be changed with the arrows on both sides of the header, one month at a
time with the arrows beside the title, and one year at a time with the arrows at the edge. The calendar button at the left of the header
returns to the month of today, and drops a selection made in the month that was being looked at.

Every day number of the grid uses the colour of the day piece of the panel in the same way, and a
day piece is not there when the panel has none: `{day}`, `{day-2}` and `{day-of-year}` are all
tried, and a panel without any of them leaves the numbers in the colour the day role starts with.
The numbers sit in the middle of their cell, as do the day names. The day of today is marked with
a ring one pixel thick and nothing inside it, drawn in the colour the numbers already have, so the
date reads as the same date the panel shows without a background hiding a colour.

The month shows the days it has: the cells before the first day and after the last one are empty,
so nothing in the grid belongs to another month. A month always takes six rows of weeks: one that
needs only five gets an empty sixth row, so the window keeps one height and nothing jumps while the
months and the years are walked through. The row of names and the weeks are one
`Clutter.GridLayout` with equal columns and equal rows, and a cell has a width and a height of its
own with the text centred inside it, which is what keeps a number under the name above it and both
of them in the middle of their cell.

A day is a button. While the pointer is over a number it wears the colour of the *Date under the
pointer* button; click it and the date is selected: the cell keeps a round mark in the colour of
*Selected date mark*, and the name of that date's weekday at the top of the column is ringed with
an empty box whose border takes the colour of the names, so the column and the click are one thing
without the name carrying a second colour. Every cell keeps a border of the same thickness,
transparent until it is needed, so marking a name never moves the row. Walking to another month
drops the selection, because the date then belongs to a month that is no longer on screen, and so
does closing the window: a mark belongs to one visit and is not kept.

The rows and the columns of the month keep four pixels between them, and every column has seven
pixels of air of its own. A cell is a minimum rather than a fixed size, so it grows with what
stands in it: a name like *Mon* is never cut off, and the columns still share one width.

There are no lines in the window: the month is read by the space between its columns and rows, not
by a frame drawn through it. The events box gets the same air on the left of the window that the
gap in the middle gives it on the right, and it is wide enough for a date and a name side by side.

### Colour roles

| Role | Where it is used |
| --- | --- |
| Plain text | Words and spaces in the panel format |
| Comma, full stop, dash, slash, colon, other | The separator groups of the panel format |
| Window background | The whole calendar window |
| Previous and next arrows | The navigation buttons |
| Selected date mark | The box behind the number of the date that was clicked |
| Date under the pointer | The box behind a number while the pointer is over it |
| Month number in the header | The number in front of the month name, when the panel has no `{month-num}` |
| Event date / Event name | A row of the events box |

The panel roles have no settings of their own: they are the colours a colour name is compared
with, the colour a piece keeps when a settings file from an older version names a role, and the
colour the header of the calendar window falls back to for a token the panel does not use.

The first day of the week and the size of the window are configured in the **Calendar window**
section of the settings.

## Install a locally built package (still apt)

A package built on your own machine is installed with `apt` as well, so dependencies are resolved
and the package is registered exactly like a repository install:

```bash
sudo apt install ./build/cinnamon-applet-colcal_*_all.deb
```

## Build from source

The build only needs `dpkg` and `python3`, which are part of a standard Linux Mint installation:

```bash
git clone https://github.com/patrickbuhagiar24/calendar.git
cd calendar
bash scripts/build-deb.sh
sudo apt install ./build/cinnamon-applet-colcal_*_all.deb
```

`scripts/build-deb.sh` stages the applet in `build/root`, fills in `packaging/control` and calls
`dpkg-deb --build`, so the result is the same package that the publishing workflow puts into the
APT repository.

To rebuild the APT repository locally (unsigned, useful for testing), including the deb822 source
file the instructions download:

```bash
bash scripts/make-apt-repo.sh --site build/site \
  --deb build/cinnamon-applet-colcal_*_all.deb \
  --sources-name colcal \
  --base-url "file://$PWD/build/site"
```

With `--key-id <fingerprint>` and `--passphrase <passphrase>` the repository is signed the same way
as in CI. `docs/PACKAGING.md` describes the published layout and the workflows in detail.

## Repository layout

| Path | What it contains |
| --- | --- |
| `applet/colcal@patrickbuhagiar24/` | The applet: `applet.js`, `calendar.js` (date logic), `palettes.js` (colour roles and their defaults), `settings-schema.json`, `stylesheet.css`, `metadata.json` |
| `packaging/` | `control`, `changelog`, `copyright` and the published `colcal.sources` template |
| `scripts/` | `build-deb.sh`, `make-apt-repo.sh`, `apt_repo.py` and `publish-apt-repo.sh` |
| `pages/` | Landing page template published on GitHub Pages |
| `docs/` | Preview image and packaging documentation |
| `tests/` | Node tests for the date logic and the applet, plus a static validator |
| `.github/workflows/` | CI and the APT repository publishing workflow |

See [docs/PACKAGING.md](docs/PACKAGING.md) for the publishing pipeline and the GPG secrets it uses.

## Development and tests

```bash
node tests/logic.test.js         # date math, colour parsing, palettes
node tests/applet.smoke.test.js  # runs applet.js against a fake Cinnamon runtime
python3 tests/validate-applet.py # settings/metadata/palette consistency, JS syntax, English only
gjs tests/gjs-import.test.js     # loads the modules the way Cinnamon does (needs gjs)
```

The smoke test exercises the real `applet.js` with a small fake of `St`, `GLib`, the applet base
class and the settings backend, so panel formats, palette changes, navigation and
teardown are all covered without a running desktop. `tests/gjs-import.test.js` runs under `gjs`
and checks the module exports and `GLib` formatting in the same interpreter Cinnamon uses.

## Troubleshooting

**The applet is not listed in the Applets dialog.**
Check that the files are installed:

```bash
dpkg -L cinnamon-applet-colcal | head
```

then restart Cinnamon (`Ctrl+Alt+Esc`).

**`apt update` complains about the repository.**
The keyring must be readable by `_apt`; `/etc/apt/keyrings` with mode `0755` and the downloaded
file with mode `0644` work. Re-run step 1 of the installation.

**The colours of the panel text are hard to read.**
The panel starts at the colours of the dark panel Linux Mint ships with. On a light panel, set the
colour of the rows in *Panel date format* to a dark colour (*Black*, or a colour of your own).

**The date is not in my language.**
Day and month names come from the system locale (`LANG`), which is what Cinnamon itself uses.

## License

MIT, see [LICENSE](LICENSE).
