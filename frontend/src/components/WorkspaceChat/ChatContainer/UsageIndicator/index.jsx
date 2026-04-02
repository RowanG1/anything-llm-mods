import { useEffect, useMemo, useState } from "react";
import Workspace from "@/models/workspace";
import { useParams } from "react-router-dom";
import { Coins, Pulse, Stack } from "@phosphor-icons/react";
import { numberWithCommas } from "@/utils/numbers";

const WINDOW_OPTIONS = [
  { id: "all", label: "All time" },
  { id: "24h", label: "24h" },
  { id: "7d", label: "7d" },
  { id: "30d", label: "30d" },
];

function formatCurrency(value = 0, currency = "AUD") {
  if (!Number.isFinite(value) || value === 0) {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(0);
  }

  const abs = Math.abs(value);
  const maximumFractionDigits =
    abs >= 1 ? 2 : abs >= 0.01 ? 4 : abs >= 0.001 ? 5 : 6;

  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits,
  }).format(value);
}

export default function UsageIndicator({ workspace, refreshKey }) {
  const { threadSlug = null } = useParams();
  const [selectedWindow, setSelectedWindow] = useState("all");
  const [usage, setUsage] = useState(null);
  const [scope, setScope] = useState(threadSlug ? "thread" : "workspace");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function fetchUsage() {
      if (!workspace?.slug) return;
      setLoading(true);

      const result = threadSlug
        ? await Workspace.threads.usageSummary(workspace.slug, threadSlug)
        : await Workspace.usageSummary(workspace.slug);

      if (cancelled) return;
      setUsage(result?.usage || null);
      setScope(result?.scope || (threadSlug ? "thread" : "workspace"));
      setLoading(false);
    }

    fetchUsage();
    return () => {
      cancelled = true;
    };
  }, [workspace?.slug, threadSlug, refreshKey]);

  const summary = useMemo(
    () => usage?.windows?.[selectedWindow] || null,
    [usage, selectedWindow]
  );

  const title = scope === "thread" ? "Thread usage" : "Workspace usage";
  const hasAnyUsage = (summary?.chatCount || 0) > 0;
  const hasPartialPricing =
    summary && summary.unpricedChats > 0 && summary.pricedChats > 0;
  const hasNoPricing =
    summary && summary.chatCount > 0 && summary.pricedChats === 0;
  let subcopy = "Calculating token and cost usage.";

  if (!loading) {
    if (!hasAnyUsage) {
      subcopy = "No tracked token usage yet for this scope.";
    } else if (hasNoPricing) {
      subcopy =
        "Token counts are available, but cost pricing is not mapped for the model/provider used.";
    } else if (hasPartialPricing) {
      subcopy = `Partial estimate. ${summary.unpricedChats} chat${summary.unpricedChats === 1 ? "" : "s"} could not be priced.`;
    } else {
      subcopy = `AUD converted from USD using RBA published rate (${usage?.fx?.publishedAt}).`;
    }
  }

  return (
    <div className="sticky top-0 z-10 px-4 pt-4 md:px-6 md:pt-5">
      <div className="rounded-2xl border border-white/10 bg-theme-bg-primary/85 backdrop-blur supports-[backdrop-filter]:bg-theme-bg-primary/75 shadow-sm">
        <div className="flex flex-col gap-4 p-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-theme-text-secondary">
              <Coins size={16} weight="duotone" />
              <p className="text-xs uppercase tracking-[0.18em]">{title}</p>
            </div>
            <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1">
              <p className="text-xl font-semibold text-theme-text-primary">
                {loading
                  ? "Loading..."
                  : formatCurrency(summary?.estimatedCostAud || 0, "AUD")}
              </p>
              {!loading && !hasNoPricing && (
                <p className="text-sm text-theme-text-secondary">
                  {formatCurrency(summary?.estimatedCostUsd || 0, "USD")} USD
                </p>
              )}
            </div>
            <p className="mt-2 text-xs text-theme-text-secondary">{subcopy}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {WINDOW_OPTIONS.map((option) => {
              const isActive = selectedWindow === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setSelectedWindow(option.id)}
                  className={`rounded-full px-3 py-1.5 text-xs transition-colors ${
                    isActive
                      ? "bg-theme-primary text-white"
                      : "bg-white/5 text-theme-text-secondary hover:bg-white/10"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-px border-t border-white/10 bg-white/10 md:grid-cols-3">
          <MetricCell
            icon={<Stack size={16} weight="duotone" />}
            label="Total tokens"
            value={
              loading ? "..." : numberWithCommas(summary?.totalTokens || 0)
            }
            helper={
              loading
                ? ""
                : `${numberWithCommas(summary?.promptTokens || 0)} in · ${numberWithCommas(summary?.completionTokens || 0)} out`
            }
          />
          <MetricCell
            icon={<Pulse size={16} weight="duotone" />}
            label="Priced chats"
            value={
              loading ? "..." : numberWithCommas(summary?.pricedChats || 0)
            }
            helper={
              loading
                ? ""
                : `${numberWithCommas(summary?.chatCount || 0)} total chats`
            }
          />
          <MetricCell
            label="Top model"
            value={
              loading
                ? "..."
                : summary?.modelBreakdown?.[0]?.model || "Unavailable"
            }
            helper={
              loading
                ? ""
                : summary?.modelBreakdown?.[0]
                  ? formatCurrency(
                      summary.modelBreakdown[0].estimatedCostAud,
                      "AUD"
                    )
                  : "No priced usage yet"
            }
          />
        </div>
      </div>
    </div>
  );
}

function MetricCell({ icon = null, label, value, helper }) {
  return (
    <div className="bg-theme-bg-primary/90 px-4 py-3">
      <div className="flex items-center gap-2 text-xs text-theme-text-secondary">
        {icon}
        <p>{label}</p>
      </div>
      <p className="mt-1 truncate text-sm font-medium text-theme-text-primary">
        {value}
      </p>
      <p className="mt-1 truncate text-xs text-theme-text-secondary">
        {helper}
      </p>
    </div>
  );
}
