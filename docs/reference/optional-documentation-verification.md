# Optional documentation-procedure verification

Status: opt-in developer-tool pilot; **not** a published Docs Protocol capability, required CI check or automatic consumer installation.

Doc Detective v5.7.0 is an external **AGPL-3.0** CLI. Do not import its code into the Apache-2.0 portable Docs Protocol runtime. Do not attach executable hooks to `docs.config.yaml`, or add execution to `docs-protocol-mcp`. This integration is an **operator-owned adapter**, not a source of authority.

## Agent selection rules

| Change | Verification to use |
| --- | --- |
| Conceptual Markdown, ADR, architecture rationale | Existing `docs:check`, terminology, local links and current test suite; no Doc Detective |
| The official portable CLI quickstart | Existing `tests/public-docs-documented.test.ts` and installed npm/pnpm CLI/MCP E2E; **do not duplicate** |
| External links | Existing scheduled/manual Lychee check |
| New or changed **user-facing, executable procedure** not verified by an existing documentation-origin E2E (UI, HTTP/API, CLI sequence) | Add a small **inline test beside the actual Markdown steps** and run the reviewed Doc Detective document on an isolated CI runner |
| Documentation references an unsafe action, production endpoint, credential, live billing or mutation | No automatic execution; operator-reviewed disposable/synthetic fixture first |
| No stable test environment | Record `NOT_RUN` and why; do not claim PASS |

An agent modifying a procedure must find its nearest existing test first. Reuse the same source-identified procedure test if present. Never maintain a second copy of the tutorial commands. Only promote genuinely uncovered, actionable instruction sequences into the allowlist.

## Current opt-in entrypoint

The repository demonstration `docs/reference/optional-docs-runtime-preflight.md` contains a **tiny inline procedure-readiness test**. It proves the Doc Detective external process can identify and run an explicitly selected source document; it does **not** prove that all Docs Protocol tutorials work. The real portable quickstart is already tested elsewhere.

Run the [manual GitHub Actions workflow](../../.github/workflows/docs-procedure-pilot.yml) or apply the same process in a disposable environment with Node 26.12.1:

```bash
export CI=1 DOC_DETECTIVE_AUTOINSTALL=0 DOC_DETECTIVE_SKIP_AUTO_UPDATE=1
npm exec --yes --package=doc-detective@5.7.0 -- doc-detective \
  --no-auto-update --no-telemetry --config .github/doc-detective-pilot.json \
  --test "^docs-runtime-preflight$" \
  --input docs/reference/optional-docs-runtime-preflight.md --dry-run
npm exec --yes --package=doc-detective@5.7.0 -- doc-detective \
  --no-auto-update --no-telemetry --config .github/doc-detective-pilot.json \
  --test "^docs-runtime-preflight$" \
  --input docs/reference/optional-docs-runtime-preflight.md \
  --allow-unsafe --plain
```

The pilot places the two shell commands **only in Markdown step annotations** inside the exact allowlisted document, and sets `detectSteps: false` to prevent implicit discovery of prose or code fences. This is Doc Detective's native inline-test syntax, not a parallel E2E script. The dry-run parses the original annotations and verifies that the resolved plan has exactly one test with exactly those two `runShell` commands. It fails closed before execution if the documents or selectors diverge. The allowlisted shell commands are also pinned by the SHA-256 of the complete JSON-encoded original annotation list, including descriptions and action options; changing executable steps requires explicit reviewer approval and a corresponding digest update, not merely a PR label. The digest is a drift detector, not an authorization mechanism or an OS sandbox: an author able to change workflow code could also change the pin. Label-triggered execution is restricted to same-repository PRs on disposable runners; independent review is required before promotion.

`DOC_DETECTIVE_AUTOINSTALL=0` prevents eager runtime installation but does not forbid lazy browser installation. Consequently the CI also fails if a browser cache appears. Automatic `runCode` detection from Bash fences was actually tested and **rejected**: Doc Detective 5.7.0 lazily installed Chrome/ChromeDriver even though the commands themselves were shell-only. The explicit `runShell` route avoids that dependency.

Run only the selected markdown document, not a whole repository, on the isolated runner. An intentional broken-source test must fail. Do not copy the original CLI quickstart or introduce new product tests when existing doc-derived E2E already covers it.

The pilot action is triggered only by manual `workflow_dispatch` or an explicitly applied `docs:pilot` PR label. It uses an unprivileged GitHub-hosted Linux runner with `contents: read`, no forwarded GitHub auth, a single allowlisted Markdown file, pinned third-party version, disabled self-update and disabled browser auto-install. Its eight-minute timeout bounds resource use. If runtime assets are unexpectedly required, measure and review before extending the pilot.

## Promoting an actual consumer procedure

1. Identify a source file with an actionable instruction that current document-derived E2E does not already cover.
2. Provide an isolated, deterministic fixture and place the Doc Detective test beside the **original instructions**, not in a copied list.
3. Prove a correct run passes and a deliberate documentation error fails. A skipped test, empty plan, infra failure or skipped step is not PASS.
4. Request independent exact-head review of commands, security and licensing, then add that *specific file* to a consumer-owned allowlist. Do not expose arbitrary file selectors through MCP.
5. After proven behavior across environments, decide whether the **bounded allowlisted set** should become a default CI check. Never automatically enable new unreviewed commands or heavyweight browser installers.

No search-provider installation, crawler, model download, or background watcher is part of this capability.
