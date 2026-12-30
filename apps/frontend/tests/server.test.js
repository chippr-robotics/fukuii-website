import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createVerify, generateKeyPairSync } from 'node:crypto';

import { clientKey, createApp, rateLimiter } from '../server/app.js';
import { githubIssues } from '../server/github.js';

const valid = { kind: 'bug', title: 'Mordor sync stops', description: 'It stops importing blocks after a restart.' };
const servers = [];
after(() => servers.forEach((s) => s.close()));

async function start(options = {}) {
    const filed = [];
    const app = createApp({
        createIssue: async (issue) => { filed.push(issue); return { number: 7, url: 'https://github.com/x/7' }; },
        allow: () => true,
        log: () => {},
        ...options,
    });
    servers.push(app);
    await new Promise((resolve) => { app.listen(0, '127.0.0.1', resolve); });
    const url = `http://127.0.0.1:${app.address().port}/api/issues`;
    const post = async (body, headers = {}) => {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: typeof body === 'string' ? body : JSON.stringify(body),
        });
        return { status: response.status, body: await response.json() };
    };
    return { url, post, filed };
}

test('files a valid report and answers with its link', async () => {
    const { post, filed } = await start();
    assert.deepEqual(await post(valid), { status: 201, body: { number: 7, url: 'https://github.com/x/7' } });
    assert.equal(filed[0].title, valid.title);
});

test('refuses what is not a report, and files nothing', async () => {
    const { url, post, filed } = await start();
    assert.equal((await post('{')).status, 400);
    assert.equal((await post('null')).status, 400);
    assert.ok((await post({ ...valid, title: '' })).body.errors.title);
    assert.equal((await post({ ...valid, website: 'http://spam.test' })).status, 400);
    assert.equal((await post(valid, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post({ ...valid, logs: 'x'.repeat(200 * 1024) })).status, 413);
    assert.equal((await fetch(url)).status, 405);
    assert.equal(filed.length, 0);
});

test('says when it is not configured, limited, or refused by GitHub', async () => {
    assert.equal((await (await start({ createIssue: null })).post(valid)).status, 503);
    assert.equal((await (await start({ allow: () => false })).post(valid)).status, 429);
    const failing = await start({ createIssue: async () => { throw new Error('GitHub answered 500'); } });
    assert.deepEqual(await failing.post(valid), { status: 502, body: { error: 'github_failed' } });
});

test('limits each visitor and everyone together, by the hour', () => {
    let time = 0;
    const allow = rateLimiter({ perClient: 2, total: 3, now: () => time });
    assert.deepEqual(['a', 'a', 'a', 'b', 'c'].map(allow), [true, true, false, true, false]);
    time = 60 * 60 * 1000;
    assert.equal(allow('a'), true);
});

test('a visitor is the address the proxy added, not one they sent', () => {
    assert.equal(clientKey('1.1.1.1, 203.0.113.9', '127.0.0.1'), '203.0.113.9');
    assert.equal(clientKey(undefined, '127.0.0.1'), '127.0.0.1');
    assert.equal(clientKey('2001:db8:0:1::5'), clientKey('2001:DB8::1:aaaa:bbbb:cccc:dddd'));
    assert.notEqual(clientKey('2001:db8:0:1::5'), clientKey('2001:db8:0:2::5'));
});

test('behind Cloudflare, a visitor is the address Cloudflare names', () => {
    const cf4 = '1.1.1.1, 172.71.10.20';
    assert.equal(clientKey(cf4, '127.0.0.1', '203.0.113.9'), '203.0.113.9');
    assert.equal(clientKey('2606:4700:10::5', '127.0.0.1', '2001:db8:0:1::5'), clientKey('2001:db8:0:1::9'));
    // Sent straight to the service, or with something that is no address, the header says nothing.
    assert.equal(clientKey('198.51.100.7', '127.0.0.1', '203.0.113.9'), '198.51.100.7');
    assert.equal(clientKey(cf4, '127.0.0.1', 'someone'), '172.71.10.20');
    assert.equal(clientKey(cf4, '127.0.0.1'), '172.71.10.20');
});

test('one visitor behind Cloudflare does not use up the limit of another', async () => {
    const { post } = await start({ allow: rateLimiter({ perClient: 1, total: 10 }) });
    const from = (ip) => ({ 'X-Forwarded-For': `${ip}, 172.71.10.20`, 'CF-Connecting-IP': ip });
    assert.equal((await post(valid, from('203.0.113.9'))).status, 201);
    assert.equal((await post(valid, from('203.0.113.9'))).status, 429);
    assert.equal((await post(valid, from('203.0.113.10'))).status, 201);
});

test('signs in as the App, asks for issues on one repository, and reuses the token', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const calls = [];
    const fetchImpl = async (url, { method, headers, body }) => {
        calls.push({ call: `${method} ${new URL(url).pathname}`, auth: headers.Authorization, body: body && JSON.parse(body) });
        const answer = url.endsWith('/installation') ? { id: 42 }
            : url.endsWith('/access_tokens') ? { token: 'ghs_test', expires_at: '2030-01-01T01:00:00Z' }
                : { number: 9, html_url: 'https://github.com/x/9' };
        return new Response(JSON.stringify(answer), { status: 200 });
    };
    const createIssue = githubIssues({
        appId: '123',
        // GitHub hands out App keys in this format.
        privateKeyPem: privateKey.export({ type: 'pkcs1', format: 'pem' }),
        fetchImpl,
        now: () => Date.parse('2030-01-01T00:00:00Z'),
    });
    assert.deepEqual(await createIssue({ title: 't' }), { number: 9, url: 'https://github.com/x/9' });
    await createIssue({ title: 'u' });

    assert.deepEqual(calls.map((c) => c.call), [
        'GET /repos/chippr-robotics/fukuii/installation',
        'POST /app/installations/42/access_tokens',
        'POST /repos/chippr-robotics/fukuii/issues',
        'POST /repos/chippr-robotics/fukuii/issues',
    ]);
    assert.deepEqual(calls[1].body, { repositories: ['fukuii'], permissions: { issues: 'write' } });
    assert.equal(calls[2].auth, 'Bearer ghs_test');
    const [head, claims, signature] = calls[0].auth.replace('Bearer ', '').split('.');
    assert.ok(createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey, signature, 'base64url'));
    assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).iss, '123');
});
