# Adding a built-in adapter

Adapters are compiled into the trusted application. Third-party code does not load dynamically.

1. Add a key in `shared/domain.ts` under `apps`. Its tuple holds display name, purpose, category and required permission. The registry derives the AppID union and Zod enumeration.
2. Add a Lucide icon to the typed map in `src/ui.tsx` and a component to the exhaustive tool map in `src/tools.tsx`. A component receives `space`, `panel` and `hide`. A native surface must respect hide during overlays and drag operations.
3. In `src/Library.tsx`, report platform availability. For additional persistent fields change the schema, migration and import sanitizer together. Never import a filesystem grant.
4. Privileged capabilities need an argument schema in `shared/bridge.ts`, a result type in Output and an implementation in the main-process service map. Keep the preload transport generic and constrained. Require trusted OS approval for impactful operations.
5. To expose a workflow action, extend the step schema, step labels, validator and executor. Only allow model-generated requests after a separate safety review. Add happy-path, permission-denial and malformed-input tests.

A minimal read-only panel using existing state can be written as follows.

```tsx
import type { Props } from './project'

export function OpenTasks({ space }: Props) {
  const pending = space.tasks.filter(task => !task.done)
  return <ul>{pending.map(task => <li key={task.id}>{task.text}</li>)}</ul>
}
```

For a real native operation see the Git adapter. The renderer sends the chosen folder token with `call('git', {token})`. Main resolves the token, invokes Git with fixed arguments and returns the status string or an error. Site content must never be promoted to a shell command.
