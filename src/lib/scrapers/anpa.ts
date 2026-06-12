/**
 * ANPA scraper
 *
 * anpa.asn.au redirects all /find-a-naturopath/ requests to a member
 * login page. The practitioner directory is only accessible to
 * logged-in members.
 *
 * Status: login-required — returns empty array.
 */

import type { Practitioner } from "../types";

export async function scrapeANPA(): Promise<Practitioner[]> {
  console.warn(
    "[ANPA] Skipped: anpa.asn.au practitioner directory requires member login. " +
      "Contact ANPA directly at admin@anpa.asn.au or 1800 422 885 for a member list."
  );
  return [];
}
