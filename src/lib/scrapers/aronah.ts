/**
 * ARONAH scraper
 *
 * aronah.org.au and www.aronah.org.au are currently unreachable
 * (connection refused / timeout). The site may be temporarily down
 * or have moved. Check https://aronah.org.au manually before retrying.
 *
 * Status: site unreachable — returns empty array.
 */

import type { Practitioner } from "../types";

export async function scrapeARONAH(): Promise<Practitioner[]> {
  console.warn(
    "[ARONAH] Skipped: aronah.org.au is unreachable (connection refused). " +
      "Verify the site is online before retrying."
  );
  return [];
}
