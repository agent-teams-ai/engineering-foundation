import {
  FEATURE_CONTAINER,
  diagnostic,
  isPortablePath,
  isWithin,
} from "../../feature-model/domain/model.js";
import type {
  Diagnostic,
  FeatureModuleInput,
  FeatureNode,
  LayerRole,
  RoleRoot,
} from "../../feature-model/domain/model.js";

export type FeatureTree = Readonly<{
  nodes: readonly FeatureNode[];
  node: (id: string) => FeatureNode | undefined;
  /** The deepest feature whose root contains the path. */
  ownerOf: (path: string) => FeatureNode | undefined;
  /** The role directory a path sits in, directly below its owning feature root. */
  roleOf: (path: string) => LayerRole | undefined;
  /** The deepest feature whose test root contains the path. */
  testOwnerOf: (path: string) => FeatureNode | undefined;
}>;

const segments = (path: string): string[] => path.split("/");
const lastSegment = (path: string): string => segments(path).at(-1) ?? path;

const dirname = (path: string): string => segments(path).slice(0, -1).join("/");

function placement(
  root: string,
  parent: string | undefined,
  featuresRoots: readonly string[] | undefined,
): boolean {
  if (parent !== undefined) {
    return dirname(root) === `${parent}/${FEATURE_CONTAINER}`;
  }
  return featuresRoots === undefined || featuresRoots.includes(dirname(root));
}

function buildNodes(input: FeatureModuleInput, problems: Diagnostic[]): FeatureNode[] {
  const declared = input.featureRoots;
  const roots = [...new Set(declared)].toSorted(
    (a, b) => segments(a).length - segments(b).length || (a < b ? -1 : 1),
  );
  for (const root of roots.filter(
    (candidate) => declared.indexOf(candidate) !== declared.lastIndexOf(candidate),
  )) {
    problems.push(
      diagnostic("feature-duplicate", `${root}: a feature root is declared more than once.`, {
        path: root,
      }),
    );
  }
  const nodes: FeatureNode[] = [];
  for (const root of roots) {
    const parentRoot = nodes.filter((node) => root.startsWith(`${node.root}/`)).at(-1);
    if (!placement(root, parentRoot?.root, input.featuresRoots)) {
      problems.push(
        diagnostic(
          "feature-root-placement",
          parentRoot === undefined
            ? `${root}: a feature root must sit directly in ${(input.featuresRoots ?? []).join(" or ")}.`
            : `${root}: a sub-feature root must be ${parentRoot.root}/${FEATURE_CONTAINER}/<name>.`,
          { path: root },
        ),
      );
    }
    const name = lastSegment(root);
    const id = parentRoot === undefined ? name : `${parentRoot.id}/${name}`;
    if (nodes.some((node) => node.id === id)) {
      problems.push(
        diagnostic("feature-duplicate", `${root}: the feature name ${id} is used twice.`, {
          path: root,
        }),
      );
      continue;
    }
    nodes.push({
      id,
      name,
      root,
      ...(parentRoot === undefined ? {} : { parent: parentRoot.id }),
      depth: (parentRoot?.depth ?? 0) + 1,
    });
  }
  return nodes;
}

type Entry = Readonly<{ name: string; directory: boolean }>;

// Index direct entries once. Walking all source paths again for each nested
// feature makes source layout validation quadratic in the size of a module.
// Keep the original discovery order and the same directory-vs-file merge rule.
function indexEntries(
  paths: readonly string[],
  emptyDirectories: readonly string[],
): (directory: string) => Entry[] {
  const indexed = new Map<string, Map<string, boolean>>();
  function add(path: string, finalDirectory: boolean): void {
    const parts = segments(path);
    for (let index = 1; index < parts.length; index += 1) {
      const parent = parts.slice(0, index).join("/");
      const name = parts[index];
      if (name === undefined) {
        continue;
      }
      let entries = indexed.get(parent);
      if (entries === undefined) {
        entries = new Map<string, boolean>();
        indexed.set(parent, entries);
      }
      const isDirectory = index < parts.length - 1 || finalDirectory;
      entries.set(name, isDirectory || entries.get(name) === true);
    }
  }
  for (const path of paths) {
    add(path, false);
  }
  for (const path of emptyDirectories) {
    add(path, true);
  }
  return (directory) => {
    const entries = indexed.get(directory);
    if (entries === undefined) {
      return [];
    }
    const result: Entry[] = [];
    for (const [name, isDirectory] of entries) {
      result.push({ name, directory: isDirectory });
    }
    return result;
  };
}

function checkContainer(
  container: string,
  nodes: readonly FeatureNode[],
  entries: readonly Entry[],
  problems: Diagnostic[],
  options: Readonly<{ top: boolean }>,
): void {
  for (const entry of entries) {
    const path = `${container}/${entry.name}`;
    if (!entry.directory) {
      problems.push(
        diagnostic(
          "container-file",
          `${path}: the features container holds only feature directories.`,
          { path },
        ),
      );
    } else if (!nodes.some((node) => node.root === path)) {
      problems.push(
        diagnostic(
          "feature-undeclared",
          `${path}: a directory of the features container is not a declared feature.`,
          { path },
        ),
      );
    }
  }
  if (!options.top && !nodes.some((node) => node.root.startsWith(`${container}/`))) {
    problems.push(
      diagnostic(
        "container-empty",
        `${container}: the container exists only when it holds a sub-feature.`,
        { path: container },
      ),
    );
  }
}

function checkEntries(
  node: FeatureNode,
  entries: readonly Entry[],
  input: FeatureModuleInput,
  nested: boolean,
  problems: Diagnostic[],
): void {
  for (const { name, directory } of entries) {
    const path = `${node.root}/${name}`;
    const covered = input.roleRoots.some(
      ({ root }) => isWithin(path, root) || isWithin(root, path),
    );
    const mapped =
      covered ||
      (directory ? nested && name === FEATURE_CONTAINER : (input.mappedFiles ?? []).includes(name));
    if (nested && !mapped) {
      problems.push(
        diagnostic(
          "entry-unmapped",
          `${node.root}/${name}: not mapped to a role, the sub-feature container or a mapped file.`,
          { path: `${node.root}/${name}` },
        ),
      );
    }
  }
}

function nearestRoot<T>(path: string, byRoot: ReadonlyMap<string, T>): T | undefined {
  // Walk literal segment boundaries: normalization would change ownership of
  // invalid paths, which are still reported by the ordinary path diagnostics.
  let candidate = path;
  for (;;) {
    const found = byRoot.get(candidate);
    if (found !== undefined) {
      return found;
    }
    const slash = candidate.lastIndexOf("/");
    if (slash < 0) {
      return undefined;
    }
    candidate = candidate.slice(0, slash);
  }
}

// Test root of `a/b` is `<testFeaturesRoot>/a/features/b`; walk the mirrored path down.
function testOwner(
  path: string,
  testRoot: string,
  byId: ReadonlyMap<string, FeatureNode>,
  nested: boolean,
): Readonly<{
  owner?: FeatureNode;
  rest: readonly string[];
  unowned?: string;
}> {
  const parts = segments(path.slice(testRoot.length + 1));
  const first = parts[0] === undefined || parts.length < 2 ? undefined : byId.get(parts[0]);
  if (first === undefined) {
    return {
      rest: parts,
      unowned:
        "a test sits directly in the test features root or in a directory that is no feature",
    };
  }
  if (!nested) {
    return { owner: first, rest: parts.slice(1) };
  }
  let owner = first;
  let index = 1;
  while (parts[index] === FEATURE_CONTAINER && index + 2 < parts.length) {
    const child = byId.get(`${owner.id}/${parts[index + 1] ?? ""}`);
    if (child === undefined) {
      return {
        owner,
        rest: parts.slice(index),
        unowned: `${parts[index + 1] ?? ""} is no sub-feature of ${owner.id}`,
      };
    }
    owner = child;
    index += 2;
  }
  return { owner, rest: parts.slice(index) };
}

export type FeatureTreeAnalysis = Readonly<{
  tree: FeatureTree;
  diagnostics: readonly Diagnostic[];
  testsOwned: ReadonlyMap<string, number>;
}>;

function checkTests(
  input: FeatureModuleInput,
  byId: ReadonlyMap<string, FeatureNode>,
  ownerOf: FeatureTree["ownerOf"],
  nested: boolean,
  problems: Diagnostic[],
): Map<string, number> {
  const testsOwned = new Map<string, number>();
  const testRoot = input.testFeaturesRoot;
  const portable = (input.testFiles ?? []).filter((file) => isPortablePath(file));
  const inRoot = portable.filter(
    (file) => testRoot !== undefined && file.startsWith(`${testRoot}/`),
  );
  // A test colocated with its source belongs to the deepest feature whose source root contains it.
  const inRootSet = new Set(inRoot);
  for (const file of portable.filter((candidate) => !inRootSet.has(candidate))) {
    const owner = ownerOf(file);
    if (owner !== undefined) {
      testsOwned.set(owner.id, (testsOwned.get(owner.id) ?? 0) + 1);
    }
  }
  for (const path of inRoot) {
    const { owner, rest, unowned } = testOwner(path, testRoot ?? "", byId, nested);
    if (unowned !== undefined) {
      problems.push(diagnostic("test-unowned", `${path}: ${unowned}.`, { path }));
    }
    if (owner === undefined) {
      continue;
    }
    testsOwned.set(owner.id, (testsOwned.get(owner.id) ?? 0) + 1);
    const home = rest.length > 1 ? rest[0] : undefined;
    if (
      home !== undefined &&
      nested &&
      home !== FEATURE_CONTAINER &&
      byId.has(`${owner.id}/${home}`)
    ) {
      problems.push(
        diagnostic(
          "test-misplaced",
          `${path}: tests of ${owner.id}/${home} live in ${FEATURE_CONTAINER}/${home}/ of the mirrored test root.`,
          { path },
        ),
      );
    }
  }
  return testsOwned;
}

function checkDirectories(
  input: FeatureModuleInput,
  nodes: readonly FeatureNode[],
  files: readonly string[],
  nested: boolean,
  problems: Diagnostic[],
): void {
  const emptyDirectories = (input.emptyDirectories ?? []).filter((path) => isPortablePath(path));
  const entriesOf = indexEntries(files, emptyDirectories);
  for (const featuresRoot of input.featuresRoots ?? []) {
    checkContainer(featuresRoot, nodes, entriesOf(featuresRoot), problems, { top: true });
  }
  for (const node of nodes) {
    const entries = entriesOf(node.root);
    checkEntries(node, entries, input, nested, problems);
    const container = `${node.root}/${FEATURE_CONTAINER}`;
    const containerEntries = entriesOf(container);
    if (
      nested &&
      (containerEntries.length > 0 || entries.some((entry) => entry.name === FEATURE_CONTAINER))
    ) {
      checkContainer(container, nodes, containerEntries, problems, { top: false });
    }
  }
}

/** Tree rules: placement, container, entries, deepest ownership and mirrored test roots. */
export function analyzeFeatureTree(input: FeatureModuleInput): FeatureTreeAnalysis {
  const problems: Diagnostic[] = [];
  const files = input.files.filter((path) => isPortablePath(path));
  const surfaces = Object.values(input.surfaces ?? {}).flat();
  const declared = [
    ...(input.featuresRoots ?? []),
    ...(input.testFeaturesRoot === undefined ? [] : [input.testFeaturesRoot]),
    ...input.featureRoots,
    ...input.roleRoots.map(({ root }) => root),
  ];
  for (const path of [
    ...declared,
    ...surfaces,
    ...input.files,
    ...(input.emptyDirectories ?? []),
    ...(input.testFiles ?? []),
  ]) {
    if (!isPortablePath(path)) {
      problems.push(
        diagnostic("invalid-path", `${path}: not a repository-relative path with / separators.`, {
          path,
        }),
      );
    }
  }
  const nodes = buildNodes(input, problems);
  const nested = nodes.some((node) => node.parent !== undefined);
  checkDirectories(input, nodes, files, nested, problems);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const byRoot = new Map(nodes.map((node) => [node.root, node]));
  const roleByRoot = new Map<string, RoleRoot>();
  for (const mapping of input.roleRoots) {
    // Equal-root mappings previously retained declaration order after sorting.
    if (!roleByRoot.has(mapping.root)) {
      roleByRoot.set(mapping.root, mapping);
    }
  }
  const ownerOf: FeatureTree["ownerOf"] = (path) => nearestRoot(path, byRoot);
  const testsOwned = checkTests(input, byId, ownerOf, nested, problems);
  const testRoot = input.testFeaturesRoot;
  const ordered = nodes.toSorted((a, b) => (a.root < b.root ? -1 : 1));
  const tree: FeatureTree = {
    nodes: ordered,
    node: (id) => byId.get(id),
    ownerOf,
    roleOf: (path) => {
      const owner = ownerOf(path);
      const mapped = nearestRoot(path, roleByRoot);
      return owner !== undefined && mapped !== undefined && isWithin(mapped.root, owner.root)
        ? mapped.role
        : undefined;
    },
    testOwnerOf: (path) =>
      testRoot === undefined || !path.startsWith(`${testRoot}/`)
        ? undefined
        : testOwner(path, testRoot, byId, nested).owner,
  };
  return { tree, diagnostics: problems, testsOwned };
}
