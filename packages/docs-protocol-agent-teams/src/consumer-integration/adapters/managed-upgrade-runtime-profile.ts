import { admitsManagedNode, CURRENT_MANAGED_RUNTIME } from "../application-api.js";

/** Oldest physical Node releases for the retained controller and the managed target. */
export const MANAGED_CONTROLLER_NODE_VERSION = CURRENT_MANAGED_RUNTIME.controllerNodeVersion;
export const MANAGED_TARGET_NODE_VERSION = CURRENT_MANAGED_RUNTIME.qualification.nodeVersion;

const OLDEST_PRESERVED_NODE26 = "26.11.1";

/** Host-owned source images stay byte-exact through admission and original restoration. */
export function isPreservedManagedNode26Pin(value: string): boolean {
  return value.endsWith("\n") && admitsManagedNode(value.slice(0, -1), OLDEST_PRESERVED_NODE26);
}
