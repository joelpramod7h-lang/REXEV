const RELEASES_URL = "https://api.github.com/repos/S4US/Roqer/releases?per_page=10";
const RELEASES_PAGE = "https://github.com/S4US/Roqer/releases";

const latestVersion = document.querySelector("#latest-version");
const title = document.querySelector("#release-title");
const date = document.querySelector("#release-date");
const notes = document.querySelector("#release-notes");
const releaseLink = document.querySelector("#release-link");
const releaseTag = document.querySelector("#release-tag");
const history = document.querySelector("#release-history");

function formatDate(value) {
  if (!value) return "Date unavailable";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(parsed);
}

function plainNotes(body) {
  const sourceLines = (body ?? "").split(/\r?\n/);
  const installHeading = sourceLines.findIndex((line) => /^\s{0,3}#{1,6}\s+install\b/i.test(line));
  const visibleLines = installHeading < 0 ? sourceLines : sourceLines.slice(0, installHeading);
  return visibleLines
    .filter((line) => !/^\s{0,3}#{1,6}\s+/.test(line))
    .map((line) => line
      .replace(/^\s{0,3}(?:#{1,6}\s*|[-*+]\s+|\d+[.)]\s+)/, "")
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .trim())
    .filter((line) => line && !/^https?:\/\//i.test(line))
    .slice(0, 8);
}

function renderRelease(release) {
  const version = release.tag_name || release.name || "Latest release";
  title.textContent = release.name || version;
  date.textContent = `Released ${formatDate(release.published_at)}`;
  releaseTag.textContent = version;
  releaseLink.href = release.html_url || RELEASES_PAGE;
  latestVersion.textContent = `${version} is the latest release`;

  notes.replaceChildren();
  const items = plainNotes(release.body);
  if (items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "release-empty";
    empty.textContent = "Release notes will appear here when they are added to a release.";
    notes.append(empty);
    return;
  }
  const list = document.createElement("ul");
  for (const text of items) {
    const item = document.createElement("li");
    item.textContent = text;
    list.append(item);
  }
  notes.append(list);
}

function renderHistory(releases, latest) {
  history.replaceChildren();
  const previous = releases.filter((release) =>
    !release.draft && !release.prerelease && release.id !== latest.id
  );
  const heading = document.createElement("h4");
  heading.className = "history-heading";
  heading.textContent = "Previous releases";
  history.append(heading);

  if (previous.length === 0) {
    const empty = document.createElement("p");
    empty.className = "history-empty";
    empty.textContent = "Earlier versions will appear here as they are published.";
    history.append(empty);
    return;
  }

  for (const release of previous.slice(0, 8)) {
    const link = document.createElement("a");
    link.className = "history-item";
    link.href = release.html_url || RELEASES_PAGE;
    link.target = "_blank";
    link.rel = "noreferrer";

    const version = document.createElement("span");
    version.className = "history-version";
    version.textContent = release.tag_name || release.name || "Release";

    const published = document.createElement("span");
    published.className = "history-date";
    published.textContent = formatDate(release.published_at);

    const arrow = document.createElement("span");
    arrow.className = "history-arrow";
    arrow.textContent = "↗";

    link.append(version, published, arrow);
    history.append(link);
  }
}

function showUnavailable() {
  latestVersion.textContent = "See the REXEV release page for the latest version";
  title.textContent = "The next update is out there.";
  date.textContent = "The live release feed could not be reached right now.";
  notes.replaceChildren();
  const message = document.createElement("p");
  message.className = "release-empty";
  message.textContent = "You can still browse all published versions and download REXEV from the release page.";
  notes.append(message);
  releaseLink.href = RELEASES_PAGE;
  history.replaceChildren();
}

fetch(RELEASES_URL, { headers: { Accept: "application/vnd.github+json" } })
  .then((response) => {
    if (!response.ok) throw new Error("Release feed is unavailable");
    return response.json();
  })
  .then((releases) => {
    const published = Array.isArray(releases)
      ? releases.filter((item) => !item.draft && !item.prerelease)
      : [];
    const release = published[0];
    if (!release) throw new Error("No published release found");
    renderRelease(release);
    renderHistory(published, release);
  })
  .catch(showUnavailable);
