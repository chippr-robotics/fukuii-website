/* ============================================================
 * Fukuii — download section
 * Reads fukuii's releases from GitHub's API in the visitor's browser and fills #download: the buttons for
 * the latest stable release, and the table of recent builds by channel and platform. The page's own HTML
 * links to GitHub Releases, and that is what stays when the API does not answer.
 * Everything from the API is written with textContent; links are checked in release-data.js.
 * ============================================================ */

import {
    API_BASE, archFor, assetsFor, detectPlatform, formatDate, formatSize, groupByChannel, hasContainerImage,
    normalizeReleases, pickLatest, primaryAsset,
} from './release-data.js';

const CACHE_KEY = 'fk-releases-v2';
const CACHE_TTL_MS = 10 * 60 * 1000;
// Releases shown per channel before "Show older releases".
const PAGE_SIZE = 5;

const PLATFORM_NAMES = { linux: 'Linux', windows: 'Windows', macos: 'macOS' };
const CHANNEL_TEXT = {
    stable: 'Full releases, also published to the PPA, Chocolatey and the container registries.',
    prerelease: 'Patch builds cut between full releases, for testing a fix early. GitHub marks them pre-release.',
    nightly: 'Development builds, made nightly from the staging branch. Not for a node you depend on.',
};

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

function icon(pathData, className) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', pathData);
    svg.append(path);
    return svg;
}

/* ---------- Data: GitHub's API, kept for ten minutes per tab ---------- */

function readCache() {
    try {
        const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
        if (cached && Array.isArray(cached.releases) && Date.now() - cached.at < CACHE_TTL_MS) return cached;
    } catch { /* no storage, or not ours: fetch */ }
    return null;
}

function writeCache(releases, latestTag) {
    try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), releases, latestTag }));
    } catch { /* storage full or off: the next visit fetches again */ }
}

async function getJson(url) {
    const response = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) {
        const error = new Error(`GitHub answered ${response.status}`);
        error.rateLimited = (response.status === 403 || response.status === 429)
            && response.headers.get('x-ratelimit-remaining') === '0';
        throw error;
    }
    return response.json();
}

/* The newest hundred releases, and GitHub's "latest release" on its own: patch builds are frequent, so the
 * latest stable release can be further back than the list reaches. Either request may fail alone. */
async function loadReleases() {
    const cached = readCache();
    if (cached) return { releases: cached.releases, latestTag: cached.latestTag, partial: false };
    const [list, latest] = await Promise.allSettled([
        getJson(`${API_BASE}/releases?per_page=100`),
        getJson(`${API_BASE}/releases/latest`),
    ]);
    if (list.status === 'rejected' && latest.status === 'rejected') throw list.reason;
    const releases = normalizeReleases(
        list.status === 'fulfilled' ? list.value : [],
        latest.status === 'fulfilled' ? latest.value : null,
    );
    const latestTag = latest.status === 'fulfilled' && latest.value ? latest.value.tag_name : null;
    const partial = list.status === 'rejected';
    if (!partial) writeCache(releases, latestTag);
    return { releases, latestTag, partial };
}

/* ---------- The latest stable release ---------- */

/* Anywhere on the page that names the current version, such as the hero badge. */
function renderVersionLabels(release) {
    document.querySelectorAll('[data-latest-version]').forEach((node) => {
        node.textContent = `v${release.version}`;
    });
}

/* `primary` marks the visitor's own platform. Not .btn-primary: its dark text on the green end of the
 * gradient is hard to read at the size of the detail line, in the light theme most of all. */
function downloadButton(asset, platform, primary) {
    const a = el('a', `btn btn-secondary dl-button${primary ? ' dl-button--yours' : ''}`);
    a.href = asset.url;
    a.rel = 'noopener';
    a.append(icon('M12 3v12M7 10l5 5 5-5M5 21h14', 'btn-icon'));
    const text = el('span', 'dl-button-text');
    text.append(el('span', 'dl-button-title', `For ${PLATFORM_NAMES[platform]}`));
    const detail = [asset.label, formatSize(asset.size), asset.java].filter(Boolean).join(' · ');
    text.append(el('span', 'dl-button-detail', detail));
    a.append(text);
    return a;
}

function renderLatest(release) {
    const version = document.getElementById('dl-latest-version');
    const meta = document.getElementById('dl-latest-meta');
    const notes = document.getElementById('dl-notes');
    const buttons = document.getElementById('dl-buttons');
    const note = document.getElementById('dl-note');
    const image = document.getElementById('dl-image');
    if (!version || !meta || !buttons) return;

    version.textContent = `Fukuii ${release.version}`;
    meta.textContent = '';
    const time = el('time', null, formatDate(release.publishedAt));
    time.dateTime = release.publishedAt;
    meta.append('Released ', time);
    if (notes) notes.href = release.url;

    const visitor = detectPlatform(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent);
    const offered = Object.keys(PLATFORM_NAMES)
        .map((platform) => ({ platform, asset: primaryAsset(release, platform) }))
        .filter((o) => o.asset);
    if (offered.length) {
        // The visitor's platform first and highlighted; with no guess, none is.
        offered.sort((a, b) => (b.platform === visitor) - (a.platform === visitor));
        buttons.replaceChildren(...offered.map((o) => downloadButton(o.asset, o.platform, o.platform === visitor)));
    }

    if (note) {
        const formats = new Set(offered.map((o) => o.asset.format));
        const parts = [];
        if (formats.has('tgz') || formats.has('zip')) {
            parts.push('The archives hold the launcher, libraries and configuration, and need Java 25 or later on the machine.');
        }
        if (formats.has('msi')) {
            parts.push('The Windows installer is not code-signed yet: SmartScreen may ask, and "More info", then "Run anyway" continues.');
        }
        note.textContent = parts.join(' ');
    }

    if (image) {
        const command = document.getElementById('dl-image-cmd');
        if (command && hasContainerImage(release)) {
            command.textContent = `docker pull ghcr.io/chippr-robotics/fukuii:${release.version}`;
            image.hidden = false;
        } else {
            image.hidden = true;
        }
    }
}

/* ---------- The table of versions ---------- */

function checksumCell(asset) {
    const td = el('td', 'dl-sum');
    if (!asset.sha256) {
        td.textContent = '—';
        return td;
    }
    const button = el('button', 'dl-sum-btn');
    button.type = 'button';
    button.dataset.sha256 = asset.sha256;
    button.title = `${asset.sha256} (click to copy)`;
    button.setAttribute('aria-label', `Copy the SHA-256 of ${asset.name}`);
    button.append(el('code', null, `${asset.sha256.slice(0, 12)}…`));
    td.append(button);
    return td;
}

function releaseRows(release, platform) {
    return assetsFor(release, platform).map((asset, i, all) => {
        const tr = el('tr');
        if (i === 0) {
            tr.className = 'dl-row-first';
            const th = el('th', 'dl-release');
            th.scope = 'rowgroup';
            th.rowSpan = all.length;
            const link = el('a', null, release.version);
            link.href = release.url;
            link.rel = 'noopener';
            link.title = `Release notes for ${release.version}`;
            th.append(link);
            const time = el('time', 'dl-published', formatDate(release.publishedAt));
            time.dateTime = release.publishedAt;
            th.append(time);
            tr.append(th);
        }
        const file = el('td', 'dl-file');
        const link = el('a', null, asset.name);
        link.href = asset.url;
        link.rel = 'noopener';
        file.append(link);
        tr.append(file, el('td', null, asset.kind), el('td', null, archFor(asset, platform)),
            el('td', 'dl-size', formatSize(asset.size)), checksumCell(asset));
        return tr;
    });
}

function renderPanel(panel, releases, channel, limit) {
    const platform = panel.dataset.platform;
    const shown = releases.filter((r) => assetsFor(r, platform).length).slice(0, limit);
    if (!shown.length) {
        panel.replaceChildren(el('p', 'dl-empty', 'No files for this platform in the releases loaded.'));
        return;
    }
    const table = el('table', 'dl-table');
    const names = { stable: 'Stable releases', prerelease: 'Pre-releases', nightly: 'Nightly builds' };
    const caption = el('caption', 'visually-hidden',
        `${names[channel]}: ${platform === 'other' ? 'other files' : `files for ${PLATFORM_NAMES[platform]}`}`);
    const head = el('tr');
    for (const title of ['Release', 'File', 'Kind', 'Arch', 'Size', 'SHA-256']) {
        const th = el('th', null, title);
        th.scope = 'col';
        head.append(th);
    }
    const thead = el('thead');
    thead.append(head);
    table.append(caption, thead);
    for (const release of shown) {
        const tbody = el('tbody');
        tbody.append(...releaseRows(release, platform));
        table.append(tbody);
    }
    const scroller = el('div', 'dl-table-scroll');
    scroller.tabIndex = 0;
    scroller.setAttribute('role', 'region');
    scroller.setAttribute('aria-label', caption.textContent);
    scroller.append(table);
    panel.replaceChildren(scroller);
}

function initVersions(releases) {
    const groups = groupByChannel(releases);
    const panels = Array.from(document.querySelectorAll('.dl-panel'));
    const channelButtons = Array.from(document.querySelectorAll('.dl-channel'));
    const description = document.getElementById('dl-channel-desc');
    const older = document.getElementById('dl-show-older');
    let channel = 'stable';
    let expanded = false;

    const render = () => {
        const list = groups[channel] || [];
        panels.forEach((panel) => renderPanel(panel, list, channel, expanded ? list.length : PAGE_SIZE));
        channelButtons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.channel === channel ? 'true' : 'false'));
        if (description) description.textContent = CHANNEL_TEXT[channel];
        if (older) older.hidden = expanded || list.length <= PAGE_SIZE;
    };

    channelButtons.forEach((button) => {
        button.addEventListener('click', () => {
            channel = button.dataset.channel;
            expanded = false;
            render();
        });
    });
    if (older) older.addEventListener('click', () => { expanded = true; render(); });

    // One listener for every checksum button, whichever table is showing.
    const versions = document.querySelector('.dl-versions');
    if (versions) {
        versions.addEventListener('click', async (e) => {
            const button = e.target.closest('.dl-sum-btn');
            if (!button) return;
            const code = button.querySelector('code');
            const shown = code.textContent;
            try {
                await navigator.clipboard.writeText(button.dataset.sha256);
                code.textContent = 'Copied';
            } catch {
                // No clipboard here: show the whole value, to select by hand.
                code.textContent = button.dataset.sha256;
                return;
            }
            setTimeout(() => { code.textContent = shown; }, 1500);
        });
    }

    render();
}

function showFailure(error) {
    const meta = document.getElementById('dl-latest-meta');
    if (!meta) return;
    meta.textContent = error && error.rateLimited
        ? 'GitHub is not answering more requests from your network for now. The releases are on GitHub:'
        : 'The release list could not be loaded from GitHub. The releases are there:';
}

export async function initDownloads() {
    const section = document.getElementById('download');
    if (!section && !document.querySelector('[data-latest-version]')) return;
    const meta = document.getElementById('dl-latest-meta');
    if (meta) meta.textContent = 'Loading the release list…';
    try {
        const { releases, latestTag, partial } = await loadReleases();
        const latest = pickLatest(releases, latestTag);
        if (!latest) throw new Error('no stable release in the list');
        renderVersionLabels(latest);
        if (!section) return;
        renderLatest(latest);
        initVersions(releases);
        if (partial) {
            const description = document.getElementById('dl-channel-desc');
            if (description) description.textContent = 'Only the latest release could be loaded; the rest are on GitHub.';
        }
    } catch (error) {
        showFailure(error);
    }
}
