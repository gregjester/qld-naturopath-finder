import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import type { Practitioner } from "@/lib/types";

export async function POST(req: NextRequest) {
  const { records } = (await req.json()) as { records: Practitioner[] };

  const rows = records.map((r) => ({
    Name: r.name,
    Clinic: r.clinic ?? "",
    Suburb: r.suburb,
    Phone: r.phone,
    Email: r.email,
    Website: r.website,
    Source: r.source,
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);

  // Column widths
  ws["!cols"] = [
    { wch: 30 },
    { wch: 30 },
    { wch: 25 },
    { wch: 18 },
    { wch: 35 },
    { wch: 40 },
    { wch: 20 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, "QLD Naturopaths");

  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(buf, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename=qld_naturopaths.xlsx",
    },
  });
}
