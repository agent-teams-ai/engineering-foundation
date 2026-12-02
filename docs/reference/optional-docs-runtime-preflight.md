# Documentation procedure preflight (pilot)

This is an optional **read-only, documentation-origin check** of the external Doc Detective adapter. It is not a replacement for Docs Protocol product E2E or for the published quickstart regression.

An isolated CI host must have Node 26 available before executing any of the documented setup operations:

<!-- test {"testId":"docs-runtime-preflight","detectSteps":false,"runOn":[{"platforms":["linux"]}]} -->

<!-- step {"description":"Check that the documented Node major is 26","runShell":"node -e \"if (process.versions.node.split('.')[0] !== '26') process.exit(1)\""} -->

The official portable Docs Protocol installation guide must exist before agents follow its instructions:

<!-- step {"description":"Require the original installation guide","runShell":"test -r docs/reference/open-source-docs-protocol.md"} -->

<!-- test end -->

**The two annotated commands are the sole executable source.** Do not write them again in a second test specification. Explicit comment steps run through Doc Detective's shell-only path without installing a browser. They exercise only this small process-verification fixture, not the real documented installation flow, which already has its own document-derived E2E.
