// The check host owns the input it needs; composition chooses YAML and schema adapters.
export interface FoundationConfigInput {
  readonly loadStrictYamlFile: (
    consumerRoot: string,
    repositoryPath: string,
    phase: string,
    signal?: AbortSignal,
  ) => Promise<unknown>;
  readonly assertSchema: (
    schemaId:
      | "foundation-config/v1"
      | "foundation-config/v2"
      | "foundation-config/v3"
      | "foundation-config/v4",
    input: unknown,
    phase: string,
  ) => Promise<void>;
}
