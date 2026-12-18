# Architecture

```mermaid
flowchart TD
  Hub[React workspace and panels] --> State[Immutable workspace store]
  Speech[Microphone and transcript review] --> Assistant[Assistant]
  Assistant --> Plan[Validated plans]
  Studio[Visual workflow editor] --> Plan
  Plan --> Jobs[Dependency scheduler and checkpoints]
  Jobs --> State
  Jobs --> Registry[Built-in adapters]
  Hub --> Registry
  Registry --> Bridge[Context-isolated preload]
  State --> Bridge
  Bridge --> Guard[Main-frame and schema checks]
  Guard --> SQLite[(Local SQLite)]
  Guard --> Model[Local Ollama or approved cloud request]
  Guard --> OS[Folder grants and command approval]
  Guard --> Web[Workspace-specific WebContentsView]
  Web --> Network[HTTP or HTTPS]
```

## Ownership

- **shared/domain.ts** defines serializable workspace, panel, flow and mission schemas. Every split owns a direction, fraction and two children. Leaves hold tabs with a selected panel. A move removes the source, collapses empty splits and reinserts into the target tree.
- **src/store.ts** publishes immutable snapshots through React's external store subscription. Changes coalesce over 160 ms. The renderer requests a final flush on desktop close. A dirty editor draft remains in process memory until explicitly saved.
- **desktop/main.ts** accepts requests only from the trusted main frame at the bundled URL. **shared/bridge.ts** validates arguments. The isolated preload exposes a typed request function and a restricted event subscription. The app has no command HTTP server.
- **desktop/local.ts** manages SQLite schema version 1. The migration is transactional. The workspace document and revocations for formerly linked folders are committed together using WAL with full synchronization. Folder capabilities map random tokens to canonical paths. API keys use a separate OS-encrypted value. The database is local and otherwise unencrypted.
- **desktop/browser.ts** mounts sandboxed native web views with no privileged preload. Each workspace gets a persistent partition. Hide views for host dialogs and drag operations. External pages cannot grant themselves browser permissions. Page inspection collects a bounded list of accessible labels, roles and IDs. No generated code from page content is executed.
- **src/project.tsx** and **src/tools.tsx** implement the adapter screens. Browser mode uses feature detection and local storage. It never bridges to an OS shell over the network.

## Execution and recovery

The scheduler lives in the trusted renderer. A mission owns a validated copy of up to 32 steps. One trigger and explicit predecessor lists define a DAG. Ready actions dispatch up to three at a time per mission, eight in total. The main process enforces command approvals, a separate process limit, a four-request model limit and provider timeouts. Each model call is bounded to 1,300 generated tokens. Commands have an eight-hour stop timer. There is one terminal process per workspace.

A running checkpoint is flushed before dispatch. Local edits and their result transitions happen in the same renderer turn. Successful actions supply text to dependents through `{{input}}`. Shell strings cannot contain this placeholder. Gates hold dependents until reviewed. A skipped or failed predecessor prevents downstream normal actions. Error handlers can use failed outputs. Stopping a mission aborts pending work and requests process termination. Pausing the queue allows already-running work to finish.

On restart, unfinished missions become interrupted. Retry keeps completed steps and requeues incomplete results, with a five-attempt ceiling per step. External effects may outlive their checkpoint. A retry always requires human review and privileged actions repeat their own native checks. The history slider reconstructs the latest recorded status at each step timestamp, without calling tools. This is a snapshot history, not an event-sourced forensic log.

## Distribution

Vite produces relative assets for the packaged app. The workspace, PDF viewer and graph editor load on demand. Esbuild emits a CommonJS main process and sandbox-compatible preload. The packaging script verifies the official Electron x64 ZIP, adds icon and version resources and copies a small set of compiled files into the application folder. Source checkouts, local profiles and credentials are excluded.
