import type { Practitioner } from "./types";

function normalise(s: string) {
  return s.toLowerCase().replace(/\s+/g, "").replace(/[^a-z0-9]/g, "");
}

export function dedup(records: Practitioner[]): Practitioner[] {
  const map = new Map<string, Practitioner>();

  for (const r of records) {
    const key = normalise(r.name) + "|" + normalise(r.suburb.split(",")[0]);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...r });
    } else {
      // Merge — keep best data from both records
      if (!existing.email && r.email) existing.email = r.email;
      if (!existing.phone && r.phone) existing.phone = r.phone;
      if (!existing.website && r.website) existing.website = r.website;
      if (!existing.clinic && r.clinic) existing.clinic = r.clinic;
    }
  }

  return Array.from(map.values());
}
