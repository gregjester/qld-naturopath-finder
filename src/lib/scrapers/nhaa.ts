import axios from "axios";
import * as cheerio from "cheerio";
import type { Practitioner } from "../types";

const BASE = "https://nhaa.org.au";
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
  Referer: "https://nhaa.org.au/",
};

async function get(url: string) {
  const res = await axios.get(url, { headers: HEADERS, timeout: 20000 });
  return res.data as string;
}

async function postSearch(state: string, page: number): Promise<string> {
  // NHAA often uses a POST-based or AJAX search
  const res = await axios.post(
    `${BASE}/find-a-naturopath/`,
    new URLSearchParams({
      state,
      page: String(page),
      action: "search",
    }),
    {
      headers: {
        ...HEADERS,
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Requested-With": "XMLHttpRequest",
      },
      timeout: 20000,
    }
  );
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
      $("a[href^='http']:not([href*='nhaa.org.au'])")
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

function parseListings($: ReturnType<typeof cheerio.load>, source: string): Practitioner[] {
  const results: Practitioner[] = [];
  $(
    ".practitioner, .member, .therapist, .naturopath, " +
      "[class*='practitioner'], [class*='member-card'], [class*='listing-item']"
  ).each((_, el) => {
    const $el = $(el);
    const name = $el.find("h2,h3,h4,.name,.title").first().text().trim();
    if (!name) return;
    const suburb = $el.find(".suburb,.location,.address").first().text().trim();
    const phone =
      $el.find("a[href^='tel:']").first().attr("href")?.replace("tel:", "").trim() ?? "";
    const email =
      $el.find("a[href^='mailto:']").first().attr("href")?.replace("mailto:", "").trim() ?? "";
    const website =
      $el.find("a[href^='http']:not([href*='nhaa.org.au'])").first().attr("href") ?? "";
    results.push({ name, suburb, phone, email, website, source });
  });
  return results;
}

export async function scrapeNHAA(): Promise<Practitioner[]> {
  const results: Practitioner[] = [];
  const profileLinks: string[] = [];

  // Try GET-based pagination first
  const seedUrls = [
    `${BASE}/find-a-naturopath/?state=QLD`,
    `${BASE}/find-a-practitioner/?state=QLD`,
    `${BASE}/find-a-naturopath/?location=QLD`,
  ];

  let html = "";
  let pageBase = "";
  for (const u of seedUrls) {
    try {
      html = await get(u);
      if (html.length > 1000) {
        pageBase = u;
        break;
      }
    } catch {
      continue;
    }
  }

  // Also try POST-based search
  if (!html) {
    try {
      html = await postSearch("QLD", 1);
      pageBase = "post";
    } catch {
      return [];
    }
  }

  let pageCount = 0;
  let pageUrl: string | null = pageBase === "post" ? null : pageBase;

  // GET-based pagination
  while (pageUrl && pageCount < 50) {
    try {
      const pageHtml = pageCount === 0 ? html : await get(pageUrl);
      const $ = cheerio.load(pageHtml);
      pageCount++;

      results.push(...parseListings($, "NHAA"));

      $("a[href*='/naturopath/'], a[href*='/practitioner/'], a[href*='/member/']").each((_, el) => {
        const href = $(el).attr("href") ?? "";
        if (href && !profileLinks.includes(href)) profileLinks.push(href);
      });

      const nextHref = $("a[rel='next'], a.next, li.next > a").first().attr("href");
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

  // POST-based pagination fallback
  if (pageBase === "post") {
    let page = 1;
    while (page < 50) {
      try {
        const pageHtml = page === 1 ? html : await postSearch("QLD", page);
        const $ = cheerio.load(pageHtml);
        const items = parseListings($, "NHAA");
        if (items.length === 0) break;
        results.push(...items);
        page++;
      } catch {
        break;
      }
      await new Promise((r) => setTimeout(r, 600));
    }
  }

  // Enrich profiles missing contact info
  const toEnrich = results.filter((r) => !r.email);
  for (let i = 0; i < Math.min(profileLinks.length, toEnrich.length); i += 5) {
    const batch = profileLinks.slice(i, i + 5);
    const details = await Promise.all(batch.map(enrichProfile));
    for (let j = 0; j < batch.length; j++) {
      const r = toEnrich[i + j];
      if (!r) continue;
      const d = details[j];
      if (!r.email && d.email) r.email = d.email;
      if (!r.phone && d.phone) r.phone = d.phone;
      if (!r.website && d.website) r.website = d.website;
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  return results;
}
