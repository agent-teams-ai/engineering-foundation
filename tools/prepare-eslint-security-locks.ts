import { assertExplicitSourceGitAuthority } from "./profile-root.mts";
import { resolveQualificationExecutables } from "./executable-policy.mts";
import { refreshVersionLocks } from "./release-profile.mts";
import { assertBunRootProjection, repositoryRoot } from "./runtime-policy.mts";

if (process.argv.length !== 2) {
  throw new Error("ESLint security lock preparation accepts no arguments.");
}
const authority = await assertExplicitSourceGitAuthority(repositoryRoot);
const runtime = await resolveQualificationExecutables("bun");
if (runtime.bun === undefined) {
  throw new Error("ESLint security lock preparation requires the admitted Bun runtime.");
}
await assertBunRootProjection(authority.sourceRoot);
const locks = await refreshVersionLocks({
  sourceRoot: authority.sourceRoot,
  sourceSha: authority.sourceCommit,
  node: runtime.node,
  bun: runtime.bun,
});
process.stdout.write(
  JSON.stringify({ sourceCommit: authority.sourceCommit, ...locks }) + "\n",
);
