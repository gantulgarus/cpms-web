"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Check, ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { siteEngineerAssignments, workItems } from "@/lib/api/endpoints";
import type { BlockSummary } from "@/lib/api/types";
import type { Me } from "@/lib/api/use-me";

interface SetupStep {
  title: string;
  done: boolean;
  detail: string;
  allowed: boolean;
  action?: () => void;
  href?: string;
  completedLabel?: string;
}

export function BlockSetupProgress({ blockId, totals, me, onAdd, onQuantities, onSchedule, onWork }: {
  blockId: string;
  totals: BlockSummary["totals"];
  me: Me;
  onAdd: () => void;
  onQuantities: () => void;
  onSchedule: () => void;
  onWork: () => void;
}) {
  const hasWork = totals.workItems > 0;
  const inspectors = useQuery({
    queryKey: ["work-items", blockId, { inspectorId: "none", pageSize: 1 }],
    queryFn: () => workItems.listForBlock(blockId, { inspectorId: "none", pageSize: 1 }),
    enabled: hasWork && me.canAssignInspectors,
  });
  const siteAssignments = useQuery({
    queryKey: ["site-engineer-assignments", blockId],
    queryFn: () => siteEngineerAssignments.forBlock(blockId),
    enabled: hasWork && me.canAssignInspectors,
  });
  const unassignedGroups = siteAssignments.isError ? undefined : siteAssignments.data?.groups.filter((group) => group.needsAssignment).length;
  const missingInspectors = inspectors.isError ? undefined : inspectors.data?.meta.total;
  const steps: SetupStep[] = [
    { title: "Ажил нэмэх", done: hasWork, detail: hasWork ? `${totals.workItems} ажил бүртгэгдсэн` : "Энэ барилгад хийгдэх ажлуудаа сонгоно.", allowed: me.canEditPlan, action: onAdd },
    { title: "Тоо хэмжээ оруулах", done: hasWork && totals.unmeasuredItems === 0, detail: totals.unmeasuredItems === undefined ? "Ажил бүрийн хийх хэмжээг шалгана." : `${totals.unmeasuredItems} ажилд тоо хэмжээ дутуу`, allowed: me.canEditPlan, action: onQuantities },
    { title: "Хугацаа төлөвлөх", done: hasWork && Boolean(totals.plannedStartDate && totals.plannedEndDate), detail: "Ажил эхлэх, дуусах огноогоо оруулна.", completedLabel: "Огноо бий · шалгах", allowed: me.canEditPlan, action: onSchedule },
    { title: "Гүйцэтгэгч оноох", done: hasWork && totals.unassignedItems === 0, detail: totals.unassignedItems === undefined ? "Ажлыг хийх гүйцэтгэгчээ сонгоно." : `${totals.unassignedItems} ажил гүйцэтгэгчгүй`, allowed: me.canManageContractors, href: `/blocks/${blockId}/assignments` },
    { title: "Талбайн инженер оноох", done: hasWork && unassignedGroups === 0, detail: siteAssignments.isError ? "Оноолтын мэдээлэл ирсэнгүй. Дахин шалгана уу." : unassignedGroups === undefined ? "Хийсэн ажлыг газар дээр нь шалгах инженерийг сонгоно." : `${unassignedGroups} дэд бүлэгт инженер дутуу`, allowed: me.canAssignInspectors, href: `/blocks/${blockId}/assignments#site-engineers` },
    { title: "Хяналтын инженер оноох", done: hasWork && missingInspectors === 0, detail: inspectors.isError ? "Оноолтын мэдээлэл ирсэнгүй. Дахин шалгана уу." : missingInspectors === undefined ? "Шалгагдсан гүйцэтгэлийг батлах инженерийг сонгоно." : `${missingInspectors} ажилд инженер дутуу`, allowed: me.canAssignInspectors, href: `/blocks/${blockId}/assignments#inspectors` },
  ];
  const completed = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done && step.allowed && (hasWork || step === steps[0]));

  function stepAction(step: SetupStep, label: string) {
    return step.href
      ? <Button nativeButton={false} render={<Link href={step.href} />}>{label}<ArrowRight className="size-4" /></Button>
      : <Button onClick={step.action}>{label}<ArrowRight className="size-4" /></Button>;
  }

  return (
    <Card className="mb-6 gap-4 p-4" aria-label="Барилгын бэлтгэл">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-medium">{next ? `Дараагийн алхам — ${next.title}` : "Барилгын бэлтгэл"}</h2>
          <p className="text-muted-foreground text-sm">{next ? next.detail : "Тохиргоогоо доороос шалгах эсвэл ажлын жагсаалтаа нээнэ үү."}</p>
        </div>
        {next ? stepAction(next, next.title) : <Button variant="outline" onClick={onWork}>Ажлын жагсаалт нээх<ArrowRight className="size-4" /></Button>}
      </div>
      <details className="border-t pt-3">
        <summary className="cursor-pointer text-sm">Бэлтгэлийн бүх алхам · {completed}/{steps.length} мэдээлэл бүртгэгдсэн</summary>
        <ol className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {steps.map((step, index) => {
            const content = <><span className="flex items-center gap-2 font-medium">{step.done ? <Check className="size-4 text-emerald-600" aria-label="Бүртгэгдсэн" /> : <span className="text-muted-foreground">{index + 1}.</span>}{step.title}</span><span className="text-muted-foreground mt-1 block text-xs">{step.done ? step.completedLabel ?? "Бүртгэгдсэн · өөрчлөх" : !hasWork && index > 0 ? "Эхлээд ажил нэмнэ үү." : step.detail}</span></>;
            const style = "block h-full w-full rounded-lg border p-3 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring";
            return <li key={step.title}>{step.allowed && (hasWork || index === 0)
              ? step.href ? <Link href={step.href} className={style}>{content}</Link> : <button type="button" className={style} onClick={step.action}>{content}</button>
              : <div className="h-full rounded-lg border p-3 text-sm">{content}{!step.allowed && !step.done && <p className="text-muted-foreground mt-1 text-xs">Хариуцсан ажилтнаар тохируулуулна.</p>}</div>}</li>;
          })}
        </ol>
      </details>
    </Card>
  );
}
