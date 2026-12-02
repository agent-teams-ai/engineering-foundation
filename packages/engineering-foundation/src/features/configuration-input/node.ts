// Static feature composition selects the shared source observation implementation.
import { containedFileObservation, readContainedRegularFile } from "../../source-inventory/node.js";
import { createStrictYamlFileLoader } from "./adapters/inbound/yaml/strict-yaml-file-loader.js";
import { createInstalledSchemaFileReader } from "./adapters/outbound/filesystem/installed-schema-file-reader.js";

export const loadStrictYamlFile = createStrictYamlFileLoader(containedFileObservation);
export const installedSchemaFileReader = createInstalledSchemaFileReader(readContainedRegularFile);

export { createStrictYamlFileLoader };
