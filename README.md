# brandonOS

A static, browser-based terminal for a personal notebook. Its filesystem is
read-only and simulated: commands cannot access the visitor's device or run
real shell programs. No build step or package dependencies are required.

## Run locally

With Python 3 installed, run this from the repository root:

```sh
python3 -m http.server 8000
```

Visit <http://localhost:8000/>. Serve the site over HTTP rather than opening
`index.html` directly: browsers cannot reliably fetch its JSON over `file://`.

## Use the terminal

The terminal starts in root's home directory, `/root` (shown as `~` in the
prompt). The simulated filesystem root is `/`; its Linux-style system
directories are placeholders. `/var/log` and `/logs` are separate empty
directories. Type `help` for the supported commands (`ls`, `cd`, `pwd`, `cat`,
and `clear`). For example:

```text
cd notebook
cat welcome.txt
```

Paths can use `~`, `/`, `.` and `..`. `pwd` shows the absolute path; `cd`
without an argument returns home. Commands accept at most one path; shell
quoting, flags, pipes, and real programs are not supported. Use Up and Down
for command history, Tab for completion, and Tab twice for ambiguous matches.
Shift+Tab moves focus out of the input.

## Add content

The [filesystem index](file-system/index.json) maps virtual directories and
files to JSON data under `file-system/`. All published content is public. To
add a file:

1. Create a JSON file, such as `file-system/root/note.json`, containing a string
   `content` property: `{"content": "My note"}`.
2. Add `"note.txt": {"type": "file", "source": "root/note.json"}` to the
   `/root` directory's `entries` in the index.
3. Reload the page and run `cat ~/note.txt`.

The `source` path is relative to `file-system/`. To add a directory, add an
entry with `"type": "directory"` and an `entries` object. Virtual names may
contain letters, numbers, `.`, `_`, and `-`, except `.` and `..`. Source path
components use letters, numbers, `_`, and `-`, with `.json` on the filename.
Creating a JSON file alone does not make it visible in the terminal.

The former notebook page URLs have been replaced by terminal content.

## Test

With Node.js installed, run `node --test terminal-core.test.mjs` from the
repository root. This checks terminal behavior and filesystem navigation.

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

In the repository's **Settings → Pages**, choose **Deploy from a branch** and
select the branch containing the site and the `/ (root)` folder. Save the
settings; GitHub will publish the site at the URL shown on that page.