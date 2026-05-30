import Papa from "papaparse";

export interface Row {
  srNo: string;
  date: string; // received date
  vendor: string;
  brand: string;
  sapPo: string;
  materialDoc: string;
  destination: string;
  remark: string;
  invoiceDate: string;
  invoiceNo: string;
  invoiceAmount: number;
  boxes: number;
  sku: number;
  invoiceQty: number;
  migoQty: number;
  inwardPending: number;
  grnDate: string;
  grnTime: string;
  grnBy: string;
  qcDate: string;
  qcTime: string;
  qcPerson: string;
  qcEntry: string;
  receivedDate: Date | null;
  grnDateTime: Date | null;
  qcDateTime: Date | null;
  miroDate: string;
  miroDoc: string;
  source: "May-2026" | "Jun-2026";
}

const SHEETS = {
  "May-2026":
    "https://docs.google.com/spreadsheets/d/e/2PACX-1vTd9BTe_lj9gPuTpEbTbpf2hRycQFRqL_NNRTagbiocwxbsUzqRweO3molyLRystIQ81qoPkUUSHXrF/pub?gid=41585063&single=true&output=csv",
  "Jun-2026":
    "https://docs.google.com/spreadsheets/d/e/2PACX-1vTd9BTe_lj9gPuTpEbTbpf2hRycQFRqL_NNRTagbiocwxbsUzqRweO3molyLRystIQ81qoPkUUSHXrF/pub?gid=126054387&single=true&output=csv",
} as const;

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

function parseDate(s?: string): Date | null {
  if (!s) return null;
  const v = s.trim();
  if (!v) return null;
  // "7-May-2026"
  let m = v.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (m) {
    const mo = MONTHS[m[2].toLowerCase()];
    if (mo === undefined) return null;
    return new Date(+m[3], mo, +m[1]);
  }
  // "5/8/2026" => M/D/YYYY
  m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(+m[3], +m[1] - 1, +m[2]);
  // "02-05-2026" => DD-MM-YYYY
  m = v.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

function parseTime(s?: string): { h: number; m: number } | null {
  if (!s) return null;
  const v = s.trim();
  if (!v) return null;
  const m = v.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!m) return null;
  let h = +m[1];
  const min = +m[2];
  const ap = m[3]?.toUpperCase();
  if (ap === "PM" && h < 12) h += 12;
  if (ap === "AM" && h === 12) h = 0;
  return { h, m: min };
}

function combine(d: Date | null, t: string | undefined): Date | null {
  if (!d) return null;
  const tt = parseTime(t);
  const out = new Date(d);
  if (tt) out.setHours(tt.h, tt.m, 0, 0);
  else out.setHours(12, 0, 0, 0); // assume midday when time missing
  return out;
}

function num(v?: string): number {
  if (!v) return 0;
  const n = parseFloat(v.replace(/,/g, ""));
  return isNaN(n) ? 0 : n;
}

function normRemark(r: string): string {
  const v = (r || "").trim();
  if (!v) return "Unspecified";
  return v;
}

async function loadOne(url: string, source: "May-2026" | "Jun-2026"): Promise<Row[]> {
  const res = await fetch(url);
  const text = await res.text();
  // Parse as arrays — header has duplicate "Remark" column which breaks object mode.
  const parsed = Papa.parse<string[]>(text, { header: false, skipEmptyLines: true });
  const rows: Row[] = [];
  // skip header
  for (let i = 1; i < parsed.data.length; i++) {
    const r = parsed.data[i];
    if (!r) continue;
    const get = (idx: number) => (r[idx] ?? "").toString().trim();
    const sap = get(4);
    // Only count rows that actually have a SAP PO (sheet pre-fills Sr No to 486).
    if (!sap) continue;
    const dateStr = get(1);
    const grnDateStr = get(17);
    const qcDateStr = get(20);
    const receivedDate = parseDate(dateStr);
    const grnDate = parseDate(grnDateStr);
    const qcDate = parseDate(qcDateStr);
    rows.push({
      srNo: get(0),
      date: dateStr,
      vendor: get(2),
      brand: get(3),
      sapPo: sap,
      materialDoc: get(5),
      destination: get(6),
      remark: normRemark(get(7)),
      invoiceDate: get(8),
      invoiceNo: get(9),
      invoiceAmount: num(get(10)),
      boxes: num(get(11)),
      sku: num(get(12)),
      invoiceQty: num(get(13)),
      migoQty: num(get(14)),
      inwardPending: num(get(15)),
      grnDate: grnDateStr,
      grnTime: get(18),
      grnBy: get(19),
      qcDate: qcDateStr,
      qcTime: get(21),
      qcPerson: get(22),
      qcEntry: get(23),
      receivedDate,
      grnDateTime: combine(grnDate, get(18)),
      qcDateTime: combine(qcDate, get(21)),
      miroDate: get(28),
      miroDoc: get(29),
      source,
    });
  }
  return rows;
}


export async function loadAll(): Promise<Row[]> {
  const [a, b] = await Promise.all([
    loadOne(SHEETS["May-2026"], "May-2026"),
    loadOne(SHEETS["Jun-2026"], "Jun-2026"),
  ]);
  return [...a, ...b];
}

export function tatHours(from: Date | null, to: Date | null): number | null {
  if (!from || !to) return null;
  const diff = (to.getTime() - from.getTime()) / 36e5;
  if (diff < 0) return null;
  return diff;
}

export function fmtHrs(h: number | null): string {
  if (h === null) return "—";
  if (h < 24) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} d`;
}

export function toCSV(rows: Row[]): string {
  const headers = [
    "Sr No","Date","Vendor","Brand","SAP PO","Material Doc","Destination",
    "Remark","Invoice No","Invoice Amount","Boxes","SKU","Invoice Qty","Migo Qty",
    "GRN Date","GRN Time","GRN By","QC Date","QC Time","QC Person",
    "TAT Receive→QC (h)","TAT Receive→GRN (h)","TAT QC→GRN (h)","Within 48h","Source",
  ];
  const lines = [headers.join(",")];
  for (const r of rows) {
    const tatQc = tatHours(r.receivedDate, r.qcDateTime);
    const tatGrn = tatHours(r.receivedDate, r.grnDateTime);
    const tatQG = tatHours(r.qcDateTime, r.grnDateTime);
    const within = tatGrn !== null ? (tatGrn <= 48 ? "Yes" : "No") : "";
    const vals = [
      r.srNo, r.date, r.vendor, r.brand, r.sapPo, r.materialDoc, r.destination,
      r.remark, r.invoiceNo, r.invoiceAmount, r.boxes, r.sku, r.invoiceQty, r.migoQty,
      r.grnDate, r.grnTime, r.grnBy, r.qcDate, r.qcTime, r.qcPerson,
      tatQc?.toFixed(2) ?? "", tatGrn?.toFixed(2) ?? "", tatQG?.toFixed(2) ?? "",
      within, r.source,
    ];
    lines.push(vals.map((v) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(","));
  }
  return lines.join("\n");
}
