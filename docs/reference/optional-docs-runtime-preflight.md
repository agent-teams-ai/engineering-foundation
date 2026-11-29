# Documentation procedure preflight (pilot)

This is a **read-only, documentation-origin test of the external Doc Detective adapter**, not a replacement for existing Docs Protocol installed CLI/MCP tests.

On a disposable CI host running Node 26, first verify that Node can start:

<!-- test {"testId":"docs-runtime-preflight","detectSteps":false,"runOn":[{"platforms":["linux"]}]} -->

```bash
node --version
```

<!-- step {"description":"Run the documented runtime preflight on the isolated CI host","runShell":"node --version"} -->

Then verify that the canonical portable Docs Protocol guide is present before consulting its exact-version instructions:

```bash
test -r docs/reference/open-source-docs-protocol.md
```

<!-- step {"description":"Require the source installation guide before continuing","runShell":"test -r docs/reference/open-source-docs-protocol.md"} -->

<!-- test end -->

This example intentionally never installs a product package, runs a user-supplied command, modifies source files or claims that the full installation guide was retested. Its primary assertion is that Doc Detective extracts **two** steps from this exact Markdown source and can execute them. More substantial documented procedures require their own reviewed fixtures and explicit admission.
