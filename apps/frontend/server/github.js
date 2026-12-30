/* Files issues as a GitHub App. An App rather than a personal token: reports then come from the App's own bot
 * account, and its access is one permission (issues) on one repository, in tokens that last an hour. */

import { createPrivateKey, sign } from 'node:crypto';

import { REPO } from '../public/issue-report.js';

const API = 'https://api.github.com';
const TIMEOUT_MS = 10_000;

const base64url = (value) => Buffer.from(value).toString('base64url');

/** The App's own short-lived JWT, which GitHub exchanges for an installation token. */
export function appJwt(appId, privateKey, nowMs) {
    const now = Math.floor(nowMs / 1000);
    const head = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    // Issued a minute ago, in case this clock is ahead of GitHub's.
    const claims = base64url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId }));
    const signature = sign('RSA-SHA256', Buffer.from(`${head}.${claims}`), privateKey);
    return `${head}.${claims}.${base64url(signature)}`;
}

/** Returns createIssue(issue) → { number, url }. Throws at once when the key cannot be read. */
export function githubIssues({ appId, privateKeyPem, fetchImpl = fetch, now = Date.now }) {
    const privateKey = createPrivateKey(privateKeyPem);
    let cached = null;

    async function call(method, path, bearer, body) {
        const response = await fetchImpl(`${API}${path}`, {
            method,
            headers: {
                Accept: 'application/vnd.github+json',
                Authorization: `Bearer ${bearer}`,
                'User-Agent': 'fukuii-website',
                'X-GitHub-Api-Version': '2022-11-28',
            },
            body: body && JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${method} ${path}`);
        return response.json();
    }

    async function token() {
        if (cached && cached.expiresAt - now() > 60_000) return cached.token;
        const jwt = appJwt(appId, privateKey, now());
        const installation = await call('GET', `/repos/${REPO}/installation`, jwt);
        const answer = await call('POST', `/app/installations/${installation.id}/access_tokens`, jwt, {
            repositories: [REPO.split('/')[1]],
            permissions: { issues: 'write' },
        });
        cached = { token: answer.token, expiresAt: Date.parse(answer.expires_at) };
        return cached.token;
    }

    return async function createIssue(issue) {
        const created = await call('POST', `/repos/${REPO}/issues`, await token(), issue);
        return { number: created.number, url: created.html_url };
    };
}
