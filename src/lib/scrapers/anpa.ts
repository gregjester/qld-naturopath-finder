import axios from "axios";
import * as cheerio from "cheerio";
import type { Practitioner } from "../types";

const BASE = "https://www.anpa.asn.au";
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
  Referer: "https://www.anpa.asn.au/",
};

async function get(url: string) {
  const res = await axios.get(url, { headers: HEADERS, timeout: 20000 });
  return res.data as string;
}

async function enrichProfile(href: string): Promise<Partial<Practitioner>> {
  try {
    const url = href.startsWith("http") ? href : BASE + href;
    const html = await get(url);
    const $ = cheerio.load(html);

    const email =
      $("a[href^='mailto:']").first().attr("href")?.replace("mailto:", "").trim() ?? "";
    const phone =
      $("a[href^='tel:']").first().attr("href")?.replace("tel:", "").trim() ?? "";
    const website =
      $("a[href^='http']:not([href*='anpa.asn.au'])")
        .not("a[href*='facebook'], a[href*='instagram'], a[href*='linkedin']")
        .first()
        .attr("href") ?? "";
    const suburb =
      $(".suburb, .location, .address, [class*='location']").first().text().trim();
    const clinic =
      $(".clinic, .practice-name, [class*='clinic']").first().text().trim();

    return { email, phone, website, suburb, clinic };
  } catch {
    return {};
  }
}

export async function scrapeANPA(): Promise<Practitioner[]> {
  const results: Practitioner[] = [];
  const profileLinks: string[] = [];

  const seedUrls = [
    `${BASE}/find-a-naturopath/?state=QLD`,
    `${BASE}/find-a-practitioner/?state=QLD`,
    `${BASE}/member-directory/?state=QLD`,
    `${BASE}/find-a-naturopath/?location=Queensland`,
    `${BASE}/find-a-naturopath/`,
  ];

  let html = "";
  let pageBase = "";
  for (const u of seedUrls) {
    try {
      html = await get(u);
      if (html.length > 500) {
        pageBase = u;
        break;
      }
    } catch {
      continue;
    }
  }

  if (!html) return [];

  let pageUrl: string | null = pageBase;
  let pageCount = 0;

  while (pageUrl && pageCount < 50) {
    try {
      const pageHtml = pageCount === 0 ? html : await get(pageUrl);
      const $ = cheerio.load(pageHtml);
      pageCount++;

      $(
        ".practitioner, .member, .naturopath, .therapist, " +
          "[class*='practitioner'], [class*='member-item'], [class*='directory-entry']"
      ).each((_, el) => {
        const $el = $(el);
        const name = $el.find("h2,h3,h4,.name").first().text().trim();
        if (!name) return;

        const suburb = $el.find(".suburb,.location,.address").first().text().trim();
        const clinic = $el.find(".clinic,.practice").first().text().trim();
        const phone =
          $el.find("a[href^='tel:']").first().attr("href")?.replace("tel:", "").trim() ?? "";
        const email =
          $el.find("a[href^='mailto:']").first().attr("href")?.replace("mailto:", "").trim() ?? "";
        const website =
          $el
            .find("a[href^='http']:not([href*='anpa.asn.au'])")
            .first()
            .attr("href") ?? "";

        const profileHref =
          $el
            .find("a[href*='/naturopath/'], a[href*='/member/'], a[href*='/practitioner/'], a.view-profile")
            .first()
            .attr("href") ?? "";

        results.push({ name, clinic, suburb, phone, email, website, source: "ANPA" });
        if (profileHref && !profileLinks.includes(profileHref)) {
          profileLinks.push(profileHref);
        }
      });

      // Also collect profile links not inside known cards
      $("a[href*='/naturopath/'], a[href*='/member/'], a[href*='/practitioner/']").each((_, el) => {
        const href = $(el).attr("href") ?? "";
        if (href && !profileLinks.includes(href)) profileLinks.push(href);
      });

      const nextHref = $("a[rel='next'], a.next, li.next > a, .next-page a")
        .first()
        .attr("href");
      pageUrl = nextHref
        ? nextHref.startsWith("http")
          ? nextHref
          : BASE + nextHref
        : null;
    } catch {
      break;
    }
    await new Promise((r) => setTimeout(r, 600));
  }

  // Enrich profiles in batches of 5
  const toEnrich = results.filter((r) => !r.email || !r.phone);
  const links = profileLinks.slice(0, toEnrich.length * 2); // allow some buffer

  for (let i = 0; i < links.length; i += 5) {
    const batch = links.slice(i, i + 5);
    const details = await Promise.all(batch.map(enrichProfile));
    for (let j = 0; j < batch.length; j++) {
      const r = toEnrich[i + j];
      if (!r) break;
      const d = details[j];
      if (!r.email && d.email) r.email = d.email;
      if (!r.phone && d.phone) r.phone = d.phone;
      if (!r.website && d.website) r.website = d.website;
      if (!r.suburb && d.suburb) r.suburb = d.suburb;
      if (!r.clinic && d.clinic) r.clinic = d.clinic;
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  return results;
}
