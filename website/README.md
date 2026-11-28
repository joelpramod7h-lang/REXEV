# REXEV website

A static, responsive REXEV landing page with a live latest-release panel and recent release history. It reads the ten most recent public GitHub Releases from `S4US/Roqer`, showing the latest release notes and links to previous published versions. Drafts and prereleases are excluded.

## Preview locally

Serve this folder with any static web server and open its local address. For example, from the repository root:

```powershell
npx --yes http-server website -p 4173
```

The live release panel needs an internet connection and the repository's public GitHub Releases API. If GitHub's API is unavailable or rate-limited, the page shows a fallback message and keeps the releases-page link available.

## Publish with GitHub Pages

The repository includes `.github/workflows/pages.yml`. After this fork is pushed to a GitHub repository:

1. Open that repository's **Settings → Pages**.
2. Set **Build and deployment → Source** to **GitHub Actions**.
3. Push a commit touching `website/**` or run **Actions → Deploy REXEV website to GitHub Pages → Run workflow**.
4. Open the Pages URL shown in the workflow's deployment summary.

The workflow publishes only the contents of this folder. It does not need a build step, API key, or deployment secret. It uses the official GitHub Pages actions and the repository's built-in workflow token.

## Release feed and downloads

The current page and the desktop app's updater are configured to read releases from `S4US/Roqer`, matching the source fork. This is the upstream project, not a private REXEV-owned release repository. Before publishing a separate REXEV distribution, create or choose a repository you control and update the release feed, installer publish configuration, website links, and release workflow together. Do not publish fork releases to the upstream repository without maintainer authorization.
