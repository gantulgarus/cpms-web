"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Clock3, LogIn, LogOut } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { ErrorState, LoadingRows } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { contractors } from "@/lib/api/endpoints";
import { request } from "@/lib/api/client";
import type { Contractor, ContractorAttendance, ListEnvelope } from "@/lib/api/types";
import { useMe } from "@/lib/api/use-me";

function projectToday() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ulaanbaatar", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function time(value: string | null) {
  return value ? new Intl.DateTimeFormat("mn-MN", { timeZone: "Asia/Ulaanbaatar", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "—";
}

export default function AttendancePage() {
  const qc = useQueryClient();
  const { me } = useMe();
  const isContractor = me?.role === "contractor";
  const canManage = Boolean(me?.canManageContractors);
  const [date, setDate] = useState(projectToday);
  const [contractorId, setContractorId] = useState("");
  const companyQuery = useQuery({ queryKey: ["contractors"], queryFn: () => contractors.list(), enabled: canManage });
  const listQuery = useQuery({
    queryKey: ["attendance", date, isContractor ? me?.contractorId : contractorId],
    queryFn: () => request<ListEnvelope<ContractorAttendance>>("GET", "/attendance", { query: { date, contractorId: contractorId || undefined } }),
    enabled: Boolean(date),
  });
  const activeRecord = listQuery.data?.data?.find((row) => isContractor ? row.contractorId === me?.contractorId : row.contractorId === contractorId);
  const mutate = useMutation({
    mutationFn: (kind: "check-in" | "check-out") => request<{ data: ContractorAttendance }>("POST", `/attendance/${kind}`, { body: { date, contractorId: contractorId || undefined } }),
    onSuccess: (_row, kind) => {
      toast.success(kind === "check-in" ? "Ирсэн цаг бүртгэгдлээ" : "Тарсан цаг бүртгэгдлээ");
      qc.invalidateQueries({ queryKey: ["attendance", date] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const canRecord = isContractor || canManage;
  const selected = isContractor || Boolean(contractorId);
  const isToday = date === projectToday();

  return <div>
    <PageHeader title="Ирцийн бүртгэл" description="Өглөө ирэхдээ ирсэн цагаа, ажил дуусахдаа тарсан цагаа бүртгэнэ." />

    <Card className="mb-5 p-4 sm:p-5">
      <div className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <label className="block space-y-1.5 text-sm"><span>Огноо</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="border-input bg-background h-10 w-full rounded-md border px-3" /></label>
        {canManage && <label className="block space-y-1.5 text-sm"><span>Гүйцэтгэгч</span><select value={contractorId} onChange={(e) => setContractorId(e.target.value)} className="border-input bg-background h-10 w-full rounded-md border px-3"><option value="">Гүйцэтгэгч сонгох…</option>{(companyQuery.data?.data ?? []).map((company: Contractor) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></label>}
        {canRecord && <div className="flex flex-wrap gap-2">
          <Button disabled={!isToday || !selected || mutate.isPending || Boolean(activeRecord?.checkInAt)} onClick={() => mutate.mutate("check-in")}><LogIn className="mr-2 size-4" />Ирсэн</Button>
          <Button variant="outline" disabled={!isToday || !selected || mutate.isPending || !activeRecord?.checkInAt || Boolean(activeRecord?.checkOutAt)} onClick={() => mutate.mutate("check-out")}><LogOut className="mr-2 size-4" />Тарсан</Button>
        </div>}
      </div>
      {canRecord && !isToday && <p className="text-muted-foreground mt-3 text-sm">Ирсэн, тарсан цагийг зөвхөн тухайн өдөрт нь бүртгэнэ. Өмнөх өдрийн мэдээллийг харах боломжтой.</p>}
      {canManage && !contractorId && <p className="text-muted-foreground mt-3 text-sm">Цаг бүртгэх эсвэл тухайн гүйцэтгэгчийн бүртгэлийг харахын тулд сонгоно уу.</p>}
      {activeRecord && <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 rounded-md bg-muted/50 px-3 py-2.5 text-sm"><span><span className="text-muted-foreground">Ирсэн: </span><strong>{time(activeRecord.checkInAt)}</strong></span><span><span className="text-muted-foreground">Тарсан: </span><strong>{time(activeRecord.checkOutAt)}</strong></span>{!activeRecord.checkOutAt && <span className="text-amber-700">Ажиллаж байна</span>}</div>}
    </Card>

    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 border-b px-4 py-3 font-medium"><Clock3 className="size-4" />{date} · Ирц</div>
      {listQuery.isLoading ? <div className="p-4"><LoadingRows /></div> : listQuery.isError ? <div className="p-4"><ErrorState message={listQuery.error.message} onRetry={() => listQuery.refetch()} /></div> : (listQuery.data?.data.length ?? 0) === 0 ? <div className="text-muted-foreground px-4 py-10 text-center text-sm">Энэ өдөр ирц бүртгэгдээгүй байна.</div> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-muted-foreground border-b text-left"><th className="px-4 py-3 font-medium">Гүйцэтгэгч</th><th className="px-4 py-3 font-medium">Ирсэн цаг</th><th className="px-4 py-3 font-medium">Тарсан цаг</th><th className="px-4 py-3 font-medium">Төлөв</th></tr></thead><tbody>{listQuery.data?.data.map((row) => <tr key={row.id} className="border-b last:border-0"><td className="px-4 py-3 font-medium">{row.contractorName}</td><td className="px-4 py-3 tabular-nums">{time(row.checkInAt)}</td><td className="px-4 py-3 tabular-nums">{time(row.checkOutAt)}</td><td className="px-4 py-3">{row.checkOutAt ? "Дууссан" : "Ажиллаж байна"}</td></tr>)}</tbody></table></div>}
    </Card>
  </div>;
}
