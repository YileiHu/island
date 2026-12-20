import { tagColor, type TagColorKey } from "./colors";
import type { GrowthCapability, GrowthDomain } from "../shared/models";

export interface CapabilityOptionGroup {
  label: string;
  color: string;
  options: { value: string; label: string }[];
}

/**
 * Capability pickers use one section per domain so a long flat list stays
 * readable. Empty domains are dropped.
 */
export function capabilityGroupsByDomain(
  capabilities: GrowthCapability[],
  domains: GrowthDomain[],
): CapabilityOptionGroup[] {
  return [...domains]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((domain) => ({
      label: domain.name,
      color: tagColor(domain.theme as TagColorKey).bar,
      options: capabilities
        .filter((capability) => capability.domainId === domain.id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((capability) => ({ value: String(capability.id), label: capability.name })),
    }))
    .filter((group) => group.options.length > 0);
}
