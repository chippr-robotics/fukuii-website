import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    archFor, assetsFor, classifyAsset, detectPlatform, formatDate, formatSize, groupByChannel,
    hasContainerImage, latestStable, normalizeRelease, normalizeReleases, pickLatest, primaryAsset,
} from '../public/release-data.js';

// Five releases as GitHub's API returned them on 2026-12-22 (trimmed to the fields read), one of them a draft,
// and before them a v0.17.0 with the installers that releases carry from B-1112 on.
const raw = JSON.parse(readFileSync(new URL('./releases.fixture.json', import.meta.url), 'utf8'));
const releases = normalizeReleases(raw, null);
const byTag = (tag) => releases.find((r) => r.tag === tag);

test('drafts and releases without files are left out; the rest are newest first', () => {
    assert.deepEqual(releases.map((r) => r.tag),
        ['v0.17.0', 'nightly-20261222-8074ab3', 'v0.16.0', 'v0.15.8', 'v0.15.7']);
    assert.equal(normalizeRelease({ ...raw[0], assets: [] }), null);
    assert.equal(normalizeRelease({ ...raw[0], draft: true }), null);
    assert.equal(normalizeRelease(null), null);
});

test('channels: full releases are stable, patch builds pre-releases, nightly tags nightly', () => {
    const groups = groupByChannel(releases);
    assert.deepEqual(groups.stable.map((r) => r.version), ['0.17.0', '0.16.0', '0.15.8']);
    assert.deepEqual(groups.prerelease.map((r) => r.version), ['0.15.7']);
    assert.deepEqual(groups.nightly.map((r) => r.version), ['nightly-20261222-8074ab3']);
    assert.equal(latestStable(releases).tag, 'v0.17.0');
    assert.equal(latestStable(groups.nightly), null);
});

test('the latest release is added when the list does not reach it', () => {
    const recent = raw.filter((r) => r.prerelease);
    const latest = raw.find((r) => r.tag_name === 'v0.16.0');
    const merged = normalizeReleases(recent, latest);
    assert.equal(latestStable(merged).tag, 'v0.16.0');
    assert.equal(merged.filter((r) => r.tag === 'v0.16.0').length, 1);
    assert.equal(normalizeReleases(raw, latest).filter((r) => r.tag === 'v0.16.0').length, 1);
});

test('the buttons offer the release GitHub calls latest, or else the newest stable one', () => {
    assert.equal(pickLatest(releases, 'v0.16.0').tag, 'v0.16.0');
    assert.equal(pickLatest(releases, null).tag, 'v0.17.0');
    assert.equal(pickLatest(releases, 'v9.9.9').tag, 'v0.17.0');
    // Never a pre-release or a nightly, whatever the tag says.
    assert.equal(pickLatest(releases, 'v0.15.7').tag, 'v0.17.0');
    assert.equal(pickLatest([], 'v0.16.0'), null);
});

test('a release with installers offers them first', () => {
    const r = byTag('v0.17.0');
    assert.deepEqual(assetsFor(r, 'linux').map((a) => a.name), ['fukuii_0.17.0_all.deb', 'fukuii-0.17.0.tgz']);
    assert.deepEqual(assetsFor(r, 'windows').map((a) => a.name),
        ['fukuii-0.17.0-windows-x64.msi', 'fukuii-0.17.0.zip']);
    assert.deepEqual(assetsFor(r, 'macos').map((a) => a.name), ['fukuii-0.17.0.tgz']);
    assert.equal(primaryAsset(r, 'linux').format, 'deb');
    assert.equal(primaryAsset(r, 'windows').format, 'msi');
    assert.equal(primaryAsset(r, 'macos').format, 'tgz');
});

test('a release without installers falls back to the archives', () => {
    const r = byTag('v0.16.0');
    assert.deepEqual(assetsFor(r, 'linux').map((a) => a.name), ['fukuii-0.16.0.tgz']);
    assert.deepEqual(assetsFor(r, 'windows').map((a) => a.name), ['fukuii-0.16.0.zip']);
    assert.equal(primaryAsset(r, 'macos').name, 'fukuii-0.16.0.tgz');
});

test('a nightly has only the zip, which every platform then lists', () => {
    const r = byTag('nightly-20261222-8074ab3');
    for (const platform of ['linux', 'windows', 'macos']) {
        assert.deepEqual(assetsFor(r, platform).map((a) => a.format), ['zip'], platform);
    }
    assert.equal(archFor(primaryAsset(r, 'windows'), 'windows'), 'x64');
    assert.equal(archFor(primaryAsset(r, 'linux'), 'linux'), 'x64, arm64');
});

test('other files: the JAR, checksums, SBOM, schema and scan, and nothing listed elsewhere', () => {
    const r = byTag('v0.17.0');
    assert.deepEqual(assetsFor(r, 'other').map((a) => a.format).sort(),
        ['checksums', 'jar', 'sbom', 'scan', 'schema']);
    const listed = ['linux', 'windows', 'macos', 'other'].flatMap((p) => assetsFor(r, p).map((a) => a.name));
    assert.deepEqual([...new Set(listed)].sort(), r.assets.map((a) => a.name).sort());
});

test('classifyAsset knows the release file names and keeps the JAR apart from the archives', () => {
    assert.equal(classifyAsset('fukuii-assembly-0.16.0.jar').format, 'jar');
    assert.equal(classifyAsset('fukuii-0.16.0-nightly-20261222.zip').format, 'zip');
    assert.equal(classifyAsset('SHA256SUMS').format, 'checksums');
    assert.equal(classifyAsset('SHA256SUMS.txt').format, 'checksums');
    assert.equal(classifyAsset('fukuii-sbom-0.16.0.json').format, 'sbom');
    assert.equal(classifyAsset('something-else.bin').format, 'file');
});

test('checksums come from the digest GitHub reports, and only when it is a SHA-256', () => {
    const tgz = byTag('v0.16.0').assets.find((a) => a.name === 'fukuii-0.16.0.tgz');
    assert.equal(tgz.sha256, '8a80375dfb2b5ceb23bb243994a6fe34fbd2ad1327c373603e7b70f3fd42bdb4');
    const odd = normalizeRelease({ ...raw[0], assets: [{ ...raw[0].assets[0], digest: 'md5:abc' }] });
    assert.equal(odd.assets[0].sha256, null);
});

test('links that do not point into fukuii\'s releases are dropped', () => {
    const asset = { ...raw[0].assets[0], browser_download_url: 'https://example.com/fukuii-0.17.0.zip' };
    assert.equal(normalizeRelease({ ...raw[0], assets: [asset] }), null);
    const script = { ...raw[0].assets[0], browser_download_url: 'javascript:alert(1)' };
    assert.equal(normalizeRelease({ ...raw[0], assets: [script] }), null);
    assert.equal(normalizeRelease({ ...raw[0], html_url: 'https://example.com/releases/tag/v0.17.0' }), null);
});

test('only a release with the image scan report says it has a container image', () => {
    assert.equal(hasContainerImage(byTag('v0.16.0')), true);
    assert.equal(hasContainerImage(byTag('v0.15.8')), false);
});

test('formatSize and formatDate', () => {
    assert.equal(formatSize(232182434), '232 MB');
    assert.equal(formatSize(21754), '22 kB');
    assert.equal(formatSize(548), '548 B');
    assert.equal(formatSize(1500000), '1.5 MB');
    assert.equal(formatSize(null), '');
    assert.equal(formatDate('2026-12-21T16:24:41Z'), '2026-12-21');
    assert.equal(formatDate('not a date'), '');
});

test('detectPlatform', () => {
    assert.equal(detectPlatform('Win32'), 'windows');
    assert.equal(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows');
    assert.equal(detectPlatform('MacIntel'), 'macos');
    assert.equal(detectPlatform('Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:140.0)'), 'linux');
    assert.equal(detectPlatform('Mozilla/5.0 (Linux; Android 15; Pixel 9)'), null);
    assert.equal(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)'), null);
    assert.equal(detectPlatform(''), null);
});
