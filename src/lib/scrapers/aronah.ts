import axios from "axios";
import * as cheerio from "cheerio";
import type { Practitioner } from "../types";

const BASE = "https://www.aronah.org.au";
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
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
      $("a[href^='http']:not([href*='aronah.org.au'])")
        .not("a[href*='facebook'], a[href*='instagram'], a[href*='linkedin']")
        .first()
        .attr("href") ?? "";

    return { email, phone, website };
  } catch {
    return {};
  }
}

export async function scrapeARONAH(): Promise<Practitioner[]> {
  const results: Practitioner[] = [];

  // ARONAH uses a search form — try direct QLD filter URL patterns
  const urls = [
    `${BASE}/find-a-practitioner/?state=QLD`,
    `${BASE}/practitioners/?state=QLD`,
    `${BASE}/find-a-practitioner/?location=QLD`,
    `${BASE}/member-directory/?state=QLD`,
  ];

  let html = "";
  let workingBase = "";
  for (const u of urls) {
    try {
      html = await get(u);
      if (html.includes("practitioner") || html.includes("member")) {
        workingBase = u;
        break;
      }
    } catch {
      continue;
    }
  }

  if (!html) {
    // Fall back to fetching the directory home and parsing whatever listings appear
    try {
      html = await get(`${BASE}/find-a-practitioner/`);
      workingBase = `${BASE}/find-a-practitioner/`;
    } catch {
      return [];
    }
  }

  const profileLinks: string[] = [];

  let pageUrl: string | null = workingBase;
  let pageCount = 0;

  while (pageUrl && pageCount < 50) {
    try {
      const pageHtml = pageCount === 0 ? html : await get(pageUrl);
      const $ = cheerio.load(pageHtml);
      pageCount++;

      // Collect practitioner profile links
      $(
        "a[href*='/practitioner/'], a[href*='/member/'], a[href*='/profile/']"
      ).each((_, el) => {
        const href = $(el).attr("href") ?? "";
        if (href && !profileLinks.includes(href)) profileLinks.push(href);
      });

      // Also try to parse inline listings
      $(".practitioner, .member-item, .directory-item, [class*='practitioner']").each(
        (_, el) => {
          const $el = $(el);
          const name = $el.find("h2,h3,.name").first().text().trim();
          if (!name) return;
          const suburb = $el.find(".suburb,.location,.address").first().text().trim();
          const phone =
            $el.find("a[href^='tel:']").first().attr("href")?.replace("tel:", "") ?? "";
          const email =
            $el.find("a[href^='mailto:']").first().attr("href")?.replace("mailto:", "") ?? "";
          results.push({ name, suburb, phone, email, website: "", source: "ARONAH" });
        }
      );

      const nextHref = $("a[rel='next'], a.next, li.next > a, .next-page a")
        .first()
        .attr("href");
      pageUrl = nextHref ? (nextHref.startsWith("http") ? nextHref : BASE + nextHref) : null;
    } catch {
      break;
    }
  }

  // Enrich profile pages in batches of 5
  for (let i = 0; i < profileLinks.length; i += 5) {
    const batch = profileLinks.slice(i, i + 5);
    const details = await Promise.all(batch.map((href) => enrichProfile(href)));

    for (let j = 0; j < batch.length; j++) {
      const d = details[j];
      // If we already captured this person inline, merge; otherwise add minimal entry
      const url = batch[j].startsWith("http") ? batch[j] : BASE + batch[j];
      const slug = url.split("/").filter(Boolean).pop() ?? "";
      const name = slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

      const existing = results.find(
        (r) =>
          r.source === "ARONAH" &&
          r.name.toLowerCase().replace(/\s+/g, "") ===
            name.toLowerCase().replace(/\s+/g, "")
      );
      if (existing) {
        if (!existing.email && d.email) existing.email = d.email;
        if (!existing.phone && d.phone) existing.phone = d.phone;
        if (!existing.website && d.website) existing.website = d.website;
      } else {
        results.push({
          name,
          suburb: "",
          phone: d.phone ?? "",
          email: d.email ?? "",
          website: d.website ?? "",
          source: "ARONAH",
        });
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  return results.filter((r) => r.name.length > 2);
}
