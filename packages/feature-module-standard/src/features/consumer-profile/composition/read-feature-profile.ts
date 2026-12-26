import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { STANDARD } from "../../feature-model/domain/model.js";
import {
  decodeFeatureProfile,
  type FeatureProfile,
} from "../application/decode-feature-profile.js";

export const PROFILE_PATH = "architecture/feature-module-standard.json";

/** Read the repository-owned profile from its fixed location. */
export async function readFeatureProfile(root: string): Promise<FeatureProfile> {
  const profile: unknown = JSON.parse(await readFile(join(root, PROFILE_PATH), "utf8"));
  return decodeFeatureProfile(profile, root, STANDARD);
}
