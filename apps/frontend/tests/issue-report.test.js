import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { LIMITS, NETWORKS, buildIssue, parseReport, prefilledIssueUrl } from '../public/issue-report.js';

const valid = {
    kind: 'bug', title: 'Mordor sync stops', description: 'It stops importing blocks after a restart.',
};
const issueFor = (fields) => {
    const { report, errors } = parseReport({ ...valid, ...fields });
    assert.deepEqual(errors, {});
    return buildIssue(report);
};

test('the smallest valid report becomes an issue with a label', () => {
    const issue = issueFor({});
    assert.equal(issue.title, 'Mordor sync stops');
    assert.deepEqual(issue.labels, ['bug']);
    assert.match(issue.body, /^### Description\n\n> It stops importing/);
    assert.doesNotMatch(issue.body, /Steps|Logs|Network/);
});

test('every problem is reported against its field', () => {
    const { errors } = parseReport({
        kind: 'toString', title: 'short', description: 5, network: 'Bitcoin', logs: 'x'.repeat(LIMITS.logs.max + 1),
        github: 'not a name',
    });
    assert.deepEqual(Object.keys(errors).sort(), ['description', 'github', 'kind', 'logs', 'network', 'title']);
    assert.ok(Object.keys(parseReport(null).errors).length);
});

test('text cannot mention people, embed images, add HTML or leave its quote', () => {
    const { body } = issueFor({ description: 'cc @someone ![x](http://e.test/a.png) <!-- hidden\n```\nunclosed', steps: 'step one' });
    assert.doesNotMatch(body, /@someone/);
    assert.match(body, /!\\\[x\]/);
    assert.match(body, /\\<!-- hidden/);
    assert.match(body, /\n> ```\n> unclosed\n\n### Steps to reproduce\n\n> step one/);
});

test('logs cannot close their code fence', () => {
    const { body } = issueFor({ logs: 'a\n````\n@someone\n````' });
    assert.match(body, /\n`````text\na\n````\n@someone\n````\n`````\n/);
});

test('control and bidirectional characters are dropped, and a title is one line', () => {
    assert.equal(issueFor({ title: ' Sync\u202e stops\n\non\u0000 Mordor ' }).title, 'Sync stops on Mordor');
});

test('a username may start with @ and is shown as code', () => {
    assert.match(issueFor({ github: '@octo-cat' }).body, /not verified\):\*\* `octo-cat`/);
});

test('the prefilled link stays short enough for GitHub', () => {
    const { report } = parseReport({ ...valid, logs: '€'.repeat(20000) });
    const link = new URL(prefilledIssueUrl(report));
    assert.ok(link.href.length <= 7000);
    assert.equal(link.searchParams.get('title'), valid.title);
    assert.match(link.searchParams.get('body'), /after a restart[^]*Paste your logs here/);
    const long = parseReport({ ...valid, description: '€'.repeat(8000), steps: '€'.repeat(4000) });
    assert.ok(prefilledIssueUrl(long.report).length <= 7000);
});

test('the page offers the networks and limits that the check accepts', () => {
    const html = readFileSync(new URL('../report/index.html', import.meta.url), 'utf8');
    assert.deepEqual([...html.matchAll(/<option>(.*?)<\/option>/g)].map((m) => m[1]), NETWORKS);
    for (const field of ['title', 'description', 'steps', 'version', 'environment', 'logs']) {
        assert.match(html, new RegExp(`name="${field}"[^>]*maxlength="${LIMITS[field].max}"`));
    }
});
