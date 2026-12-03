import { performance } from "node:perf_hooks";
import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

type CpuSample = { usage: NodeJS.CpuUsage; at: number };
type CgroupSample = { usageMicros: number; at: number; quotaCores: number };
const globalForOperations = globalThis as unknown as {
  __voceroProcessCpuSample?: CpuSample;
  __voceroCgroupCpuSample?: CgroupSample;
};

export type RuntimeOperations = {
  uptimeSeconds: number;
  cpuProcessPercent: number | null;
  cpuCgroupPercent: number | null;
  memoryRssBytes: number;
  memoryHeapUsedBytes: number;
  memoryCgroupCurrentBytes: number | null;
  memoryCgroupLimitBytes: number | null;
  databasePingMs: number | null;
  databaseConnections: number | null;
  databaseMaxConnections: number | null;
};

async function textoEn(path: string): Promise<string | null> {
  try {
    return (await readFile(path, "utf8")).trim();
  } catch {
    return null;
  }
}

function numeroFinito(value: string | null): number | null {
  if (!value || value === "max") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

async function metricasCgroup(now: number) {
  const memoryCurrentText = await textoEn("/sys/fs/cgroup/memory.current");
  const memoryLimitText = await textoEn("/sys/fs/cgroup/memory.max");
  const cpuMaxText = await textoEn("/sys/fs/cgroup/cpu.max");
  const cpuStatText = await textoEn("/sys/fs/cgroup/cpu.stat");

  let memoryCurrent = numeroFinito(memoryCurrentText);
  let memoryLimit = numeroFinito(memoryLimitText);
  let usageMicros: number | null = null;
  let quotaCores: number | null = null;

  if (cpuMaxText && cpuStatText) {
    const [quotaText, periodText] = cpuMaxText.split(/\s+/);
    const quota = numeroFinito(quotaText ?? null);
    const period = numeroFinito(periodText ?? null);
    const match = /^usage_usec\s+(\d+)$/m.exec(cpuStatText);
    if (quota !== null && period && quota > 0) quotaCores = quota / period;
    if (match) usageMicros = Number(match[1]);
  }

  // Cgroup v1: algunas imágenes/proveedores todavía exponen estos nombres.
  if (memoryCurrent === null) {
    memoryCurrent = numeroFinito(await textoEn("/sys/fs/cgroup/memory/memory.usage_in_bytes"));
  }
  if (memoryLimit === null) {
    const limit = numeroFinito(await textoEn("/sys/fs/cgroup/memory/memory.limit_in_bytes"));
    memoryLimit = limit !== null && limit < 2 ** 60 ? limit : null;
  }
  if (usageMicros === null) {
    const usageNs = numeroFinito(await textoEn("/sys/fs/cgroup/cpuacct/cpuacct.usage"));
    const quota = numeroFinito(await textoEn("/sys/fs/cgroup/cpu/cpu.cfs_quota_us"));
    const period = numeroFinito(await textoEn("/sys/fs/cgroup/cpu/cpu.cfs_period_us"));
    if (usageNs !== null) usageMicros = usageNs / 1000;
    if (quota !== null && quota > 0 && period) quotaCores = quota / period;
  }

  let cpuPercent: number | null = null;
  if (usageMicros !== null && quotaCores !== null && quotaCores > 0) {
    const previous = globalForOperations.__voceroCgroupCpuSample;
    globalForOperations.__voceroCgroupCpuSample = { usageMicros, at: now, quotaCores };
    if (previous && previous.quotaCores === quotaCores && now - previous.at >= 1000) {
      cpuPercent = Math.max(0, ((usageMicros - previous.usageMicros) / ((now - previous.at) * 1000 * quotaCores)) * 100);
    }
  }
  return {
    memoryCurrent,
    memoryLimit,
    cpuPercent,
  };
}

function cpuProcessPercent(now: number): number | null {
  const currentUsage = process.cpuUsage();
  const previous = globalForOperations.__voceroProcessCpuSample;
  globalForOperations.__voceroProcessCpuSample = { usage: currentUsage, at: now };
  if (!previous || now - previous.at < 1000) return null;
  const delta = process.cpuUsage(previous.usage);
  return Math.max(0, ((delta.user + delta.system) / ((now - previous.at) * 1000)) * 100);
}

export async function runtimeOperations(): Promise<RuntimeOperations> {
  const now = performance.now();
  const processCpu = cpuProcessPercent(now);
  const [cgroup, databasePingMs] = await Promise.all([
    metricasCgroup(now),
    (async () => {
      const started = performance.now();
      try {
        await getDb().execute(sql`select 1`);
        return Math.max(0, Math.round((performance.now() - started) * 100) / 100);
      } catch {
        return null;
      }
    })(),
  ]);

  let databaseConnections: number | null = null;
  let databaseMaxConnections: number | null = null;
  try {
    const result = await getDb().execute(sql`
      select
        count(*)::int as connections,
        current_setting('max_connections')::int as max_connections
      from pg_stat_activity
      where datname = current_database() and backend_type = 'client backend'
    `);
    const row = result[0] as { connections?: unknown; max_connections?: unknown } | undefined;
    if (row) {
      databaseConnections = Number(row.connections);
      databaseMaxConnections = Number(row.max_connections);
      if (!Number.isFinite(databaseConnections)) databaseConnections = null;
      if (!Number.isFinite(databaseMaxConnections)) databaseMaxConnections = null;
    }
  } catch {
    // El proveedor puede ocultar pg_stat_activity; el ping SQL sigue valiendo.
  }

  const memory = process.memoryUsage();
  return {
    uptimeSeconds: Math.floor(process.uptime()),
    cpuProcessPercent: processCpu === null ? null : Math.round(processCpu * 10) / 10,
    cpuCgroupPercent: cgroup.cpuPercent === null ? null : Math.round(cgroup.cpuPercent * 10) / 10,
    memoryRssBytes: memory.rss,
    memoryHeapUsedBytes: memory.heapUsed,
    memoryCgroupCurrentBytes: cgroup.memoryCurrent,
    memoryCgroupLimitBytes: cgroup.memoryLimit,
    databasePingMs,
    databaseConnections,
    databaseMaxConnections,
  };
}

export function alertasRuntime(metrics: RuntimeOperations) {
  const alerts: { code: string; severity: "warning" | "critical"; value: number; threshold: number }[] = [];
  if (metrics.databasePingMs !== null && metrics.databasePingMs > 500) {
    alerts.push({
      code: "database_latency",
      severity: metrics.databasePingMs > 1500 ? "critical" : "warning",
      value: metrics.databasePingMs,
      threshold: metrics.databasePingMs > 1500 ? 1500 : 500,
    });
  }
  if (metrics.cpuCgroupPercent !== null && metrics.cpuCgroupPercent > 85) {
    alerts.push({
      code: "cpu_cgroup",
      severity: metrics.cpuCgroupPercent > 95 ? "critical" : "warning",
      value: metrics.cpuCgroupPercent,
      threshold: metrics.cpuCgroupPercent > 95 ? 95 : 85,
    });
  }
  if (metrics.memoryCgroupCurrentBytes !== null && metrics.memoryCgroupLimitBytes) {
    const ratio = metrics.memoryCgroupCurrentBytes / metrics.memoryCgroupLimitBytes;
    if (ratio > 0.85) {
      const percent = Math.round(ratio * 1000) / 10;
      alerts.push({
        code: "memory_cgroup",
        severity: ratio > 0.95 ? "critical" : "warning",
        value: percent,
        threshold: ratio > 0.95 ? 95 : 85,
      });
    }
  }
  if (
    metrics.databaseConnections !== null &&
    metrics.databaseMaxConnections !== null &&
    metrics.databaseMaxConnections > 0
  ) {
    const ratio = metrics.databaseConnections / metrics.databaseMaxConnections;
    if (ratio > 0.8) {
      const percent = Math.round(ratio * 1000) / 10;
      alerts.push({
        code: "database_connections",
        severity: ratio > 0.95 ? "critical" : "warning",
        value: percent,
        threshold: ratio > 0.95 ? 95 : 80,
      });
    }
  }
  return alerts;
}

export function parseCpuQuota(text: string | null): number | null {
  if (!text) return null;
  const [quotaText, periodText] = text.trim().split(/\s+/);
  const quota = numeroFinito(quotaText ?? null);
  const period = numeroFinito(periodText ?? null);
  return quota !== null && quota > 0 && period ? quota / period : null;
}

export function percentOfLimit(current: number | null, limit: number | null): number | null {
  if (current === null || limit === null || limit <= 0) return null;
  return Math.round((current / limit) * 1000) / 10;
}
