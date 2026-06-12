/**
 * ATMS scraper
 *
 * The ATMS member search uses a custom WordPress REST endpoint:
 *   POST /wp-json/atms-members/v1/members
 *
 * This endpoint requires a valid wp_rest nonce tied to a logged-in session.
 * The nonce is NOT output in the public page HTML, making server-side
 * scraping without a member login impossible.
 *
 * Workaround: ATMS also exposes individual member profile pages at
 * /member/{id}/ but there is no public listing to enumerate IDs from.
 *
 * Status: blocked by auth — returns empty array with a descriptive message.
 */

import type { Practitioner } from "../types";

export async function scrapeATMS(): Promise<Practitioner[]> {
  // ATMS member search requires an authenticated REST API nonce.
  // Their /wp-json/atms-members/v1/members endpoint returns HTTP 403
  // for unauthenticated requests. A headless browser with member
  // credentials would be needed to scrape this source.
  console.warn(
    "[ATMS] Skipped: member search requires authenticated session. " +
      "Consider manually exporting from atms.com.au if you have membership."
  );
  return [];
}
