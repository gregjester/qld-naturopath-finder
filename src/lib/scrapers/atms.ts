import axios from "axios";
import * as cheerio from "cheerio";
import type { Practitioner } from "../types";

const BASE = "https://www.atms.com.au";
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
  Referer: "https://www.atms.com.au/",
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
      $("a[href^='tel:']").first().attr("href")?.replace("tel:", "").trim() ??
      $(".phone, .contact-phone").first().text().trim();
    const website =
      $("a.website-link, a[href^='http']:not([href*='atms.com.au'])")
        .not("a[href*='facebook'], a[href*='instagram'], a[href*='linkedin']")
        .first()
        .attr("href") ?? "";
    const suburb =
      $(".suburb, .location, .address, [class*='location']").first().text().trim();

    return { email, phone, website, suburb };
  } catch {
    return {};
  }
}

export async function scrapeATMS(): Promise<Practitioner[]> {
  const results: Practitioner[] = [];
  const profileLinks: string[] = [];

  // ATMS search: state=QLD, therapy=Naturopathy
  let pageUrl: string | null =
    `${BASE}/find-a-practitioner/?state=QLD&therapy=Naturopathy`;
  let pageCount = 0;

  while (pageUrl && pageCount < 60) {
    let html: string;
    try {
      html = await get(pageUrl);
      pageCount++;
    } catch {
      break;
    }

    const $ = cheerio.load(html);

    // Cards on the listing page
    $(
      ".practitioner-result, .member-listing, .result-item, .search-result, " +
        "[class*='practitioner-card'], [class*='member-card']"
    ).each((_, el) => {
      const $el = $(el);

      const name =
        $el.find("h2, h3, .practitioner-name, .member-name, strong").first().text().trim();
      if (!name) return;

      const suburb =
        $el.find(".suburb, .location, .address").first().text().trim();
      const phone =
        $el.find("a[href^='tel:']").first().attr("href")?.replace("tel:", "").trim() ?? "";
      const email =
        $el.find("a[href^='mailto:']").first().attr("href")?.replace("mailto:", "").trim() ?? "";
      const website =
        $el.find("a.website, a[href^='http']:not([href*='atms.com.au'])")
          .first()
          .attr("href") ?? "";

      const profileHref =
        $el.find("a[href*='/practitioner/'], a[href*='/member/'], a.view-profile")
          .first()
          .attr("href") ?? "";

      results.push({ name, suburb, phone, email, website, source: "ATMS" });
      if (profileHref && !profileLinks.includes(profileHref)) {
        profileLinks.push(profileHref);
      }
    });

    // Also collect any profile links not in cards
    $("a[href*='/practitioner/'], a[href*='/member/']").each((_, el) => {
      const href = $(el).attr("href") ?? "";
      if (href && !profileLinks.includes(href)) profileLinks.push(href);
    });

    const nextHref = $("a[rel='next'], a.next, li.next > a, .pagination .next a")
      .first()
      .attr("href");
    pageUrl = nextHref
      ? nextHref.startsWith("http")
        ? nextHref
        : BASE + nextHref
      : null;

    await new Promise((r) => setTimeout(r, 600));
  }

  // Enrich profiles that are missing email/phone (batches of 5)
  const toEnrich = results.filter((r) => !r.email || !r.phone);
  const matchedLinks = profileLinks.slice(0, toEnrich.length);

  for (let i = 0; i < matchedLinks.length; i += 5) {
    const batch = matchedLinks.slice(i, i + 5);
    const details = await Promise.all(batch.map(enrichProfile));
    for (let j = 0; j < batch.length; j++) {
      const r = toEnrich[i + j];
      if (!r) continue;
      const d = details[j];
      if (!r.email && d.email) r.email = d.email;
      if (!r.phone && d.phone) r.phone = d.phone;
      if (!r.website && d.website) r.website = d.website;
      if (!r.suburb && d.suburb) r.suburb = d.suburb;
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  return results;
}
