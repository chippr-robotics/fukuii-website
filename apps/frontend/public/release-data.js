/* ============================================================
 * Fukuii — release data
 * Turns GitHub's release list into what the download section shows.
 * No DOM in this file: tests/release-data.test.js runs it under Node.
 * ============================================================ */

export const REPO = 'chippr-robotics/fukuii';
export const API_BASE = `https://api.github.com/repos/${REPO}`;
export const RELEASES_URL = `https://github.com/${REPO}/releases`;

const RELEASE_PAGE_PREFIX = `${RELEASES_URL}/tag/`;
const DOWNLOAD_PREFIX = `${RELEASES_URL}/download/`;

export const PLATFORMS = ['linux', 'windows', 'macos', 'other'];
export const CHANNELS = ['stable', 'prerelease', 'nightly'];

/* What a release file is, from its name. The names are the ones fukuii's release and nightly
 * workflows produce; anything else is listed under "Other files" as a plain file. */
const ASSET_TYPES = [
    { format: 'deb', kind: 'Installer', pattern: /^fukuii_[^_]+_all\.deb$/, arch: 'x64, arm64',
      label: 'Ubuntu package (.deb)', java: 'installs OpenJDK 25 with it' },
    { format: 'msi', kind: 'Installer', pattern: /^fukuii-.+-windows-x64\.msi$/, arch: 'x64',
      label: 'Windows installer (.msi)', java: 'Java 25 included' },
    { format: 'tgz', kind: 'Archive', pattern: /^fukuii-(?!assembly-).+\.tgz$/, arch: 'x64, arm64',
      label: 'Archive (.tgz)', java: 'needs Java 25' },
    { format: 'zip', kind: 'Archive', pattern: /^fukuii-(?!assembly-).+\.zip$/, arch: 'x64, arm64',
      label: 'Archive (.zip)', java: 'needs Java 25' },
    { format: 'jar', kind: 'JAR', pattern: /^fukuii-assembly-.+\.jar$/, arch: 'any',
      label: 'Standalone JAR', java: 'needs Java 25' },
    { format: 'checksums', kind: 'Checksums', pattern: /^SHA256SUMS(\.txt)?$/, arch: '-', label: 'SHA-256 checksums' },
    { format: 'sbom', kind: 'SBOM', pattern: /^fukuii-sbom-.+\.json$/, arch: '-', label: 'Bill of materials (CycloneDX)' },
    { format: 'schema', kind: 'Schema', pattern: /^fukuii-chainspec-schema-.+\.json$/, arch: '-', label: 'Chain registry schema' },
    { format: 'scan', kind: 'Report', pattern: /^fukuii-image-scan-.+\.txt$/, arch: '-', label: 'Container image scan' },
];

/* Which files each platform tab lists, best first. On Windows only x64 is supported, whatever the archive. */
const PLATFORM_FORMATS = {
    linux: ['deb', 'tgz', 'zip'],
    windows: ['msi', 'zip'],
    macos: ['tgz', 'zip'],
};

export function classifyAsset(name) {
    const type = ASSET_TYPES.find((t) => t.pattern.test(name));
    if (!type) return { format: 'file', kind: 'File', arch: '-', label: name };
    return { format: type.format, kind: type.kind, arch: type.arch, label: type.label, java: type.java };
}

function normalizeAsset(raw) {
    if (!raw || typeof raw.name !== 'string' || typeof raw.browser_download_url !== 'string') return null;
    // Only links into fukuii's own releases are ever shown.
    if (!raw.browser_download_url.startsWith(DOWNLOAD_PREFIX)) return null;
    const digest = typeof raw.digest === 'string' ? /^sha256:([0-9a-f]{64})$/.exec(raw.digest) : null;
    return {
        name: raw.name,
        url: raw.browser_download_url,
        size: Number.isFinite(raw.size) ? raw.size : null,
        sha256: digest ? digest[1] : null,
        ...classifyAsset(raw.name),
    };
}

/* One GitHub release as the page uses it, or null for one it does not show: a draft, a release without
 * files, or anything that does not look like one of fukuii's. */
export function normalizeRelease(raw) {
    if (!raw || raw.draft || typeof raw.tag_name !== 'string' || typeof raw.published_at !== 'string') return null;
    if (typeof raw.html_url !== 'string' || !raw.html_url.startsWith(RELEASE_PAGE_PREFIX)) return null;
    const assets = (Array.isArray(raw.assets) ? raw.assets : []).map(normalizeAsset).filter(Boolean);
    if (!assets.length) return null;
    const tag = raw.tag_name;
    const nightly = tag.startsWith('nightly-');
    return {
        tag,
        // "0.16.0" for v0.16.0; a nightly is known by its tag.
        version: nightly ? tag : tag.replace(/^v/, ''),
        channel: nightly ? 'nightly' : (raw.prerelease ? 'prerelease' : 'stable'),
        publishedAt: raw.published_at,
        url: raw.html_url,
        assets,
    };
}

/* The release list, newest first, with `latest` (GitHub's "latest release", which may be older than
 * everything on the first page of the list) added when the list lacks it. */
export function normalizeReleases(rawList, rawLatest) {
    const byTag = new Map();
    for (const raw of [rawLatest, ...(Array.isArray(rawList) ? rawList : [])]) {
        const release = normalizeRelease(raw);
        if (release && !byTag.has(release.tag)) byTag.set(release.tag, release);
    }
    return [...byTag.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export function groupByChannel(releases) {
    const groups = { stable: [], prerelease: [], nightly: [] };
    for (const release of releases) groups[release.channel].push(release);
    return groups;
}

/* The newest stable release. */
export function latestStable(releases) {
    return releases.find((r) => r.channel === 'stable') || null;
}

/* What the download buttons offer: the release GitHub calls latest, which the maintainers control and
 * which is not always the newest by date (a fix for an older line can be published after it); the
 * newest stable release when GitHub's answer is missing or is not a stable release in the list. */
export function pickLatest(releases, latestTag) {
    return releases.find((r) => r.tag === latestTag && r.channel === 'stable') || latestStable(releases);
}

/* The files of a release that a platform tab lists. An archive is listed once per platform: the tarball
 * where there is one, the zip otherwise (a nightly has only the zip). "other" is everything that is not
 * an installer or an archive. */
export function assetsFor(release, platform) {
    if (platform === 'other') {
        return release.assets.filter((a) => !['deb', 'msi', 'tgz', 'zip'].includes(a.format));
    }
    const formats = PLATFORM_FORMATS[platform] || [];
    const found = formats.map((f) => release.assets.find((a) => a.format === f)).filter(Boolean);
    const installers = found.filter((a) => a.kind === 'Installer');
    const archive = found.find((a) => a.kind === 'Archive');
    return archive ? [...installers, archive] : installers;
}

/* Windows runs fukuii on x64 only, whichever file it came from. */
export function archFor(asset, platform) {
    return platform === 'windows' && asset.arch !== '-' ? 'x64' : asset.arch;
}

/* The one file to offer first on a platform: the installer where the release has one, else the archive. */
export function primaryAsset(release, platform) {
    return assetsFor(release, platform)[0] || null;
}

/* A full-tier release has a container image, and only a full-tier release carries the image's scan report. */
export function hasContainerImage(release) {
    return release.assets.some((a) => a.format === 'scan');
}

export function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '';
    if (bytes < 1000) return `${bytes} B`;
    const units = ['kB', 'MB', 'GB'];
    let value = bytes;
    let unit = -1;
    do { value /= 1000; unit += 1; } while (value >= 1000 && unit < units.length - 1);
    return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/* 2026-12-21, in UTC: the same day for every reader. */
export function formatDate(iso) {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

/* The visitor's platform, from what the browser says about itself; null when it does not say. */
export function detectPlatform(hint) {
    const s = String(hint || '').toLowerCase();
    if (/android|iphone|ipad|ipod/.test(s)) return null;
    if (s.includes('win')) return 'windows';
    if (s.includes('mac')) return 'macos';
    if (/linux|x11|ubuntu|cros/.test(s)) return 'linux';
    return null;
}
