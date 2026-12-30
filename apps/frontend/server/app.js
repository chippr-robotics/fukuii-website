/* POST /api/issues: checks a report from the website and files it. nginx (the root nginx.conf) proxies to this. */

import { createServer } from 'node:http';

import { buildIssue, parseReport } from '../public/issue-report.js';
import { throughCloudflare } from './cloudflare.js';

const MAX_BODY_BYTES = 128 * 1024;
const HOUR_MS = 60 * 60 * 1000;

/** The visitor's address for rate limiting. Cloud Run appends the address it saw to X-Forwarded-For, so only the
 *  last entry can be believed. When that is Cloudflare, `connectingIp` (CF-Connecting-IP) names the visitor. An IPv6
 *  visitor usually has a whole /64, so that is what counts as one. */
export function clientKey(forwardedFor, peer, connectingIp) {
    const seen = (forwardedFor || '').split(',').pop().trim() || peer || 'unknown';
    const address = throughCloudflare(seen, connectingIp);
    if (!address.includes(':') || address.includes('.')) return address;
    const [head, tail] = address.split('::');
    const groups = head ? head.split(':') : [];
    if (tail !== undefined) {
        const after = tail ? tail.split(':') : [];
        while (groups.length + after.length < 8) groups.push('0');
        groups.push(...after);
    }
    return `${groups.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** Allows `perClient` reports an hour from one visitor and `total` from everyone, counted in this process. */
export function rateLimiter({ perClient, total, now = Date.now }) {
    let accepted = [];
    return function allow(key) {
        const cutoff = now() - HOUR_MS;
        accepted = accepted.filter((entry) => entry.at > cutoff);
        if (accepted.length >= total) return false;
        if (accepted.filter((entry) => entry.key === key).length >= perClient) return false;
        accepted.push({ key, at: now() });
        return true;
    };
}

async function readBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) return null;
        chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
}

/** `createIssue` is null when no GitHub credential is set: reports then answer 503, and the page offers GitHub. */
export function createApp({ createIssue, allow, log = console.error }) {
    async function handle(request) {
        if (request.url.split('?')[0] !== '/api/issues') return [404, { error: 'not_found' }];
        if (request.method !== 'POST') return [405, { error: 'method_not_allowed' }, { Allow: 'POST' }];
        // Another site cannot send JSON here without a CORS preflight, which this server never approves.
        if (!/^application\/json\b/i.test(request.headers['content-type'] || '')) return [415, { error: 'json_only' }];

        const text = await readBody(request);
        if (text === null) return [413, { error: 'too_large' }, { Connection: 'close' }];
        let input;
        try {
            input = JSON.parse(text);
        } catch {
            return [400, { error: 'invalid_json' }];
        }

        const { report, errors } = parseReport(input);
        if (Object.keys(errors).length) return [400, { errors }];
        // A field people cannot see, which form-filling bots complete.
        if (input.website) return [400, { error: 'rejected' }];
        if (!createIssue) return [503, { error: 'not_configured' }];
        const { 'x-forwarded-for': forwardedFor, 'cf-connecting-ip': connectingIp } = request.headers;
        if (!allow(clientKey(forwardedFor, request.socket.remoteAddress, connectingIp))) {
            return [429, { error: 'rate_limited' }];
        }
        try {
            return [201, await createIssue(buildIssue(report))];
        } catch (error) {
            log(`report not filed: ${error.message}`);
            return [502, { error: 'github_failed' }];
        }
    }

    return createServer(async (request, response) => {
        let result;
        try {
            result = await handle(request);
        } catch (error) {
            log(`request failed: ${error.message}`);
            result = [500, { error: 'internal' }];
        }
        const [status, body, headers = {}] = result;
        response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
        response.end(JSON.stringify(body));
    });
}
