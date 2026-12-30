import { createApp, rateLimiter } from './app.js';
import { githubIssues } from './github.js';

const { GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, ISSUE_API_PORT = '8081' } = process.env;

let createIssue = null;
if (GITHUB_APP_ID && GITHUB_APP_PRIVATE_KEY) {
    createIssue = githubIssues({ appId: GITHUB_APP_ID, privateKeyPem: GITHUB_APP_PRIVATE_KEY });
} else {
    console.error('issue API: GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY are not set; the form will point to GitHub');
}

createApp({ createIssue, allow: rateLimiter({ perClient: 3, total: 20 }) })
    .listen(Number(ISSUE_API_PORT), '127.0.0.1');
