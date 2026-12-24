# Live configuration

Import `Shell` and its stylesheet ([shell guide](SHELL.md)), `RevisionEditor` and types from `@sylphx/solid-web/admin`, and `@sylphx/solid-web/admin.css`. Mount the editor **inside** a Shell, after authentication. Use a single `RevisionSource<T>` object per session + scope + setting; replace it on any scope or identity change, never mutate in place. Its methods run only in the browser. The service remains the authority for authentication, permissions, validation, audit, hot reload and atomic writes.

```tsx
<RevisionEditor source={source} title="Limits" onDenied={lock}
  fields={edit => <label>Limit<input type="number" required min="0" value={edit.value.limit}
    onInput={e => edit.update({limit:e.currentTarget.valueAsNumber})}/></label>}
  diff={(a,b) => a.limit === b.limit ? [] : [{field:'Limit', before:a.limit, after:b.limit}]}
  validate={next => Number.isSafeInteger(next.limit) && next.limit >= 0 ? undefined : 'Enter a whole number.'}
  requireReason />
```

- `read()` returns `{revision:string, value:T, hash?:string}`. Provide a server-issued ruleset hash and `liveHash` from the same feed to detect drift. `fields` must always read `edit.value` reactively and replace rather than mutate the draft. Label every input and give non-submit buttons `type="button"`.
- `history(active, cursor?)` returns `{entries: AuditEntry<T>[], next?:string}`. Include `revision`, `actor` and optional `time`, `detail`, `changes` (before/after rows) and `restore:{value:T}` only for restorable entries. Use unique revisions for the same resource lifetime. The editor previews restoration against active before confirmation and keeps the original draft on cancel.
- `publish(active, draft, reason)` and optional `rollback(active, targetEntry, reason)` **must** compare the active revision or its etag server-side, returning the committed Snapshot. Never infer successful writes. Throw `{status:number}` for HTTP failures. 401/403 clears state and invokes `onDenied`; 409/412 and ambiguous failures require explicit reload. `validate` returns an accessible error or `undefined`; `requireReason` enforces a nonempty reason. `readOnly` disables all writes. The host owns session expiry and transport (bounded requests, no caching or redirects, no secrets in errors or rendered values).
