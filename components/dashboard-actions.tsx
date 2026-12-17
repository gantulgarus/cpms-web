"use client";

import Link from "next/link";
import { ArrowRight, Building2, ClipboardCheck, Search, Stamp } from "lucide-react";
import { DashboardCount } from "@/components/dashboard-count";
import { cn } from "@/lib/utils";
import type { Me } from "@/lib/api/use-me";
import type { QueueCounts } from "@/lib/api/types";

export function DashboardActions({ me, counts, loading }: {
  me: Me;
  counts?: QueueCounts;
  loading: boolean;
}) {
  const actions: {
    title: string;
    detail: string;
    href: string;
    actionLabel: string;
    count?: number;
    counted?: boolean;
    icon: typeof Search;
  }[] = [];

  if (me.canEditPlan) actions.push({
    title: "Барилгын ажлаа бэлтгэх",
    detail: "Ажил, тоо хэмжээ, хугацаа, хариуцах хүмүүсээ тохируулна.",
    href: "/blocks",
    actionLabel: "Барилга сонгох",
    icon: Building2,
  });
  if (me.canInspect) actions.push({
    title: "Гүйцэтгэл батлах",
    detail: "Шалгагдсан гүйцэтгэлийг хянаж батална.",
    href: "/queue?type=approval",
    actionLabel: "Батлах ажлуудыг нээх",
    count: counts?.approval,
    counted: true,
    icon: Stamp,
  });
  if (me.canCheck) actions.push({
    title: "Гүйцэтгэл шалгах",
    detail: "Талбай дээр хийсэн ажлыг шалгана.",
    href: "/queue?type=check",
    actionLabel: "Шалгах ажлуудыг нээх",
    count: counts?.check,
    counted: true,
    icon: Search,
  });
  if (me.canReportProgress) actions.push({
    title: "Хийсэн ажлаа бүртгэх",
    detail: "Ажлаа сонгоод хийсэн хэмжээ болон зургаа оруулна.",
    href: "/my-work",
    actionLabel: "Ажлаа сонгох",
    icon: ClipboardCheck,
  });
  if (!actions.length) actions.push({
    title: "Барилгын явц харах",
    detail: "Барилга сонгож гүйцэтгэл, хугацаа, тайланг харна.",
    href: "/blocks",
    actionLabel: "Барилга сонгох",
    icon: Building2,
  });

  return (
    <section aria-labelledby="dashboard-actions-heading">
      <h2 id="dashboard-actions-heading" className="mb-3 font-medium">Хийх ажлаа сонгоно уу</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {actions.map((action) => {
          const pending = typeof action.count === "number" && action.count > 0;
          const Icon = action.icon;
          return (
            <Link key={action.title} href={action.href} className={cn(
              "group flex h-full flex-col gap-3 rounded-xl border bg-card p-5 text-card-foreground transition-colors hover:border-primary/40 hover:bg-accent/30 focus-visible:outline-2 focus-visible:outline-ring",
              pending && "border-amber-500/40",
            )}>
              <div className="flex items-center gap-2 font-medium"><Icon className="text-muted-foreground size-4" aria-hidden="true" />{action.title}</div>
              {action.counted && <div className={cn("flex items-baseline gap-2", pending ? "text-amber-800 dark:text-amber-400" : "text-muted-foreground")}>
                <span className="text-4xl leading-none font-semibold tracking-tight"><DashboardCount value={action.count} loading={loading} /></span><span className="text-sm">ажил</span>
              </div>}
              <p className="text-muted-foreground text-sm">{action.detail}</p>
              <span className="mt-auto flex items-center justify-between border-t pt-3 text-sm font-medium">{action.actionLabel}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
