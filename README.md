<div align="center">
  <img src="public/icon.png" alt="" width="80">
  <h1>Interlay</h1>
  <p>Put a browser, project files, a terminal and your notes in one restorable workspace.</p>
  <a href="#get-started">Get started</a> · <a href="#try-a-real-project">Walkthrough</a> · <a href="docs/ARCHITECTURE.md">Architecture</a> · <a href="docs/ADAPTERS.md">Adapter guide</a>
</div>

![Interlay workspace hub in Dusk](docs/images/hub.webp)

Interlay is an **early desktop preview** built with Electron, React and TypeScript. Layouts, tasks, notes and workflow history stay on the device. You can use it without an account, a model or a subscription. Windows x64 is the first packaging target.

## Get started

### Windows portable build

The [build workflow](https://github.com/aryanpol73/interlay/actions/workflows/verify.yml) produces an unsigned Windows x64 package. On a successful run, download the **Interlay-Windows-x64** artifact. Extract the artifact and the enclosed portable ZIP, keep the extracted folder intact, then open **Interlay.exe**. Check the archive against the accompanying SHA-256 file with `Get-FileHash`. If your device requires a signed build, use the source instructions in a permitted development environment.

### From source

Install Git and Node.js 24 with npm. Run these commands in a terminal.

```sh
git clone https://github.com/aryanpol73/interlay.git
cd interlay
npm ci
npm start
```

The first run downloads the matching Electron binary. Use **npm run dev** for the browser edition. It stores data in this browser's local storage. Native commands, the Git adapter, model connections and OS window controls require the desktop app. Browser folder access depends on the File System Access API and must be granted again after reload. Sites may refuse embedded frames.

## Try a real project

1. From the hub, type **Create a development workspace called Lab** and press Enter. The same command works from a reviewed voice transcript.
2. Choose a trusted project folder in Files. Open a text file to switch to its editor tab. Save requests permission to replace that file.
3. In Terminal, enter a command appropriate to that project, such as `npm run dev` for a project with that script. Verify the folder and full command in the native dialog. Commands run under your OS account and can access more than the selected folder.
4. Use the address bar in Browser to open the URL printed by your dev server. Drag a tab to the center of another panel to group it, or to an edge to split. Drag a divider or focus it and use arrow keys.
5. The terminal toolbar can send selected output to your configured model after review, save the command as an automation or stop the running command. The terminal streams stdout and stderr and accepts line input. Each command starts a fresh shell in the selected folder.
6. Open **Mission control** to review results. Quit and reopen Interlay to restore the layout. An interrupted run waits for your decision. Review side effects before retrying.
7. In **Automations**, edit your saved steps and choose **Run**. Each project command asks for permission again.

![Development layout in the browser edition](docs/images/desk.webp)

## Workspace tools

| Area | What you can do |
| --- | --- |
| Hub | Choose Dusk or Daylight, use quick launch, create layouts, pin, duplicate, rename, import and export workspaces. First run creates three editable layouts with empty documents. |
| Panels | Nest horizontal and vertical splits, group tabs, focus, tile, go full screen or switch workspaces. Desktop browser pages use separate sessions per workspace. |
| Local tools | Explore a folder, edit text, preview Markdown, read PDFs, inspect Git status, track tasks and calendar dates, calculate and check system metrics. |
| Widgets | Compose a board from task controls, progress, notes, an app launcher, a clock, memory, files, search and local audio. |
| Assistant | Use offline commands, review optional model plans and inspect questions and answers. |
| Automations | Build acyclic graphs with actions, delays, approval gates, conditions, transforms, bounded text repetition, notifications, error handlers and model calls. Import and export JSON, step through actions or repeat on a timer while the app is open. |
| Mission control | Follow dependencies, model tokens when reported and actual results. Pause dispatch, cancel a step, retry unfinished work or inspect recorded step timestamps without running actions. |
| Windows | Discover external windows, request focus, move to either half of the primary display or choose an executable to open. Windows-specific behavior needs validation on your system. |

Import the [reading session](examples/reading.json) to open three independent tools in parallel, or the [project launch](examples/project.json) for a gated development command. Select a target workspace, review the steps, then save.

![Automation editor](docs/images/studio.webp)

## Assistant and speech

- **Offline commands** include “Open my development workspace”, “Open notes beside the browser”, “Move the browser to the left”, “Add a task Review the proposal” and “What are my agents doing?” The parser handles a limited vocabulary.
- **Ollama** runs on the same computer. Install [Ollama](https://ollama.com/), start its service and pull a model, for example `ollama pull llama3.2`. Choose Ollama in Settings and enter the exact model tag from `ollama list`. The app calls the local chat endpoint on port 11434.
- **OpenAI** is optional and may cost money. Enter a compatible Chat Completions model name and save a user key in Settings. Interlay requires OS-backed encryption and shows a native review before sending each cloud request. Remove the key in Settings.
- **Analysis missions** start with “Analyze”, “Investigate” or “Compare” when a model is configured. A planner and critic work independently. A reviewer combines both reports, then asks before appending to Notes. This uses the selected model's knowledge and the supplied text. It does not search the web.
- **Voice** uses the microphone button. Start listening, stop, review the transcript and press Send. System recognition depends on platform support and may contact a speech provider. For local transcription, start a [whisper.cpp](https://github.com/ggml-org/whisper.cpp) server on loopback port 8080 with a compatible model and select Whisper in Settings. Recordings are limited to 60 seconds. The local server must accept WAV at `/inference`. Voice playback uses installed speech synthesis voices.

## Shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl or Cmd + K | Open command palette. K can be changed to J or P in Settings. |
| Ctrl or Cmd + Shift + K | Desktop-wide palette if the OS allows registration. Follows your chosen key. |
| Ctrl or Cmd + Shift + N / A / M | New workspace, add app or voice dialog |
| Alt + Home / Alt + 1–9 | Hub or workspace by position |
| Escape | Close a dialog or exit panel focus |
| Ctrl + S in editor | Request a file save |

![Interlay in Daylight](docs/images/day.webp)

## Build and verify

Use a clean checkout with the committed lockfile. Node 24 is recommended. The ZIP builder verifies Electron's runtime hash, applies the Interlay icon and includes the compiled app and third-party notices. Builds use the same pinned dependencies but ZIP timestamps can differ.

```sh
npm ci
npm run build
npm test
npx playwright install chromium
npm run test:ui
npm run test:desktop
npm run package
```

Linux headless CI uses `xvfb-run -a npm run test:desktop`. Browser tests accept an installed Chromium via the `CHROMIUM_PATH` environment variable. Desktop tests use a temporary profile under `out/tests`, an actual project and process, local HTTP fixtures and simulated native dialog choices. They skip the model fixture if port 11434 is occupied. The Windows ZIP and checksum are written to `out/`.

## Scope and safety

This is a development release. Back up important files and use trusted folders. Exports contain user content. Do not enter credentials into notes, prompts, URLs, command lines or workflow fields. See the [security policy](SECURITY.md) for trust boundaries, retained data and limitations.

Independent floating panels, multi-monitor restoration, a full PTY, always-listening wake words, filesystem event triggers, arbitrary third-party UI bindings and semantic indexing remain on the [roadmap](docs/PROGRESS.md). See [architecture](docs/ARCHITECTURE.md), [contributing](CONTRIBUTING.md) and [changes](CHANGELOG.md).

The source is licensed under [MIT](LICENSE). The scenic artwork was generated for Interlay. The typefaces are Inter and Manrope. Icons use Lucide and custom SVG and CSS artwork.
