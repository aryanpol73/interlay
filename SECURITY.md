# Security policy

Interlay is an early local-first desktop release. It has not had an independent security audit.

## Report a problem

Use private vulnerability reporting under the repository's Security tab when available. If unavailable, open a minimal issue asking the maintainer for a private channel. Keep sensitive details, tokens, terminal logs and user documents out of public reports.

## Boundaries

- Only the bundled main frame can invoke the typed service bridge. Remote pages have no preload, Node access or granted device permissions. Unsupported navigation and popups are blocked. Use the system browser for incompatible sites.
- Choosing a project grants persistent read access. Revoke in Settings. File writes require a native dialog, a matching previous hash and a regular unlinked file. Path checks reject traversal and symlinks. The selected directory must be trusted. Do not edit inside a folder controlled by a hostile concurrent process.
- Commands start in the selected folder with all permissions and environment variables of the current account. They can modify files elsewhere or make network requests. Read the full command and path. Never approve an unfamiliar command. Interactive input continues under the same grant.
- Model proposals are limited to opening an adapter, adding a task or appending a note after review. Model text cannot construct a command step. Project commands from people or saved workflows always require a separate native approval.
- OpenAI calls require explicit native approval. The API key uses Electron safeStorage and is never included in a prompt, history or export. A plaintext Linux key backend is rejected. System speech services can be online. Local Ollama and Whisper require trusted services bound to loopback.
- Stored workspaces, URLs, notes, tasks, commands, workflow results and chat are local plaintext. Common credential patterns are redacted on assistant and log paths, but free text is not safe for secrets. Terminal scrollback is memory-only. Exports may include private information. Review before sharing.

## Removal and interruption

Clear chat in Assistant, remove activity and completed missions in Activity, delete workspaces and their browser data on the hub and remove saved automations in Automations. Delete the API key and revoke folders in Settings. A complete profile wipe also requires closing the app and removing its Electron user data directory, including browser partitions, or clearing site data in the browser edition. Back up wanted data first.

Stop all cancels queued missions and disables scheduled runs. It requests termination of active processes. External effects cannot be rolled back. Check the project and running processes after interruption before retrying a step. Portable packages are unsigned.
