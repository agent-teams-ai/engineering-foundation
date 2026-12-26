export type { ConsumerIntegrationExecutionV1 } from "./application/model/consumer-integration-execution.js";
export type {
  ConsumerIntegrationAssetPlan,
  ConsumerIntegrationAssetState,
  ConsumerIntegrationDesiredState,
  ConsumerIntegrationDesiredStateV1,
  ConsumerIntegrationDesiredStateV3,
  ConsumerIntegrationDigest,
  ConsumerIntegrationFileObservation,
  ConsumerIntegrationIssue,
  ConsumerIntegrationPlanV1,
  ConsumerIntegrationSnapshot,
  ConsumerQualificationAuthorityV3,
  ConsumerUpgradeAuthorityV1,
  ConsumerUpgradeAuthorityV2,
  ConsumerUpgradeAuthorityV3,
  QualifiedDocsCohortBindingV1,
  QualifiedDocsCohortBindingV2,
  QualifiedDocsCohortV1,
  QualifiedDocsCohortV2,
  QualifiedDocsPackageCoordinateV2,
  ManagedSuccessorProfile,
} from "./domain/model.js";
export type { ConsumerUpgradeExecutionV1 } from "./application/model/consumer-upgrade-execution.js";
export {
  BOOTSTRAP_KNOWN_PRIOR_CALLER_WORKFLOWS,
  CANONICAL_DOCS_SKILL,
  MANAGED_ROUTE_BEGIN,
  MANAGED_ROUTE_END,
  canonicalCallerWorkflow,
  canonicalConsumerIntegrationJson,
  canonicalDocsScripts,
  canonicalDocsScriptsDigest,
  canonicalManagedPortableProfileV4,
  canonicalManagedRoute,
  canonicalManagedState,
  describeCanonicalConsumerAssets,
  digestBytes,
} from "./application/policies/consumer-integration-assets.js";
export type {
  CanonicalManagedAssetDigests,
  ConsumerAssetCatalogV1,
  CurrentSourceExecutorV1,
  KnownPriorCohortCatalogEntryV1,
  KnownPriorCohortCatalogEntryV2,
} from "./application/policies/consumer-integration-assets.js";
export {
  assertConsumerIntegrationDesiredStateV3,
  assertManagedSuccessorProfileV4,
  assertPlainBoundedJson,
  assertQualifiedDocsCohortBindingV1,
  assertQualifiedDocsCohortBindingV2,
} from "./application/policies/consumer-integration-desired-state.js";
export {
  QUALIFIED_DOCS_COHORT_V2_EDGES,
  QUALIFIED_DOCS_COHORT_V2_PACKAGES,
  qualifiedDocsCohortV2DirectPackageEntries,
  qualifiedDocsCohortV2PackageEntries,
} from "./application/policies/qualified-docs-cohort-v2.js";
export type {
  ConsumerAssetCatalogReader,
  ConsumerIntegrationInputReader,
  ConsumerIntegrationTransactionPort,
} from "./application/ports/consumer-integration-lifecycle.js";
export type {
  AgentsRoutePlanV1,
  AgentsRoutePlannerV1,
  ConsumerIntegrationPlanningPorts,
  PnpmManifestPlanV1,
  PnpmManifestPlanner,
} from "./application/ports/consumer-integration-planners.js";
export type {
  ConsumerUpgradeAuthorityReader,
  ConsumerUpgradeManagedPreimagesV2,
} from "./application/ports/consumer-upgrade.js";
export { createConsumerIntegrationPlanner } from "./application/use-cases/create-consumer-integration-planner.js";
export { createConsumerIntegrationUseCases } from "./application/use-cases/run-consumer-integration.js";
export { createConsumerUpgradeUseCase } from "./application/use-cases/upgrade-consumer-integration.js";
export type { ManagedConsumerOperations } from "./application/ports/managed-consumer-operations.js";
export type {
  ConsumerFinalizationOptions,
  ConsumerRestorationExecution,
  ConsumerRestorationOptions,
  ConsumerRestorationProof,
  ConsumerRestorationPreparation,
  ConsumerRestorationIntent,
  RestorableConsumerUpgradeExecution,
} from "./application/model/consumer-restoration.js";
export type {
  ConsumerRestorationAuthorityReader,
  ManagedRestorationAuthorityReader,
  ConsumerRestorationRecorder,
} from "./application/ports/consumer-restoration.js";
export {
  assertFullyReplacedReceipt,
  assertRestorationIdentities,
  assertObservedRestorationReceipt,
  exactRestorationKeys,
  inverseRestorationPlan,
  inverseManagedGenerationPlan,
  MAXIMUM_RESTORATION_PROOF_BYTES,
  parseConsumerRestorationPreparation,
  parseConsumerRestorationProof,
  requireRestoration,
  restorationJson,
} from "./application/policies/consumer-restoration-proof.js";
export { assertConsumerIntegrationDesiredStateV1 } from "./application/policies/consumer-integration-desired-state.js";

export {
  bindUnselectedCohortV3,
  validateCohortV3Binding,
} from "./application/policies/qualified-docs-cohort-v3.js";
export type { UnselectedCohortV3 } from "./domain/model.js";
export {
  admitsManagedNode,
  admitsManagedPnpm,
  CURRENT_MANAGED_RUNTIME,
  pinnedPnpmVersion,
  selectManagedPnpm,
} from "./domain/managed-runtime-coordinates.js";
export type { PackedManagedRuntimePolicy } from "./application/policies/qualified-docs-cohort-v3.js";
export { projectManagedSuccessorState } from "./application/policies/managed-successor-state.js";
export type { ManagedSuccessorAssetDigests } from "./application/policies/managed-successor-state.js";

export type {
  HistoricalConsumerRestorationOptions,
  HistoricalConsumerFinalizationOptions,
} from "./application/model/consumer-restoration.js";

export type {
  ManagedCommittedRestorationOptions,
  ManagedCurrentRestorationSelection,
  ManagedGenerationFinalizationOptions,
  ManagedGenerationPreparation,
  ManagedGenerationRestorationOptions,
} from "./application/model/consumer-managed-restoration.js";
