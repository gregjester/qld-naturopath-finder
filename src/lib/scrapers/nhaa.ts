/**
 * NHAA scraper — uses the real AJAX endpoint discovered by inspecting
 * /wp-content/themes/nhaa/js/find-a-practitioner/search.js
 *
 * action: find_a_practitioner
 * url:    https://nhaa.org.au/wp-admin/admin-ajax.php
 * nonce:  dynamic — scraped from find_a_practitioner_search.nonce in page HTML
 * filter: no state filter — we cover QLD with a lat/lng grid
 */

import axios from "axios";
import * as cheerio from "cheerio";
import type { Practitioner } from "../types";

const BASE = "https://nhaa.org.au";
const AJAX_URL = `${BASE}/wp-admin/admin-ajax.php`;

// QLD lat/lng grid — enough points to cover all major population centres
const QLD_GRID: [number, number][] = [
  [-27.47, 153.02],  // Brisbane CBD
  [-27.55, 153.10],  // Brisbane South
  [-27.35, 153.05],  // Brisbane North
  [-27.47, 152.75],  // Ipswich
  [-28.00, 153.43],  // Gold Coast
  [-26.65, 153.09],  // Sunshine Coast
  [-26.40, 152.96],  // Noosa
  [-25.54, 152.71],  // Maryborough
  [-24.86, 152.35],  // Bundaberg
  [-23.38, 150.51],  // Rockhampton
  [-21.14, 149.16],  // Mackay
  [-19.26, 146.82],  // Townsville
  [-16.92, 145.77],  // Cairns
  [-16.92, 145.40],  // Atherton Tablelands
  [-20.73, 139.49],  // Mount Isa
  [-27.55, 151.95],  // Toowoomba
];

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
};

async function fetchNonce(): Promise<string> {
  const res = await axios.get(`${BASE}/find-a-practitioner/`, {
    headers: HEADERS,
    timeout: 20000,
  });
  const html = res.data as string;
  // var find_a_practitioner_search = {"ajax_url":"...","nonce":"fde38b30f3"};
  const match = html.match(/"nonce"\s*:\s*"([a-f0-9]+)"/);
  return match?.[1] ?? "";
}

async function searchCoord(
  lat: number,
  lon: number,
  nonce: string
): Promise<string> {
  // mapcentre is lon+lat concatenated: "153.02-27.47"
  const mapcentre = `${lon}${lat}`;
  const res = await axios.post(
    AJAX_URL,
    new URLSearchParams({
      action: "find_a_practitioner",
      nonce,
      mapcentre,
      modality: "",
      servicetype: "",
      name: "",
      gender: "",
    }),
    {
      headers: {
        ...HEADERS,
        "Content-Type": "application/x-www-form-urlencoded",
        Referer: `${BASE}/find-a-practitioner/`,
        "X-Requested-With": "XMLHttpRequest",
      },
      timeout: 20000,
    }
  );
  return res.data as string;
}

async function getProfileDetails(
  id: string
): Promise<Partial<Practitioner>> {
  try {
    const res = await axios.get(`${BASE}/practitioner/${id}/`, {
      headers: HEADERS,
      timeout: 15000,
    });
    const $ = cheerio.load(res.data as string);

    const email =
      $("a[href^='mailto:']").first().attr("href")?.replace("mailto:", "").trim() ?? "";
    const phone =
      $("a[href^='tel:']").first().attr("href")?.replace("tel:", "").trim() ?? "";
    const website =
      $("a[href^='http']:not([href*='nhaa.org.au'])")
        .not("a[href*='facebook'], a[href*='instagram'], a[href*='linkedin'], a[href*='twitter']")
        .first()
        .attr("href") ?? "";

    return { email, phone, website };
  } catch {
    return {};
  }
}

export async function scrapeNHAA(): Promise<Practitioner[]> {
  const nonce = await fetchNonce();
  if (!nonce) throw new Error("NHAA: could not get nonce");

  const seen = new Set<string>();
  const cards: { id: string; name: string; clinic: string; suburb: string; lat: number; lng: number }[] = [];

  for (const [lat, lon] of QLD_GRID) {
    try {
      const html = await searchCoord(lat, lon, nonce);
      const $ = cheerio.load(html);

      $(".practitioner-card").each((_, el) => {
        const $el = $(el);
        const id = ($el.attr("id") ?? "").replace("practitioner-", "");
        if (!id || seen.has(id)) return;
        seen.add(id);

        const name = $el.find("h2").first().text().trim();
        const $loc = $el.find(".location").first();
        const clinic = $loc.data("clinic-name") as string ?? "";
        const address = $loc.data("address") as string ?? "";
        const lat2 = parseFloat($loc.data("lat") as string ?? "0");
        const lng = parseFloat($loc.data("lng") as string ?? "0");

        // QLD latitude range: roughly -10 to -30, longitude 138-154
        const isQLD = lat2 >= -30 && lat2 <= -9 && lng >= 138 && lng <= 154;
        if (!isQLD && (lat2 !== 0 || lng !== 0)) return;

        cards.push({ id, name, clinic, suburb: address, lat: lat2, lng });
      });
    } catch {
      // skip failed grid point
    }
    await new Promise((r) => setTimeout(r, 600));
  }

  // Enrich profiles in batches of 5
  const results: Practitioner[] = [];
  for (let i = 0; i < cards.length; i += 5) {
    const batch = cards.slice(i, i + 5);
    const details = await Promise.all(batch.map((c) => getProfileDetails(c.id)));
    for (let j = 0; j < batch.length; j++) {
      const c = batch[j];
      const d = details[j];
      results.push({
        name: c.name,
        clinic: c.clinic,
        suburb: c.suburb,
        phone: d.phone ?? "",
        email: d.email ?? "",
        website: d.website ?? "",
        source: "NHAA",
      });
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  return results;
}
