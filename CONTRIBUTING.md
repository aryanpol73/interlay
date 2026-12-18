# Contributing

Start with Node 24 and a clean `npm ci`. Run `npm run dev` to work on the browser renderer, or `npm start` to build and start Electron. The desktop main process loads bundled files. Rebuild after changes.

- Follow [the module boundaries](docs/ARCHITECTURE.md) and [adapter guide](docs/ADAPTERS.md).
- Keep the default workspace usable without accounts, network access or a model.
- Add tests for successful execution, denial, interruption and malformed data when changing a privileged capability.
- Run `npm run format`, `npm run build`, `npm test`, `npm run test:ui` and `npm run test:desktop`. Install the Playwright Chromium runtime first. Use a virtual display on headless Linux.
- For UI changes, check Dusk and Daylight, keyboard focus, a narrow screen and reduced motion. Include screenshots with personal content removed.
- Document verification gaps, new permissions, migrations and external dependencies. Never commit profiles or generated packages.
