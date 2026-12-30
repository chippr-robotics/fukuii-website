# fukuii Website - Frontend

The fukuii website: static HTML pages built with Vite. There is no framework and no client-side routing.

## Tech stack

- **HTML, CSS and plain JavaScript**: one `index.html` per page, with `public/styles.css` and the scripts in `public/`
- **Vite 7 (Rolldown)**: dev server and production build
- **ESLint 9**: linting
- **Node's test runner** (`node --test`): unit tests, no extra test framework

Tailwind CSS and PostCSS are installed and configured, but the pages are styled by `public/styles.css`.

## Prerequisites

- Node.js >= 20.x
- npm >= 10.x

## Commands

```bash
npm install        # install dependencies
npm run dev        # dev server at http://localhost:5173
npm run lint       # ESLint
npm test           # node --test tests/*.test.js
npm run build      # production build in dist/
npm run preview    # serve dist/ locally
```

CI runs `npm ci`, `npm run lint`, `npm test` and `npm run build` on every pull request to `main`.

## Project structure

```
apps/frontend/
├── index.html              # Home page
├── post-quantum/
│   └── index.html          # Post-quantum explainer, served at /post-quantum/
├── report/
│   └── index.html          # Report form, served at /report/
├── server/                 # The form's API, run beside nginx in the container
├── public/                 # Copied to dist/ as it is
│   ├── styles.css          # All page styles
│   ├── script.js           # Navigation, theme, reveal and copy buttons
│   ├── release-data.js     # Turns GitHub release JSON into the download model
│   ├── downloads.js        # Renders the download section and the version badge
│   ├── issue-report.js     # Checks a report and formats it as an issue; the page and the server share it
│   └── report.js           # The report form
├── tests/
│   ├── issue-report.test.js
│   ├── release-data.test.js
│   ├── server.test.js
│   └── releases.fixture.json
├── vite.config.js          # One build entry per page
├── eslint.config.js
├── tailwind.config.js
├── postcss.config.js
└── package.json
```

## Adding a page

1. Create `<name>/index.html`.
2. Add it to `build.rollupOptions.input` in `vite.config.js`. A page that is not listed there is left out of `dist/`.
3. Link `/styles.css` and `/script.js` with absolute paths, as `post-quantum/index.html` does.

## Release data

The download section and the hero's version badge read the fukuii repository's releases from the GitHub API in the
visitor's browser. `public/release-data.js` holds the logic and has no DOM access, so `tests/release-data.test.js`
tests it against `tests/releases.fixture.json`.

## Report form

`/report/` posts to `/api/issues`, which nginx passes to `server/`: a Node server with no dependencies that files the
report in `chippr-robotics/fukuii` as a GitHub App. Setting the App up is in
[`terraform/README.md`](../../terraform/README.md#report-form).

- **Configuration**: `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY` (PEM). Without them the API answers 503, and the page
  offers GitHub's own form, filled in. It does the same for any other failure. `npm run dev` has no API, so there the
  form always takes this path.
- **Abuse**: 3 reports an hour per visitor and 20 in total, counted in each container instance, so with more instances
  the totals are higher. There is a hidden field for bots and no CAPTCHA. The visitor's address is the last entry of
  `X-Forwarded-For`, which is right for Cloud Run reached directly; behind another proxy or CDN, every visitor would
  share that proxy's address and `clientKey` in `server/app.js` has to change.
- **Text**: a visitor's text is quoted, and cannot mention people, embed images or add HTML.

## Docker

The root `Dockerfile` builds this directory and serves `dist/` with nginx on port 8080, using the root `nginx.conf`:

```bash
# From the repository root
docker build -t fukuii-website .
docker run -p 8080:8080 fukuii-website
```

## Contributing

1. Create a branch from `main`.
2. Run `npm run lint`, `npm test` and `npm run build`.
3. Open a pull request against `main`.

## License

Apache License 2.0 - See LICENSE file for details
