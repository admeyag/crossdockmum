import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend,
  LineChart, Line,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Download, Search, RefreshCw, Package, CheckCircle2, Clock, TrendingUp,
  LayoutDashboard, Users, Bell, Boxes, Activity,
} from "lucide-react";
import { loadAll, toCSV, tatHours, fmtHrs, type Row } from "@/lib/crossdock";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MUM Cross Dock Performance Report" },
      { name: "description", content: "GRN, QC and TAT performance dashboard for MUM Cross Dock operations." },
    ],
  }),
  component: Dashboard,
});

const REMARK_COLORS: Record<string, string> = {
  "Dispatched": "var(--chart-2)",
  "Ready For STO": "var(--chart-4)",
  "Ready For Dispatched": "var(--chart-5)",
  "Migo Pending": "var(--chart-1)",
  "QC Pending": "var(--chart-3)",
  "SKU Update": "var(--chart-1)",
  "Shelf Life": "var(--chart-4)",
  "LBH PENDING": "var(--chart-3)",
  "Wrong STO ID": "var(--chart-1)",
  "Unspecified": "var(--muted-foreground)",
};
const colorFor = (k: string) => REMARK_COLORS[k] ?? "var(--chart-3)";

type Nav = "overview" | "users" | "tat";

function Dashboard() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"all" | "May-2026" | "Jun-2026">("all");
  const [nav, setNav] = useState<Nav>("overview");
  const [q, setQ] = useState("");
  const [remarkFilter, setRemarkFilter] = useState<string>("all");
  const [grnByFilter, setGrnByFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const load = async () => {
    setLoading(true);
    try { setRows(await loadAll()); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const scoped = useMemo(
    () => (tab === "all" ? rows : rows.filter((r) => r.source === tab)),
    [rows, tab],
  );

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const from = dateFrom ? new Date(dateFrom) : null;
    const to = dateTo ? new Date(dateTo) : null;
    if (to) to.setHours(23, 59, 59, 999);
    return scoped.filter((r) => {
      if (qq) {
        const blob = `${r.sapPo} ${r.invoiceNo} ${r.vendor} ${r.brand} ${r.materialDoc}`.toLowerCase();
        if (!blob.includes(qq)) return false;
      }
      if (remarkFilter !== "all" && r.remark !== remarkFilter) return false;
      if (grnByFilter !== "all" && r.grnBy !== grnByFilter) return false;
      if (from && (!r.receivedDate || r.receivedDate < from)) return false;
      if (to && (!r.receivedDate || r.receivedDate > to)) return false;
      return true;
    });
  }, [scoped, q, remarkFilter, grnByFilter, dateFrom, dateTo]);

  const remarkOptions = useMemo(
    () => Array.from(new Set(scoped.map((r) => r.remark))).sort(),
    [scoped],
  );
  const grnByOptions = useMemo(
    () => Array.from(new Set(scoped.map((r) => r.grnBy).filter(Boolean))).sort(),
    [scoped],
  );

  const total = filtered.length;
  const dispatched = filtered.filter((r) => /^dispatched$/i.test(r.remark)).length;
  const pending = total - dispatched;
  const tats = filtered
    .map((r) => tatHours(r.receivedDate, r.grnDateTime))
    .filter((v): v is number => v !== null);
  const avgTat = tats.length ? tats.reduce((a, b) => a + b, 0) / tats.length : null;
  const within48 = tats.filter((t) => t <= 48).length;
  const within48Pct = tats.length ? (within48 / tats.length) * 100 : 0;

  const remarkData = useMemo(() => {
    const m = new Map<string, number>();
    filtered.forEach((r) => m.set(r.remark, (m.get(r.remark) ?? 0) + 1));
    return Array.from(m, ([name, value]) => ({ name, value }));
  }, [filtered]);

  const grnByData = useMemo(() => {
    const m = new Map<string, { grn: number; dispatched: number; pending: number }>();
    filtered.forEach((r) => {
      const k = r.grnBy || "Unassigned";
      const cur = m.get(k) ?? { grn: 0, dispatched: 0, pending: 0 };
      cur.grn += 1;
      if (/^dispatched$/i.test(r.remark)) cur.dispatched += 1;
      else cur.pending += 1;
      m.set(k, cur);
    });
    return Array.from(m, ([name, v]) => ({ name, ...v }));
  }, [filtered]);

  const qcByData = useMemo(() => {
    const m = new Map<string, number>();
    filtered.forEach((r) => {
      const k = r.qcPerson || "Unassigned";
      m.set(k, (m.get(k) ?? 0) + 1);
    });
    return Array.from(m, ([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [filtered]);

  const dailyData = useMemo(() => {
    const m = new Map<string, { date: string; received: number; dispatched: number }>();
    filtered.forEach((r) => {
      if (!r.receivedDate) return;
      const key = r.receivedDate.toISOString().slice(0, 10);
      const cur = m.get(key) ?? { date: key, received: 0, dispatched: 0 };
      cur.received += 1;
      if (/^dispatched$/i.test(r.remark)) cur.dispatched += 1;
      m.set(key, cur);
    });
    return Array.from(m.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [filtered]);

  // User-wise performance combining GRN + QC
  type UserPerf = {
    name: string; grn: number; qc: number; dispatched: number; pending: number;
    avgTat: number | null; within48: number; tatCount: number;
  };
  const userPerf = useMemo<UserPerf[]>(() => {
    const m = new Map<string, UserPerf>();
    const ensure = (k: string) => {
      let v = m.get(k);
      if (!v) {
        v = { name: k, grn: 0, qc: 0, dispatched: 0, pending: 0, avgTat: null, within48: 0, tatCount: 0 };
        m.set(k, v);
      }
      return v;
    };
    const sums = new Map<string, number>();
    filtered.forEach((r) => {
      if (r.grnBy) {
        const v = ensure(r.grnBy);
        v.grn += 1;
        if (/^dispatched$/i.test(r.remark)) v.dispatched += 1;
        else v.pending += 1;
        const t = tatHours(r.receivedDate, r.grnDateTime);
        if (t !== null) {
          sums.set(r.grnBy, (sums.get(r.grnBy) ?? 0) + t);
          v.tatCount += 1;
          if (t <= 48) v.within48 += 1;
        }
      }
      if (r.qcPerson) ensure(r.qcPerson).qc += 1;
    });
    for (const [k, v] of m) v.avgTat = v.tatCount ? (sums.get(k) ?? 0) / v.tatCount : null;
    return Array.from(m.values()).sort((a, b) => (b.grn + b.qc) - (a.grn + a.qc));
  }, [filtered]);

  const handleDownload = () => {
    const csv = toCSV(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mum-crossdock-${tab}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="flex">
        {/* Sidebar */}
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r bg-card lg:flex">
          <div className="flex h-16 items-center gap-2 border-b px-5">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Boxes className="size-5" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-semibold">CrossDock</div>
              <div className="text-[11px] text-muted-foreground">MUM Operations</div>
            </div>
          </div>
          <nav className="flex-1 space-y-1 p-3 text-sm">
            <p className="px-2 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Menu</p>
            <NavItem icon={<LayoutDashboard className="size-4" />} active={nav === "overview"} onClick={() => setNav("overview")}>Dashboard</NavItem>
            <NavItem icon={<Users className="size-4" />} active={nav === "users"} onClick={() => setNav("users")}>User Performance</NavItem>
            <NavItem icon={<Activity className="size-4" />} active={nav === "tat"} onClick={() => setNav("tat")}>TAT Tracker</NavItem>
          </nav>
          <div className="m-3 rounded-xl bg-primary/95 p-4 text-primary-foreground">
            <div className="text-xs opacity-80">48-hour SLA</div>
            <div className="mt-1 text-2xl font-semibold">{within48Pct.toFixed(0)}%</div>
            <div className="mt-1 text-[11px] opacity-80">{within48} of {tats.length} POs within SLA</div>
          </div>
        </aside>

        {/* Main */}
        <main className="min-w-0 flex-1">
          {/* Top header */}
          <header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur md:px-8">
            <div className="relative max-w-md flex-1">
              <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search PO, invoice, vendor…"
                className="h-9 pl-9"
              />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
                <TabsList className="h-9">
                  <TabsTrigger value="all">All</TabsTrigger>
                  <TabsTrigger value="May-2026">May 2026</TabsTrigger>
                  <TabsTrigger value="Jun-2026">Jun 2026</TabsTrigger>
                </TabsList>
              </Tabs>
              <Button variant="outline" size="icon" className="size-9" onClick={load} disabled={loading} aria-label="Refresh">
                <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
              <Button variant="outline" size="icon" className="size-9" aria-label="Notifications"><Bell className="size-4" /></Button>
              <Button size="sm" onClick={handleDownload} className="h-9">
                <Download className="mr-2 size-4" /> Export
              </Button>
            </div>
          </header>

          <div className="space-y-6 p-4 md:p-8">
            {/* Page title */}
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-primary">Operations Analytics</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">
                MUM Cross Dock Performance Report
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                GRN · QC · TAT tracking for inbound POs (48-hour dispatch SLA)
              </p>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <KpiCard featured icon={<Package className="size-4" />} label="Total POs" value={total.toString()} sub={`${filtered.length} after filters`} />
              <KpiCard icon={<CheckCircle2 className="size-4" />} label="Dispatched (Closed)" value={dispatched.toString()}
                sub={total ? `${((dispatched / total) * 100).toFixed(1)}% closure` : "—"} />
              <KpiCard icon={<Clock className="size-4" />} label="Open / Pending" value={pending.toString()} sub="QC, Migo, STO, etc." accent="warn" />
              <KpiCard icon={<TrendingUp className="size-4" />} label="Avg TAT (Recv→GRN)"
                value={avgTat === null ? "—" : fmtHrs(avgTat)}
                sub={`${within48Pct.toFixed(0)}% within 48h`} accent={within48Pct >= 80 ? "ok" : "warn"} />
            </div>

            {nav === "overview" && (
              <>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <Card className="lg:col-span-1">
                    <CardHeader><CardTitle className="text-base">Remark Distribution</CardTitle></CardHeader>
                    <CardContent className="h-72">
                      <ResponsiveContainer>
                        <PieChart>
                          <Pie data={remarkData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                            {remarkData.map((d) => (<Cell key={d.name} fill={colorFor(d.name)} />))}
                          </Pie>
                          <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                  <Card className="lg:col-span-2">
                    <CardHeader><CardTitle className="text-base">GRN Performance by User</CardTitle></CardHeader>
                    <CardContent className="h-72">
                      <ResponsiveContainer>
                        <BarChart data={grnByData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                          <YAxis tick={{ fontSize: 12 }} />
                          <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
                          <Bar dataKey="dispatched" stackId="a" fill="var(--chart-2)" name="Dispatched" radius={[4,4,0,0]} />
                          <Bar dataKey="pending" stackId="a" fill="var(--chart-1)" name="Pending" radius={[4,4,0,0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader><CardTitle className="text-base">Daily Receiving vs Dispatched</CardTitle></CardHeader>
                  <CardContent className="h-80">
                    <ResponsiveContainer>
                      <LineChart data={dailyData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line type="monotone" dataKey="received" stroke="var(--chart-3)" strokeWidth={2} name="Received" dot={false} />
                        <Line type="monotone" dataKey="dispatched" stroke="var(--primary)" strokeWidth={2} name="Dispatched" dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </>
            )}

            {nav === "users" && (
              <>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <Card>
                    <CardHeader><CardTitle className="text-base">GRN POs by User</CardTitle></CardHeader>
                    <CardContent className="h-72">
                      <ResponsiveContainer>
                        <BarChart data={userPerf.filter(u => u.grn).slice(0, 12)}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 12 }} />
                          <Tooltip />
                          <Bar dataKey="grn" fill="var(--primary)" name="GRN" radius={[6,6,0,0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader><CardTitle className="text-base">QC POs by Person</CardTitle></CardHeader>
                    <CardContent className="h-72">
                      <ResponsiveContainer>
                        <BarChart data={qcByData.slice(0, 12)} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis type="number" tick={{ fontSize: 12 }} />
                          <YAxis dataKey="name" type="category" width={90} tick={{ fontSize: 12 }} />
                          <Tooltip />
                          <Bar dataKey="value" fill="var(--chart-3)" name="POs QC'd" radius={[0,6,6,0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">User-wise Performance (GRN & QC)</CardTitle>
                      <Badge variant="secondary">{userPerf.length} users</Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-auto rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>User</TableHead>
                            <TableHead className="text-right">GRN POs</TableHead>
                            <TableHead className="text-right">QC POs</TableHead>
                            <TableHead className="text-right">Dispatched</TableHead>
                            <TableHead className="text-right">Pending</TableHead>
                            <TableHead className="text-right">Avg TAT</TableHead>
                            <TableHead className="text-right">Within 48h</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {userPerf.map((u) => {
                            const pct = u.tatCount ? (u.within48 / u.tatCount) * 100 : 0;
                            return (
                              <TableRow key={u.name}>
                                <TableCell className="font-medium">{u.name}</TableCell>
                                <TableCell className="text-right">{u.grn}</TableCell>
                                <TableCell className="text-right">{u.qc}</TableCell>
                                <TableCell className="text-right text-emerald-600">{u.dispatched}</TableCell>
                                <TableCell className="text-right text-amber-600">{u.pending}</TableCell>
                                <TableCell className="text-right">{fmtHrs(u.avgTat)}</TableCell>
                                <TableCell className="text-right">
                                  <Badge variant={pct >= 80 ? "default" : "secondary"}>
                                    {u.tatCount ? `${pct.toFixed(0)}%` : "—"}
                                  </Badge>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                          {!userPerf.length && (
                            <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No user data for current filters.</TableCell></TableRow>
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </>
            )}

            {nav === "tat" && (
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <CardTitle className="text-base">TAT & PO Tracker</CardTitle>
                    <Badge variant="secondary">{filtered.length} rows</Badge>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-4">
                    <Select value={remarkFilter} onValueChange={setRemarkFilter}>
                      <SelectTrigger><SelectValue placeholder="Remark" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All remarks</SelectItem>
                        {remarkOptions.map((r) => (<SelectItem key={r} value={r}>{r}</SelectItem>))}
                      </SelectContent>
                    </Select>
                    <Select value={grnByFilter} onValueChange={setGrnByFilter}>
                      <SelectTrigger><SelectValue placeholder="GRN By" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All GRN users</SelectItem>
                        {grnByOptions.map((r) => (<SelectItem key={r} value={r}>{r}</SelectItem>))}
                      </SelectContent>
                    </Select>
                    <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                    <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="overflow-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>SAP PO</TableHead>
                          <TableHead>Vendor</TableHead>
                          <TableHead>Brand</TableHead>
                          <TableHead>Dest.</TableHead>
                          <TableHead>Received</TableHead>
                          <TableHead>QC</TableHead>
                          <TableHead>GRN</TableHead>
                          <TableHead>Recv→QC</TableHead>
                          <TableHead>Recv→GRN</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {loading && (<TableRow><TableCell colSpan={10} className="py-8 text-center text-muted-foreground">Loading…</TableCell></TableRow>)}
                        {!loading && filtered.slice(0, 300).map((r, i) => {
                          const tQc = tatHours(r.receivedDate, r.qcDateTime);
                          const tGrn = tatHours(r.receivedDate, r.grnDateTime);
                          const slaBad = tGrn !== null && tGrn > 48;
                          const isDispatched = /^dispatched$/i.test(r.remark);
                          return (
                            <TableRow key={`${r.source}-${r.srNo}-${i}`}>
                              <TableCell className="font-mono text-xs">{r.sapPo}</TableCell>
                              <TableCell className="max-w-[180px] truncate">{r.vendor}</TableCell>
                              <TableCell>{r.brand}</TableCell>
                              <TableCell>{r.destination}</TableCell>
                              <TableCell className="text-xs">{r.date}</TableCell>
                              <TableCell className="text-xs">{r.qcDate || "—"} {r.qcPerson && <span className="text-muted-foreground">· {r.qcPerson}</span>}</TableCell>
                              <TableCell className="text-xs">{r.grnDate || "—"} {r.grnBy && <span className="text-muted-foreground">· {r.grnBy}</span>}</TableCell>
                              <TableCell className="text-xs">{fmtHrs(tQc)}</TableCell>
                              <TableCell className={`text-xs ${slaBad ? "text-destructive font-medium" : ""}`}>{fmtHrs(tGrn)}</TableCell>
                              <TableCell>
                                <Badge
                                  variant={isDispatched ? "default" : "secondary"}
                                  style={!isDispatched ? { backgroundColor: "color-mix(in oklab, " + colorFor(r.remark) + " 20%, transparent)", color: "var(--foreground)" } : undefined}
                                >
                                  {r.remark}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                        {!loading && filtered.length === 0 && (
                          <TableRow><TableCell colSpan={10} className="py-8 text-center text-muted-foreground">No rows match filters.</TableCell></TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  {filtered.length > 300 && (
                    <p className="mt-2 text-xs text-muted-foreground">Showing first 300 of {filtered.length} rows. Use Export for full CSV.</p>
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Footer */}
          <footer className="mt-8 border-t bg-card px-4 py-6 md:px-8">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <div className="flex size-6 items-center justify-center rounded bg-primary text-primary-foreground"><Boxes className="size-3.5" /></div>
                <span>MUM Cross Dock Performance · Data sourced live from Google Sheets</span>
              </div>
              <div>© {new Date().getFullYear()} CrossDock Operations</div>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}

function NavItem({
  icon, active, onClick, children,
}: { icon: React.ReactNode; active?: boolean; onClick?: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
        active ? "bg-primary text-primary-foreground shadow-sm" : "text-foreground/70 hover:bg-muted"
      }`}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
}

function KpiCard({
  icon, label, value, sub, accent, featured,
}: {
  icon: React.ReactNode; label: string; value: string; sub?: string;
  accent?: "ok" | "warn"; featured?: boolean;
}) {
  const tone =
    accent === "ok" ? "text-emerald-600" :
    accent === "warn" ? "text-amber-600" :
    featured ? "text-primary-foreground" : "text-foreground";
  const cardCls = featured
    ? "bg-primary text-primary-foreground border-primary"
    : "bg-card";
  const subCls = featured ? "text-primary-foreground/70" : "text-muted-foreground";
  return (
    <Card className={cardCls}>
      <CardContent className="p-5">
        <div className={`flex items-center justify-between text-sm ${featured ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
          <span>{label}</span>
          <span className={featured ? "text-primary-foreground" : tone}>{icon}</span>
        </div>
        <div className={`mt-2 text-3xl font-semibold tracking-tight ${tone}`}>{value}</div>
        {sub && <div className={`mt-1 text-xs ${subCls}`}>{sub}</div>}
      </CardContent>
    </Card>
  );
}
