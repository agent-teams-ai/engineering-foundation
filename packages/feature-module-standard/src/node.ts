export { checkFeatureModuleOnDisk } from "./features/node-runner/composition/check-feature-module-on-disk.js";
export {
  checkConsumerFeatureProfile,
  readFeatureProfile,
  type ConsumerFeatureProfileCheck,
  type FeatureProfileCoverageCheck,
  type FeatureProfileCoverageIssue,
} from "./features/consumer-profile/composition/read-feature-profile.js";
export type {
  FeatureProfile,
  FeatureProfileModule,
} from "./features/consumer-profile/application/decode-feature-profile.js";
export {
  ERROR_CODES,
  WARNING_CODES,
  formatNodeReport,
} from "./features/node-runner/application/run-feature-module-check.js";
export type {
  BudgetMeasurement,
  BudgetThreshold,
  BudgetWarning,
  DeclaredStructure,
  Diagnostic,
  DiagnosticCode,
  DirectoryStructure,
  FeatureMetric,
  FeatureNode,
  GraphEdge,
  GraphRuntimeReference,
  GraphUnresolved,
  LayerRole,
  NodeCheckConfig,
  NodeReport,
  ObservedGraph,
  Republication,
  RepublishedSurface,
  RoleRoot,
  Severity,
  SurfaceMap,
  UseEdge,
} from "./features/node-runner/application/run-feature-module-check.js";
