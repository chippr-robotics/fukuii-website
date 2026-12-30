/* ============================================================
 * Fukuii — the report page's form. Sends to /api/issues; when that cannot file the report, offers GitHub's own
 * form with everything filled in. Nothing the visitor typed is lost on a failure.
 * ============================================================ */

import { parseReport, prefilledIssueUrl } from './issue-report.js';

const form = document.getElementById('report-form');
const status = document.getElementById('report-status');
const button = document.getElementById('report-submit');
const steps = document.getElementById('report-steps-field');

function showErrors(errors) {
    let first = null;
    for (const node of form.querySelectorAll('[data-error-for]')) {
        const field = node.dataset.errorFor;
        const input = form.elements[field];
        const message = errors[field] || '';
        node.textContent = message;
        // `kind` is a group of radio buttons, which has no single input to mark.
        if (input instanceof Element) {
            if (message) input.setAttribute('aria-invalid', 'true');
            else input.removeAttribute('aria-invalid');
        }
        if (message && !first) first = input instanceof Element ? input : input[0];
    }
    if (first) first.focus();
}

function link(text, href) {
    const a = document.createElement('a');
    a.textContent = text;
    a.href = href;
    a.rel = 'noopener';
    return a;
}

function showStatus(kind, ...content) {
    status.className = `report-status report-status--${kind}`;
    status.replaceChildren(...content);
    status.hidden = false;
}

const FAILURES = {
    429: 'Too many reports were sent in the last hour, so this one was not filed.',
    503: 'The form cannot file reports right now.',
};

function showFallback(report, code) {
    showStatus(
        'error', `${FAILURES[code] || 'The report could not be confirmed as filed.'} Your text is still here. You can `,
        link('open it on GitHub, filled in', prefilledIssueUrl(report)), ' (needs a GitHub account), or email it to ',
        link('Howdy@fukuii.com', 'mailto:Howdy@fukuii.com'), '.',
    );
}

function syncKind() {
    steps.hidden = form.elements.kind.value !== 'bug';
}

async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    // Steps typed before switching away from "Bug" are not on screen, so they are not sent.
    if (values.kind !== 'bug') values.steps = '';
    const { report, errors } = parseReport(values);
    showErrors(errors);
    if (Object.keys(errors).length) {
        status.hidden = true;
        return;
    }

    button.disabled = true;
    showStatus('busy', 'Sending…');
    let code = 0;
    let answer = {};
    try {
        const response = await fetch('/api/issues', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...report, website: values.website }),
        });
        code = response.status;
        answer = await response.json();
    } catch { /* offline, or an answer that is not ours: the fallback below */ }
    button.disabled = false;

    if (code === 201 && answer.url) {
        form.reset();
        syncKind();
        showStatus('ok', 'Thank you. Your report is ', link(`issue #${answer.number}`, answer.url),
            '. Keep the link: replies appear there, and we have no other way to reach you.');
    } else if (code === 400 && answer.errors) {
        status.hidden = true;
        showErrors(answer.errors);
    } else {
        showFallback(report, code);
    }
}

form.addEventListener('submit', submit);
form.addEventListener('change', syncKind);
syncKind();
form.hidden = false;
