"use client";

import { useState } from "react";
import type { Practitioner } from "@/lib/types";

type SourceKey = "aronah" | "atms" | "nhaa" | "anpa";
type Status = "idle" | "loading" | "done" | "error";

const SOURCE_LABELS: Record<SourceKey, string> = {
  aronah: "ARONAH",
  atms: "ATMS",
  nhaa: "NHAA",
  anpa: "ANPA",
};

const SOURCE_DESCRIPTIONS: Record<SourceKey, string> = {
  aronah: "Site currently unreachable — returns 0 results",
  atms: "Member search requires login — returns 0 results",
  nhaa: "Naturopaths & Herbalists Association of Australia ✓ works",
  anpa: "Directory behind member login — returns 0 results",
};

export default function Home() {
  const [status, setStatus] = useState<Status>("idle");
  const [records, setRecords] = useState<Practitioner[]>([]);
  const [sourceCounts, setSourceCounts] = useState<Record<string, number | string>>({});
  const [sources, setSources] = useState<Record<SourceKey, boolean>>({
    aronah: true,
    atms: true,
    nhaa: true,
    anpa: true,
  });
  const [search, setSearch] = useState("");
  const [filterSource, setFilterSource] = useState<string>("all");
  const [error, setError] = useState("");

  async function run() {
    setStatus("loading");
    setError("");
    setRecords([]);
    setSourceCounts({});

    const srcParam = (Object.keys(sources) as SourceKey[])
      .filter((k) => sources[k])
      .join(",");

    try {
      const res = await fetch(`/api/scrape?sources=${srcParam}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setRecords(data.results);
      setSourceCounts(data.sources);
      setStatus("done");
    } catch (e) {
      setError(String(e));
      setStatus("error");
    }
  }

  async function exportXlsx() {
    const res = await fetch("/api/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ records: filtered }),
    });
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "qld_naturopaths.xlsx";
    a.click();
  }

  function exportCsv() {
    const header = "Name,Clinic,Suburb,Phone,Email,Website,Source";
    const rows = filtered.map((r) =>
      [r.name, r.clinic, r.suburb, r.phone, r.email, r.website, r.source]
        .map((v) => `"${(v ?? "").replace(/"/g, '""')}"`)
        .join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "qld_naturopaths.csv";
    a.click();
  }

  const filtered = records.filter((r) => {
    if (filterSource !== "all" && r.source !== filterSource) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      r.name.toLowerCase().includes(q) ||
      r.suburb.toLowerCase().includes(q) ||
      (r.email ?? "").toLowerCase().includes(q) ||
      (r.clinic ?? "").toLowerCase().includes(q)
    );
  });

  const withEmail = records.filter((r) => r.email).length;
  const withPhone = records.filter((r) => r.phone).length;

  return (
    <main className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">QLD Naturopath Finder</h1>
          <p className="text-gray-500 mt-1">
            Scrapes ARONAH, ATMS, NHAA &amp; ANPA for Queensland naturopath contact details
          </p>
        </div>

        {/* Controls */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
          <p className="text-sm font-medium text-gray-700 mb-3">Sources to scrape</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
            {(Object.keys(SOURCE_LABELS) as SourceKey[]).map((s) => (
              <label
                key={s}
                className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                  sources[s]
                    ? "border-emerald-300 bg-emerald-50"
                    : "border-gray-200 hover:bg-gray-50"
                }`}
              >
                <input
                  type="checkbox"
                  checked={sources[s]}
                  onChange={(e) => setSources((prev) => ({ ...prev, [s]: e.target.checked }))}
                  className="mt-0.5 w-4 h-4 accent-emerald-600 flex-shrink-0"
                />
                <div>
                  <p className="text-sm font-semibold text-gray-800">{SOURCE_LABELS[s]}</p>
                  <p className="text-xs text-gray-500">{SOURCE_DESCRIPTIONS[s]}</p>
                  {status === "done" && sourceCounts[s] !== undefined && (
                    <p className="text-xs text-emerald-600 mt-0.5 font-medium">
                      {typeof sourceCounts[s] === "number"
                        ? `${sourceCounts[s]} found`
                        : sourceCounts[s]}
                    </p>
                  )}
                </div>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 items-center">
            <button
              onClick={run}
              disabled={status === "loading" || !Object.values(sources).some(Boolean)}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white rounded-lg font-medium transition-colors"
            >
              {status === "loading" ? "Scraping…" : "Run Scraper"}
            </button>

            {status === "loading" && (
              <p className="text-sm text-gray-500 animate-pulse">
                Scraping all 4 directories and enriching email addresses — takes 3–8 minutes…
              </p>
            )}
          </div>

          {status === "error" && (
            <p className="mt-3 text-sm text-red-600 bg-red-50 rounded p-2">{error}</p>
          )}
        </div>

        {/* Stats */}
        {status === "done" && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
            {[
              { label: "Total (deduped)", value: records.length },
              { label: "With Email", value: withEmail },
              { label: "With Phone", value: withPhone },
              {
                label: "Email Rate",
                value: records.length
                  ? `${Math.round((withEmail / records.length) * 100)}%`
                  : "—",
              },
            ].map((s) => (
              <div
                key={s.label}
                className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 text-center"
              >
                <p className="text-2xl font-bold text-emerald-700">{s.value}</p>
                <p className="text-xs text-gray-500 mt-1">{s.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Table */}
        {records.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="flex flex-wrap gap-3 items-center p-4 border-b border-gray-100">
              <input
                type="text"
                placeholder="Search name, suburb, email, clinic…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 min-w-[200px] px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />

              <select
                value={filterSource}
                onChange={(e) => setFilterSource(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="all">All sources</option>
                {(Object.keys(SOURCE_LABELS) as SourceKey[]).map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_LABELS[s]}
                  </option>
                ))}
              </select>

              <span className="text-sm text-gray-400">
                {filtered.length} of {records.length}
              </span>

              <button
                onClick={exportCsv}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
              >
                CSV
              </button>
              <button
                onClick={exportXlsx}
                className="px-4 py-2 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
              >
                Excel
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                  <tr>
                    {["Name", "Clinic", "Suburb", "Phone", "Email", "Website", "Source"].map(
                      (h) => (
                        <th key={h} className="px-4 py-3 font-medium whitespace-nowrap">
                          {h}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {filtered.map((r, i) => (
                    <tr key={i} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">
                        {r.name}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {r.clinic || <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {r.suburb || <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {r.phone ? (
                          <a href={`tel:${r.phone}`} className="text-emerald-600 hover:underline">
                            {r.phone}
                          </a>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {r.email ? (
                          <a
                            href={`mailto:${r.email}`}
                            className="text-emerald-600 hover:underline"
                          >
                            {r.email}
                          </a>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-[180px] truncate">
                        {r.website ? (
                          <a
                            href={r.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-500 hover:underline"
                          >
                            {r.website.replace(/^https?:\/\/(www\.)?/, "")}
                          </a>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                            {
                              ARONAH: "bg-purple-50 text-purple-700",
                              ATMS: "bg-blue-50 text-blue-700",
                              NHAA: "bg-amber-50 text-amber-700",
                              ANPA: "bg-emerald-50 text-emerald-700",
                            }[r.source] ?? "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {r.source}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
