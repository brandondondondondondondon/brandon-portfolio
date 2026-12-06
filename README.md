# Brandon's notebook

A simple, static portfolio and notebook for collecting pages in sections and
chapters. No build step or dependencies are required.

## Run locally

From the repository root, run `python3 -m http.server 8000` and visit
`http://localhost:8000/`. Folder URLs work locally just as they do on GitHub
Pages.

## Organize pages

The home page is `index.html`. Each section or chapter lives in a folder with
its own `index.html`; for example, `notebook/index.html` is a section and
`notebook/getting-started/index.html` is a chapter. Their URLs end in
`/notebook/` and `/notebook/getting-started/`.

To add a chapter, copy the example chapter into a new folder, edit its content
and title, and add a link to it from the section's `index.html`. To add a
section, copy the notebook section, update its content and links, and add a link
from the home page. Adjust relative stylesheet and navigation paths when nesting
pages at a different depth. Links are maintained in the HTML, so new pages
will not appear in the navigation automatically.

## Publish on GitHub Pages

In the repository's **Settings → Pages**, choose **Deploy from a branch** and
select the branch containing the site and the `/ (root)` folder. Save the
settings; GitHub will publish the site at the URL shown on that page.