# brandonOS

A static, browser-based terminal for a personal notebook. Its filesystem is
read-only and simulated; it cannot browse the visitor's device or run real
shell programs. Audio analysis can read a file the visitor explicitly selects.
The site builds with Vite; animations use Motion Canvas.

## Run locally

With Node.js 22 installed, run this from the repository root:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Keep the development server bound to
localhost. To preview a production build:

```sh
npm run build
npx vite preview --host 127.0.0.1
```

Opening `index.html` directly will not work; the site must be served over HTTP.

## Use the terminal

The terminal starts in the visitor's home directory, `/home/visitors` (shown as `~` in the
prompt). The simulated filesystem root is `/`; its Linux-style system
directories include placeholders. `/var/log` and `/logs` are separate empty
directories. Type `help` for the supported commands (`ls`, `cd`, `pwd`, `cat`,
`simulate`, and `clear`). For example:

```text
cd notebook
cat welcome.txt
```

Paths can use `~`, `/`, `.` and `..`. `pwd` shows the absolute path; `cd`
without an argument returns home. Commands accept at most one path; shell
quoting, pipes, and real programs are not supported. Use Up and Down
for command history, Tab for completion, and Tab twice for ambiguous matches.
Shift+Tab moves focus out of the input.

## Simulations

Run `simulate help physics/projectile` to list parameters and their short and
long flags. Simulation Tab completion omits the optional `.json` extension;
ordinary filesystem commands still show filenames with their extensions.
After a simulation path, Tab also completes available flags and fixed choices
such as `--audio ask` and `--output summary`; press Tab twice to list matches.
For example, `simulate physics/projectile -s 30 -a 45` runs with
the specified speed and angle; omitted parameters use their defaults. Projectile
motion calculates range, flight time, and maximum height for level ground.
Its animation includes velocity and gravity arrows, plus time graphs for
height, horizontal distance, total path length, and speed. Trajectory axes are
scaled independently; graphs show physical values.
For a fall from rest, use `simulate physics/projectile -s 0 -h 80 -g 10`.
The summary reports flight time and impact speed. Projectile motion assumes
constant gravity and no air resistance, so high-speed and high-altitude results
are idealized. Speed supports 0 to 2,000 m/s and height supports 0 to 20,000 m.

The computation simulations visualize bubble, insertion, and selection sort.
Run `simulate help computation/bubble` for options, or try:

```text
simulate computation/bubble --values 5,2,4,1
simulate computation/insertion -v 5,2,4,1
simulate computation/selection -v 5,2,4,1
```

Lists contain 1 to 12 comma-separated integers from 0 to 100, without spaces.
Highlighted bars show the values being compared or swapped. The summary
reports the sorted values, comparisons, and swaps. Insertion sort uses adjacent
swaps; bubble sort stops early when a pass makes no swaps.

`simulate audio/profile --audio ask` opens a file picker for a local WAV or
MP3 file. If the browser does not open it automatically, use the displayed
file input. The app decodes and analyzes the file locally, without playback or
uploading it. The page also loads Google Tag Manager, whose configured tags
are managed separately. Browser decoding support varies; invalid or
unsupported files produce an error. The fixed-width image covers the entire
track and shows overall, bass, mid, and treble RMS levels on the same -60 to 0
dBFS scale. Each track fills the same width, so timestamps vary with duration.
The band split is approximate and does not identify
genres. `--size` changes the display width, `--output summary` hides the image,
and `--output animation` shows only the image. `--max-duration` does not apply
to this static, full-track visualization.

All simulations accept `--output both|animation|summary` (default `both`),
`--size small|medium|large` (default `medium`), and `--max-duration` in seconds
(1 to 60, default 15). For example:

```text
simulate physics/projectile -s 100 -a 45 --max-duration 10
simulate physics/projectile -s 0 -h 12000 --output summary
```

Sizes limit animation width to 400, 700, or 960 pixels and shrink to fit the
terminal. Physics playback runs in real time until the configured maximum;
longer simulations are accelerated to fit. Sorting playback uses the same
maximum. Reported times remain physical times. Animations stop on their final
frame: click an animation or focus its Replay button and press Enter or Space to
replay it. Output remains in terminal history until `clear`. Settings are not
saved.

The shared `/bin/simulate` app reads `/etc/simulate.json` to find its default
simulation directory, `/usr/share/brandonos/simulations`. The definitions are
under its `physics/`, `computation/`, and `audio/` directories; their JSON sets
parameter descriptions, ranges, and defaults. Supply an absolute path, `~/`
path, or a path starting with `./` or `../` to open a definition outside the
configured directory. The `.json` extension is optional. Simulation types must be
supported by the app; files cannot execute arbitrary code.

The shared simulator command, path completion, and renderer live in
`apps/simulate/`. Simulation implementations live in `simulations/physics/`,
`simulations/computation/`, and `simulations/audio/`. Supported types are
registered in `apps/simulate/registry.js`; the build uses this registry to include their
projects. Adding a simulation also requires a definition in `file-system/`
and an entry in the filesystem index; a JSON file alone cannot register a new
implementation.

## Add content

The [filesystem index](file-system/index.json) maps virtual directories and
files to JSON data under `file-system/`. All published content is public. To
add a file:

1. Create a JSON file, such as `file-system/home/visitors/note.json`, containing a string
   `content` property: `{"content": "My note"}`.
2. Add `"note.txt": {"type": "file", "source": "home/visitors/note.json"}` to the
   `/home/visitors` directory's `entries` in the index.
3. Reload the page and run `cat ~/note.txt`.

The `source` path is relative to `file-system/`. To add a directory, add an
entry with `"type": "directory"` and an `entries` object. Virtual names may
contain letters, numbers, `.`, `_`, and `-`, except `.` and `..`. Source path
components use letters, numbers, `_`, and `-`, with `.json` on the filename.
Creating a JSON file alone does not make it visible in the terminal.
Use `"format": "json"` on an indexed file to display its JSON directly with
`cat`. Apps are explicitly registered in the terminal code; adding an arbitrary
app entry to the index will not execute it.

The former notebook page URLs have been replaced by terminal content.

## Test

Run `npm test` from the repository root to check terminal behavior, physics
calculations, sorting behavior, playback, and audio analysis.

## Customize the style

The colors and font stacks are CSS variables at the top of `style.css`. Adjust
them to change the site's visual theme; the rest of the stylesheet controls the
shared layout and components.

## Google Tag Manager

The page loads the `GTM-5JTNXQGX` container. Configure and publish the
desired tags in Google Tag Manager; the container itself does not configure
analytics.

## Shared Copilot agent

The `site-maintainer` custom agent is in `.github/agents/`. In VS Code, select
it from the Copilot Chat agent dropdown when working on this repository.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/) for commit
messages: `type(scope): description`. The scope is optional. For example:

- `feat(notebook): add a new chapter`
- `fix: correct a navigation link`
- `docs: explain how to publish the site`
- `chore: update project configuration`

For breaking changes, add `!` after the type or scope, or include a
`BREAKING CHANGE:` footer. This convention is documented but not automatically
enforced.

## Publish on GitHub Pages

In **Settings → Pages**, select **GitHub Actions** as the source. Once selected,
pushes to `main` run the included workflow, which installs dependencies, tests
and builds the site, then publishes `dist/`. The workflow can also be run
manually from the Actions tab. Branch-based deployment will not build the site.