import { and, eq, gte, inArray, min, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

export type OperationsWindow = "24h" | "7d" | "30d";
export type OperationsAlert = {
  code: string;
  severity: "warning" | "critical";
  value: number;
  threshold: number;
};

const WINDOW_MS: Record<OperationsWindow, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

export function operationsWindow(value: string | null): OperationsWindow | null {
  if (value === null || value === "7d") return "7d";
  return value === "24h" || value === "30d" ? value : null;
}

const entero = (value: unknown) => Number(value ?? 0);
const segundosDesde = (value: Date | null | undefined, now: Date) =>
  value ? Math.max(0, Math.floor((now.getTime() - value.getTime()) / 1000)) : null;

function alertaAntiguedad(
  code: string,
  seconds: number | null,
  warning: number,
  critical: number
): OperationsAlert | null {
  if (seconds === null || seconds < warning) return null;
  return {
    code,
    severity: seconds >= critical ? "critical" : "warning",
    value: seconds,
    threshold: seconds >= critical ? critical : warning,
  };
}

export type LineOperations = {
  phoneNumberId: string | null;
  phoneNumber: string | null;
  status: string | null;
  messages: { in: number; out: number; failed: number };
  dispatch: {
    pending: number;
    inFlight: number;
    exhausted: number;
    oldestPendingSeconds: number | null;
  };
};

export type TenantOperations = {
  generatedAt: string;
  window: OperationsWindow;
  lines: LineOperations[];
  unassigned: { messages: { in: number; out: number; failed: number } };
  webhooks: {
    pending: number;
    exhausted: number;
    retried: number;
    oldestPendingSeconds: number | null;
  };
  alerts: OperationsAlert[];
};

export async function operationsForTenant(
  organizationId: string,
  window: OperationsWindow,
  now: Date = new Date()
): Promise<TenantOperations> {
  const db = getDb();
  const since = new Date(now.getTime() - WINDOW_MS[window]);
  const [linesSaved, messagesByLine, dispatchByLine, webhookRows] = await Promise.all([
    db
      .select({
        phoneNumberId: schema.metaCredentials.phoneNumberId,
        phoneNumber: schema.metaCredentials.displayPhoneNumber,
        status: schema.metaCredentials.status,
      })
      .from(schema.metaCredentials)
      .where(scoped(schema.metaCredentials.organizationId, organizationId)),
    db
      .select({
        phoneNumberId: schema.conversation.phoneNumberId,
        phoneNumber: schema.conversation.phoneNumber,
        incoming: sql<number>`count(*) filter (where ${schema.message.direction} = 'in')::int`,
        outgoing: sql<number>`count(*) filter (where ${schema.message.direction} = 'out')::int`,
        failed: sql<number>`count(*) filter (where ${schema.message.direction} = 'out' and ${schema.message.status} = 'failed')::int`,
      })
      .from(schema.message)
      .innerJoin(
        schema.conversation,
        and(
          eq(schema.conversation.id, schema.message.conversationId),
          eq(schema.conversation.organizationId, schema.message.organizationId),
          eq(schema.conversation.channel, "whatsapp")
        )
      )
      .where(scoped(schema.message.organizationId, organizationId, gte(schema.message.createdAt, since)))
      .groupBy(schema.conversation.phoneNumberId, schema.conversation.phoneNumber),
    db
      .select({
        phoneNumberId: schema.conversation.phoneNumberId,
        phoneNumber: schema.conversation.phoneNumber,
        pending: sql<number>`count(*) filter (where ${schema.dispatch.status} = 'pendiente')::int`,
        inFlight: sql<number>`count(*) filter (where ${schema.dispatch.status} = 'en_vuelo')::int`,
        exhausted: sql<number>`count(*) filter (where ${schema.dispatch.status} = 'caducado_a_humano' and ${schema.dispatch.updatedAt} >= ${since})::int`,
        oldestPendingAt: sql<Date | null>`min(${schema.dispatch.createdAt}) filter (where ${schema.dispatch.status} in ('pendiente', 'en_vuelo'))`,
      })
      .from(schema.dispatch)
      .innerJoin(
        schema.conversation,
        and(
          eq(schema.conversation.id, schema.dispatch.conversationId),
          eq(schema.conversation.organizationId, schema.dispatch.organizationId),
          eq(schema.conversation.channel, "whatsapp")
        )
      )
      .where(scoped(
        schema.dispatch.organizationId,
        organizationId,
        inArray(schema.dispatch.status, ["pendiente", "en_vuelo", "caducado_a_humano"])
      ))
      .groupBy(schema.conversation.phoneNumberId, schema.conversation.phoneNumber),
    db
      .select({
        status: schema.webhookEvent.status,
        total: sql<number>`count(*)::int`,
        retried: sql<number>`count(*) filter (where ${schema.webhookEvent.attempts} > 1 and ${schema.webhookEvent.createdAt} >= ${since})::int`,
        oldestPendingAt: min(schema.webhookEvent.createdAt),
      })
      .from(schema.webhookEvent)
      .where(scoped(
        schema.webhookEvent.organizationId,
        organizationId,
        inArray(schema.webhookEvent.status, ["pendiente", "en_proceso", "agotado"])
      ))
      .groupBy(schema.webhookEvent.status),
  ]);

  const byLine = new Map<string, LineOperations>();
  const keyOf = (id: string | null) => id ?? "__sin_linea__";
  for (const row of linesSaved) {
    byLine.set(keyOf(row.phoneNumberId), {
      phoneNumberId: row.phoneNumberId,
      phoneNumber: row.phoneNumber,
      status: row.status,
      messages: { in: 0, out: 0, failed: 0 },
      dispatch: { pending: 0, inFlight: 0, exhausted: 0, oldestPendingSeconds: null },
    });
  }
  for (const row of messagesByLine) {
    const key = keyOf(row.phoneNumberId);
    const line = byLine.get(key) ?? {
      phoneNumberId: row.phoneNumberId,
      phoneNumber: row.phoneNumber,
      status: null,
      messages: { in: 0, out: 0, failed: 0 },
      dispatch: { pending: 0, inFlight: 0, exhausted: 0, oldestPendingSeconds: null },
    };
    line.messages = { in: entero(row.incoming), out: entero(row.outgoing), failed: entero(row.failed) };
    byLine.set(key, line);
  }
  for (const row of dispatchByLine) {
    const key = keyOf(row.phoneNumberId);
    const line = byLine.get(key) ?? {
      phoneNumberId: row.phoneNumberId,
      phoneNumber: row.phoneNumber,
      status: null,
      messages: { in: 0, out: 0, failed: 0 },
      dispatch: { pending: 0, inFlight: 0, exhausted: 0, oldestPendingSeconds: null },
    };
    const oldestPendingAt = entero(row.pending) + entero(row.inFlight) > 0 ? row.oldestPendingAt : null;
    line.dispatch = {
      pending: entero(row.pending),
      inFlight: entero(row.inFlight),
      exhausted: entero(row.exhausted),
      oldestPendingSeconds: segundosDesde(oldestPendingAt, now),
    };
    byLine.set(key, line);
  }

  const webhookCount = (status: string) => entero(webhookRows.find((r) => r.status === status)?.total);
  const webhookOldest = webhookRows
    .filter((r) => r.status === "pendiente" || r.status === "en_proceso")
    .map((r) => r.oldestPendingAt)
    .filter((date): date is Date => date instanceof Date)
    .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
  const webhooks = {
    pending: webhookCount("pendiente") + webhookCount("en_proceso"),
    exhausted: webhookCount("agotado"),
    retried: webhookRows.reduce((n, r) => n + entero(r.retried), 0),
    oldestPendingSeconds: segundosDesde(webhookOldest, now),
  };
  const lines = [...byLine.values()].filter((line) => line.phoneNumberId !== null);
  const unassignedLine = byLine.get("__sin_linea__");
  const alerts: OperationsAlert[] = [];
  if (webhooks.exhausted > 0) {
    alerts.push({ code: "webhooks_exhausted", severity: "critical", value: webhooks.exhausted, threshold: 1 });
  }
  const webhookAge = alertaAntiguedad("webhooks_waiting", webhooks.oldestPendingSeconds, 60, 300);
  if (webhookAge) alerts.push(webhookAge);
  for (const line of lines) {
    const queueAge = alertaAntiguedad(
      "dispatch_waiting",
      line.dispatch.oldestPendingSeconds,
      30,
      180
    );
    if (queueAge) alerts.push({ ...queueAge, code: `${queueAge.code}:${line.phoneNumberId}` });
    const totalOut = line.messages.out;
    if (totalOut >= 20 && line.messages.failed / totalOut > 0.05) {
      alerts.push({
        code: `meta_send_failures:${line.phoneNumberId}`,
        severity: "warning",
        value: Math.round((line.messages.failed / totalOut) * 10_000) / 100,
        threshold: 5,
      });
    }
    if (line.dispatch.exhausted > 0) {
      alerts.push({
        code: `dispatch_exhausted:${line.phoneNumberId}`,
        severity: "critical",
        value: line.dispatch.exhausted,
        threshold: 1,
      });
    }
  }

  return {
    generatedAt: now.toISOString(),
    window,
    lines,
    unassigned: {
      messages: unassignedLine?.messages ?? { in: 0, out: 0, failed: 0 },
    },
    webhooks,
    alerts,
  };
}

export type PlatformOrganizationOperations = {
  organizationId: string;
  name: string;
  status: string;
  messages: { in: number; out: number; failed: number };
  webhooks: { pending: number; exhausted: number };
  dispatch: { pending: number; inFlight: number; exhausted: number };
};

export async function operationsForPlatform(
  window: OperationsWindow,
  now: Date = new Date()
): Promise<{ generatedAt: string; window: OperationsWindow; organizations: PlatformOrganizationOperations[] }> {
  const db = getDb();
  const since = new Date(now.getTime() - WINDOW_MS[window]);
  const [organizations, messages, webhooks, dispatches] = await Promise.all([
    db.select({ organizationId: schema.organization.id, name: schema.organization.name, status: schema.organization.status })
      .from(schema.organization),
    db.select({
      organizationId: schema.message.organizationId,
      incoming: sql<number>`count(*) filter (where ${schema.message.direction} = 'in')::int`,
      outgoing: sql<number>`count(*) filter (where ${schema.message.direction} = 'out')::int`,
      failed: sql<number>`count(*) filter (where ${schema.message.direction} = 'out' and ${schema.message.status} = 'failed')::int`,
    })
      .from(schema.message)
      .where(gte(schema.message.createdAt, since))
      .groupBy(schema.message.organizationId),
    db.select({
      organizationId: schema.webhookEvent.organizationId,
      pending: sql<number>`count(*) filter (where ${schema.webhookEvent.status} in ('pendiente', 'en_proceso'))::int`,
      exhausted: sql<number>`count(*) filter (where ${schema.webhookEvent.status} = 'agotado')::int`,
    })
      .from(schema.webhookEvent)
      .where(inArray(schema.webhookEvent.status, ["pendiente", "en_proceso", "agotado"]))
      .groupBy(schema.webhookEvent.organizationId),
    db.select({
      organizationId: schema.dispatch.organizationId,
      pending: sql<number>`count(*) filter (where ${schema.dispatch.status} = 'pendiente')::int`,
      inFlight: sql<number>`count(*) filter (where ${schema.dispatch.status} = 'en_vuelo')::int`,
      exhausted: sql<number>`count(*) filter (where ${schema.dispatch.status} = 'caducado_a_humano' and ${schema.dispatch.updatedAt} >= ${since})::int`,
    })
      .from(schema.dispatch)
      .where(inArray(schema.dispatch.status, ["pendiente", "en_vuelo", "caducado_a_humano"]))
      .groupBy(schema.dispatch.organizationId),
  ]);
  const mapMessages = new Map(messages.map((r) => [r.organizationId, r]));
  const mapWebhooks = new Map(webhooks.map((r) => [r.organizationId, r]));
  const mapDispatch = new Map(dispatches.map((r) => [r.organizationId, r]));
  return {
    generatedAt: now.toISOString(),
    window,
    organizations: organizations.map((org) => {
      const m = mapMessages.get(org.organizationId);
      const w = mapWebhooks.get(org.organizationId);
      const d = mapDispatch.get(org.organizationId);
      return {
        organizationId: org.organizationId,
        name: org.name,
        status: org.status,
        messages: { in: entero(m?.incoming), out: entero(m?.outgoing), failed: entero(m?.failed) },
        webhooks: { pending: entero(w?.pending), exhausted: entero(w?.exhausted) },
        dispatch: { pending: entero(d?.pending), inFlight: entero(d?.inFlight), exhausted: entero(d?.exhausted) },
      };
    }),
  };
}
