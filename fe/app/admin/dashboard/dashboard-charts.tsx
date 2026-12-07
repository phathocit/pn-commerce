"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ECharts, EChartsOption } from "echarts";
import type { AdminDashboardSummary } from "@/lib/api/admin-dashboard";

const money = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value);
const shortDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
const statusNames: Record<string, string> = { PENDING: "Chờ xác nhận", CONFIRMED: "Đã xác nhận", SHIPPING: "Đang giao", COMPLETED: "Hoàn tất", CANCELLED: "Đã hủy" };
const statusColors: Record<string, string> = { PENDING: "#f59e0b", CONFIRMED: "#1769aa", SHIPPING: "#8b5cf6", COMPLETED: "#10b981", CANCELLED: "#94a3b8" };
const darkStatusColors: Record<string, string> = { PENDING: "#c6a96c", CONFIRMED: "#91aebe", SHIPPING: "#aa9ac2", COMPLETED: "#93b39a", CANCELLED: "#858a80" };

function useAdminDarkTheme() {
  const [isDark, setIsDark] = useState(false);
  useEffect(() => {
    const shell = document.getElementById("admin-shell");
    if (!shell) return;
    const updateTheme = () => setIsDark(shell.dataset.adminTheme === "dark");
    updateTheme();
    const observer = new MutationObserver(updateTheme);
    observer.observe(shell, { attributes: true, attributeFilter: ["data-admin-theme"] });
    return () => observer.disconnect();
  }, []);
  return isDark;
}

function EChart({ option, label, className = "" }: { option: EChartsOption; label: string; className?: string }) {
  const elementRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ECharts | null>(null);
  const optionRef = useRef(option);
  const darkThemeRef = useRef(false);
  const isDark = useAdminDarkTheme();

  useEffect(() => {
    optionRef.current = option;
  }, [option]);

  useEffect(() => {
    darkThemeRef.current = isDark;
  }, [isDark]);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    void import("echarts").then((echarts) => {
      if (cancelled || !elementRef.current) return;
      const chart = echarts.init(element, undefined, { renderer: "svg" });
      chartRef.current = chart;
      const setCurrentOption = (next: EChartsOption) => {
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const dark = darkThemeRef.current;
        const tooltip = Array.isArray(next.tooltip) ? next.tooltip[0] : next.tooltip;
        chart.setOption({
          ...next,
          animation: !reduceMotion,
          tooltip: {
            ...tooltip,
            backgroundColor: dark ? "#30332e" : "#ffffff",
            borderColor: dark ? "#4b5048" : "#e2e8f0",
            textStyle: { color: dark ? "#dedfd9" : "#1f2937" },
          },
        }, { notMerge: true });
      };
      setCurrentOption(optionRef.current);
      observer = new ResizeObserver(() => chart.resize());
      observer.observe(element);
    });
    return () => {
      cancelled = true;
      observer?.disconnect();
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tooltip = Array.isArray(option.tooltip) ? option.tooltip[0] : option.tooltip;
    chart.setOption({
      ...option,
      animation: !reduceMotion,
      tooltip: {
        ...tooltip,
        backgroundColor: isDark ? "#30332e" : "#ffffff",
        borderColor: isDark ? "#4b5048" : "#e2e8f0",
        textStyle: { color: isDark ? "#dedfd9" : "#1f2937" },
      },
    }, { notMerge: true });
  }, [option, isDark]);

  return <div ref={elementRef} role="img" aria-label={label} className={`min-w-0 w-full ${className || "min-h-[135px] flex-1"}`} />;
}

export function RevenueChart({ points }: { points: AdminDashboardSummary["dailyRevenue"] }) {
  const isDark = useAdminDarkTheme();
  const hasData = points.some((point) => point.revenue > 0);
  const axis = isDark ? "#555a50" : "#e2e8f0";
  const grid = isDark ? "#3b3f38" : "#edf1f6";
  const label = isDark ? "#989c91" : "#94a3b8";
  const accent = isDark ? "#98b47a" : "#2141c8";
  const option = useMemo<EChartsOption>(() => ({
    animationDuration: 1000,
    animationDurationUpdate: 1000,
    animationEasing: "cubicOut",
    grid: { left: 10, right: 12, top: 20, bottom: 24, containLabel: true },
    tooltip: { trigger: "axis", confine: true, axisPointer: { type: "line", snap: true }, valueFormatter: (value) => money(Number(value)) },
    xAxis: { type: "category", boundaryGap: false, data: points.map((point) => point.date), axisTick: { show: false }, axisLine: { lineStyle: { color: axis } }, axisLabel: { color: label, fontSize: 10, hideOverlap: true, formatter: shortDate } },
    yAxis: { type: "value", min: 0, splitNumber: 3, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: label, fontSize: 9, formatter: (value: number) => value >= 1_000_000 ? `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}tr` : value >= 1000 ? `${Math.round(value / 1000)}k` : `${value}` }, splitLine: { lineStyle: { color: grid, type: "dashed" } } },
    series: [{ name: "Doanh thu", type: "line", smooth: 0.28, showSymbol: false, data: points.map((point) => point.revenue), lineStyle: { color: accent, width: 3, cap: "round" }, itemStyle: { color: accent }, areaStyle: { color: accent, opacity: isDark ? 0.08 : 0.12 }, emphasis: { focus: "series", scale: 1.3 } }],
    graphic: !hasData ? [{ type: "text", left: "center", top: "middle", style: { text: "Chưa ghi nhận thanh toán trong kỳ", fill: label, fontSize: 11 } }] : undefined,
  }), [points, hasData, axis, label, grid, accent, isDark]);
  return <EChart option={option} label="Doanh thu đã thanh toán theo ngày" />;
}

export function DailyOrdersChart({ points }: { points: AdminDashboardSummary["dailyOrders"] }) {
  const isDark = useAdminDarkTheme();
  const hasData = points.some((point) => point.count > 0);
  const axis = isDark ? "#555a50" : "#e2e8f0";
  const grid = isDark ? "#3b3f38" : "#edf1f6";
  const label = isDark ? "#989c91" : "#94a3b8";
  const accent = isDark ? "#8da896" : "#18a6a0";
  const option = useMemo<EChartsOption>(() => ({
    animationDuration: 1000,
    animationDurationUpdate: 1000,
    animationEasing: "cubicOut",
    grid: { left: 10, right: 10, top: 20, bottom: 24, containLabel: true },
    tooltip: { trigger: "axis", confine: true, axisPointer: { type: "shadow" }, formatter: "{b}<br/>Số đơn: <b>{c}</b>" },
    xAxis: { type: "category", data: points.map((point) => point.date), axisTick: { show: false }, axisLine: { lineStyle: { color: axis } }, axisLabel: { color: label, fontSize: 10, hideOverlap: true, formatter: shortDate } },
    yAxis: { type: "value", min: 0, minInterval: 1, splitNumber: 3, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: label, fontSize: 9 }, splitLine: { lineStyle: { color: grid, type: "dashed" } } },
    series: [{ name: "Số đơn", type: "bar", data: points.map((point) => point.count), barMaxWidth: 24, itemStyle: { color: accent, borderRadius: [3, 3, 0, 0] }, emphasis: { itemStyle: { color: accent, shadowBlur: 5, shadowColor: "rgba(0,0,0,.16)" } } }],
    graphic: !hasData ? [{ type: "text", left: "center", top: "middle", style: { text: "Chưa có đơn hàng trong kỳ", fill: label, fontSize: 11 } }] : undefined,
  }), [points, hasData, axis, label, grid, accent, isDark]);
  return <EChart option={option} label="Số đơn được tạo theo ngày" />;
}

export function OrderStatusChart({ rows, total }: { rows: Array<[string, number]>; total: number }) {
  const isDark = useAdminDarkTheme();
  const hasData = rows.some(([, count]) => count > 0);
  const colors = isDark ? darkStatusColors : statusColors;
  const option = useMemo<EChartsOption>(() => ({
    animationDuration: 1000,
    animationDurationUpdate: 1000,
    animationEasing: "cubicOut",
    tooltip: { show: hasData, trigger: "item", confine: true, formatter: "{b}<br/><b>{c}</b> đơn · {d}%" },
    series: [{
      name: "Trạng thái đơn", type: "pie", radius: ["62%", "88%"], center: ["50%", "50%"],
      avoidLabelOverlap: true, label: { show: false }, labelLine: { show: false },
      itemStyle: { borderColor: isDark ? "#242622" : "#ffffff", borderWidth: 3, borderRadius: 3 },
      emphasis: { scale: true, scaleSize: isDark ? 3 : 5, focus: "self", itemStyle: { shadowBlur: 6, shadowColor: "rgba(0,0,0,.18)" } },
      data: hasData ? rows.filter(([, count]) => count > 0).map(([status, count]) => ({ name: statusNames[status] ?? status, value: count, itemStyle: { color: colors[status] ?? "#858a80" } })) : [{ name: "Chưa có đơn", value: 1, itemStyle: { color: isDark ? "#3b3f38" : "#e2e8f0" } }],
    }],
  }), [rows, hasData, colors, isDark]);
  return <div className="flex min-h-0 flex-1 items-center gap-3 px-3 py-2">
    <div className="relative h-28 w-28 shrink-0"><EChart option={option} label={`Cơ cấu trạng thái của ${total} đơn hàng`} className="h-full min-h-0 flex-none" /><div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><strong className="text-lg leading-none text-slate-900">{total}</strong><span className="mt-1 text-xs text-slate-500">đơn</span></div></div>
    <ul className="min-w-0 flex-1 space-y-1.5 overflow-y-auto">
      {total > 0 ? rows.map(([status, count]) => <li key={status} className="flex items-center gap-1.5 text-xs"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: colors[status] ?? "#858a80" }} /><span className="min-w-0 flex-1 truncate text-slate-600">{statusNames[status] ?? status}</span><strong className="shrink-0 tabular-nums text-slate-800">{count} <span className="font-normal text-slate-400">({Math.round(count / total * 100)}%)</span></strong></li>) : <li className="text-center text-xs text-slate-500">Chưa có đơn trong kỳ này.</li>}
    </ul>
  </div>;
}
