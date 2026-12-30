/* ============================================================
 * Fukuii — issue reports: the fields, their limits, and the GitHub issue they become.
 * No DOM and no network here. The report page and server/server.js both use this file, so the browser and the
 * server check and format a report the same way.
 * ============================================================ */

export const REPO = 'chippr-robotics/fukuii';

// `label` is a label that exists in the repository.
export const KINDS = {
    bug: { name: 'Bug', label: 'bug' },
    feature: { name: 'Feature request', label: 'enhancement' },
    question: { name: 'Question', label: 'question' },
};

export const NETWORKS = [
    'Ethereum Classic', 'Mordor', 'Ethereum mainnet', 'Sepolia', 'Hoodi', 'Platåberget', 'Ephemery',
    'Private or custom', 'Not network-specific',
];

export const LIMITS = {
    title: { min: 8, max: 120 },
    description: { min: 20, max: 8000 },
    steps: { min: 0, max: 4000 },
    version: { min: 0, max: 80 },
    environment: { min: 0, max: 200 },
    logs: { min: 0, max: 20000 },
    github: { min: 0, max: 39 },
};

const FIELD_NAMES = {
    title: 'Summary', description: 'Description', steps: 'Steps', version: 'Version',
    environment: 'Operating system and install method', logs: 'Logs', github: 'GitHub username',
};
const MULTILINE = new Set(['description', 'steps', 'logs']);
// GitHub refuses a longer address for a prefilled issue.
const MAX_PREFILL_URL = 7000;

/* Drops control characters, and the bidirectional overrides that make text read differently from what it is. */
function clean(value, multiline) {
    const text = value
        .replace(/\r\n?/g, '\n')
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '');
    return multiline ? text.replace(/^\s*\n|\s+$/g, '') : text.replace(/\s+/g, ' ').trim();
}

/** Checks a report. Returns { report, errors }: `errors` maps a field to a message, and is empty when it is valid. */
export function parseReport(input) {
    const source = input && typeof input === 'object' ? input : {};
    const report = {};
    const errors = {};

    report.kind = Object.hasOwn(KINDS, source.kind) ? source.kind : null;
    if (!report.kind) errors.kind = 'Choose what kind of report this is.';

    report.network = source.network || '';
    if (report.network && !NETWORKS.includes(report.network)) errors.network = 'Choose a network from the list.';

    for (const [field, { min, max }] of Object.entries(LIMITS)) {
        const raw = source[field] ?? '';
        if (typeof raw !== 'string') {
            errors[field] = `${FIELD_NAMES[field]} must be text.`;
            continue;
        }
        const value = clean(raw, MULTILINE.has(field));
        report[field] = value;
        if (value.length > max) {
            errors[field] = `${FIELD_NAMES[field]} is too long: ${value.length} characters, and the limit is ${max}.`;
        } else if (value.length < min) {
            errors[field] = `${FIELD_NAMES[field]} needs at least ${min} characters.`;
        }
    }

    if (report.github) {
        report.github = report.github.replace(/^@/, '');
        if (!/^[a-z\d](?:-?[a-z\d])*$/i.test(report.github)) errors.github = 'That is not a GitHub username.';
    }
    return { report, errors };
}

/* A visitor's text as a Markdown quote. The quote keeps an unclosed code fence from swallowing what follows, and
 * the rest keeps the text from notifying people, embedding images or hiding behind HTML. */
function quote(text) {
    return text
        .replace(/@(?=[a-z\d])/gi, '@\u200b')
        .replace(/!\[/g, '!\\[')
        .replace(/<(?=[a-z/!?])/gi, '\\<')
        .split('\n')
        .map((line) => `> ${line}`.trimEnd())
        .join('\n');
}

/* A fence longer than any run of backticks inside it, so the text cannot close it. */
function fence(text) {
    const longest = Math.max(2, ...(text.match(/`+/g) || []).map((run) => run.length));
    const ticks = '`'.repeat(longest + 1);
    return `${ticks}text\n${text}\n${ticks}`;
}

const inline = (text) => `\`${text.replaceAll('`', "'")}\``;

/** The GitHub issue for a report that parseReport accepted. */
export function buildIssue(report) {
    const facts = [
        ['Network', report.network],
        ['Version', report.version && inline(report.version)],
        ['System', report.environment && inline(report.environment)],
        ['Reporter on GitHub (as entered, not verified)', report.github && inline(report.github)],
    ].filter(([, value]) => value).map(([name, value]) => `- **${name}:** ${value}`);

    const sections = [];
    if (facts.length) sections.push(facts.join('\n'));
    sections.push(`### Description\n\n${quote(report.description)}`);
    if (report.steps) sections.push(`### Steps to reproduce\n\n${quote(report.steps)}`);
    if (report.logs) sections.push(`### Logs\n\n${fence(report.logs)}`);
    sections.push('---\n_Sent with the report form on fukuii.com._');

    return { title: report.title, body: sections.join('\n\n'), labels: [KINDS[report.kind].label] };
}

/** GitHub's own new-issue page with the report filled in, for when the form cannot send it. */
export function prefilledIssueUrl(report) {
    const url = (fields) => {
        const { title, body, labels } = buildIssue({ ...report, ...fields });
        const query = new URLSearchParams({ title, body, labels: labels.join(',') });
        return `https://github.com/${REPO}/issues/new?${query}`;
    };
    const attempts = [{}, { logs: report.logs && '(Too long for this link. Paste your logs here.)' }];
    for (const fields of attempts) {
        const link = url(fields);
        if (link.length <= MAX_PREFILL_URL) return link;
    }
    // Still too long: carry the summary, and leave the text for the visitor to paste.
    return url({
        logs: '', steps: '', description: '(Too long for this link. Paste your description, steps and logs here.)',
    });
}
