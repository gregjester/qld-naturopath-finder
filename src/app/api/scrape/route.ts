import { NextRequest, NextResponse } from "next/server";
import { scrapeARONAH } from "@/lib/scrapers/aronah";
import { scrapeATMS } from "@/lib/scrapers/atms";
import { scrapeNHAA } from "@/lib/scrapers/nhaa";
import { scrapeANPA } from "@/lib/scrapers/anpa";
import { dedup } from "@/lib/dedup";

export const maxDuration = 300;

const SCRAPERS = {
  aronah: scrapeARONAH,
  atms: scrapeATMS,
  nhaa: scrapeNHAA,
  anpa: scrapeANPA,
} as const;

type SourceKey = keyof typeof SCRAPERS;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const requested = (searchParams.get("sources")?.split(",") ?? Object.keys(SCRAPERS)) as SourceKey[];
  const sources = requested.filter((s) => s in SCRAPERS);

  const settled = await Promise.allSettled(sources.map((s) => SCRAPERS[s]()));

  type PractitionerArray = Awaited<ReturnType<typeof scrapeARONAH>>;

  const combined = settled
    .filter((r): r is PromiseFulfilledResult<PractitionerArray> => r.status === "fulfilled")
    .flatMap((r) => r.value);

  const deduped = dedup(combined);

  const sourceCounts: Record<string, number | string> = {};
  sources.forEach((s, i) => {
    const r = settled[i];
    sourceCounts[s] =
      r.status === "fulfilled"
        ? (r as PromiseFulfilledResult<PractitionerArray>).value.length
        : `error: ${(r as PromiseRejectedResult).reason}`;
  });

  return NextResponse.json({
    total: deduped.length,
    results: deduped,
    sources: sourceCounts,
  });
}
