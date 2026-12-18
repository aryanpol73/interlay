# Implementation log

## Plan

1. Build the desktop shell, workspace hub and restorable panel layout. Run the same React app in a browser with explicit capability detection.
2. Wire native files, project commands, isolated browsing and SQLite. Gate each operation at the desktop boundary.
3. Connect the assistant, voice and inspectable missions to the same typed operations used by workflows.
4. Add the visual editor, app catalog, personalization, activity and diagnostics.
5. Exercise the real development loop, test persistence and denial cases, review screens, package and document platform coverage.

## Decisions

- Electron and strict TypeScript keep one renderer and a small typed bridge. External pages run in separate sandboxed WebContentsViews without a preload.
- The web edition runs without a local HTTP command endpoint. Previewing a website must never give it shell access.
- First run provisions editable layouts from the template library. Documents, conversations, metrics and run logs only come from the user or actual execution.
- Use a bounded, reviewable action vocabulary for model suggestions. Keep shell command confirmation in the trusted process regardless of how a plan was constructed.

## Implementation

- Built the React workspace hub, theme tokens, local artwork, layout tree, shortcuts, live tools and app catalog.
- Added SQLite storage, a validated preload, isolated browsing, folder grants, command streaming and Windows window controls.
- Connected deterministic commands, speech adapters, optional model calls, plan review and a bounded dependency runner. Added memory controls, notifications and diagnostics.
- First visual checks covered 1440, 1280 and 390 pixel widths. Linux desktop smoke testing uses an isolated Xvfb display because this image does not support Electron's headless platform.

## Verification and next milestones

- Strict TypeScript and production bundling pass. PDF rendering, graph editing and workspace code load in separate chunks. Vite reports an upstream React compiler directive warning.
- Nine Chromium interaction scenarios cover command creation, panel movement, focus, reload, note editing, tasks, palette, approval recovery, graph dragging, cancellation, themes, workspace management, PDF paging, widget bindings and scheduling. The mobile test uses typed transcript fallback.
- Seventeen core tests exercise migrations, layout invariants, path and permission checks, real Git and subprocess operations, validation, model contracts and checkpoint recovery.
- The Electron integration scenario on Linux and the packaged Windows x64 build launches a local server through Terminal, checks it in the isolated browser, interrupts it, reloads a saved project and layout, replays an automation and tests a three-call model mission. The test driver supplies native dialog decisions and uses a loopback model fixture. Playwright launches its Linux Electron test process without Chromium sandboxing in this container. Production app settings leave sandbox and context isolation enabled.
- Manual checks still needed on Windows include signature and OS policy behavior, multi-DPI external windows, native picker UX, downloads, actual microphones, OS voices, secure credential storage and live providers. No subscription or user model was used for tests.

Upcoming work includes a PTY, detachable panels, multi-monitor state, file triggers, richer scheduling and retry policies, recoverable DOM bindings, opt-in semantic retrieval, wake-word support, complete event replay, diagnostics benchmarks and security review. Workflow roles currently dispatch bounded typed actions and optional model prompts. A general autonomous desktop operator is out of scope for this release.
