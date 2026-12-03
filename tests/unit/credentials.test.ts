import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  credentials: [] as Record<string, unknown>[],
  conversations: [] as Record<string, unknown>[],
  templates: [] as Record<string, unknown>[],
  inserted: [] as Record<string, unknown>[],
}));

vi.mock("drizzle-orm", () => {
  const eq = (column: { key: string }, value: unknown) => ({ op: "eq", key: column.key, value });
  const ne = (column: { key: string }, value: unknown) => ({ op: "ne", key: column.key, value });
  const isNull = (column: { key: string }) => ({ op: "isNull", key: column.key });
  const group = (op: "and" | "or", values: unknown[]) => ({ op, values });
  const sql = (parts: TemplateStringsArray, ...values: unknown[]) => ({ op: "sql", parts, values });
  return { eq, ne, isNull, and: (...values: unknown[]) => group("and", values), or: (...values: unknown[]) => group("or", values), asc: (v: unknown) => v, sql };
});

vi.mock("@/lib/db/tenant", async () => {
  return { scoped: (column: { key: string }, organizationId: string, ...conditions: unknown[]) => ({ op: "and", values: [{ op: "eq", key: column.key, value: organizationId }, ...conditions] }) };
});

vi.mock("@/lib/db", () => {
  const column = (key: string) => ({ key });
  const metaCredentials = {
    __tableName: "credentials",
    id: column("id"), organizationId: column("organizationId"), wabaId: column("wabaId"),
    messagingAccountId: column("messagingAccountId"), phoneNumberId: column("phoneNumberId"),
    displayPhoneNumber: column("displayPhoneNumber"), verifiedName: column("verifiedName"),
    tokenCipher: column("tokenCipher"), tokenIv: column("tokenIv"), tokenTag: column("tokenTag"),
    status: column("status"), createdAt: column("createdAt"), updatedAt: column("updatedAt"),
  };
  const template = { __tableName: "template", organizationId: column("organizationId"), accountId: column("accountId"), updatedAt: column("updatedAt") };
  const conversation = { __tableName: "conversation", organizationId: column("organizationId"), channel: column("channel"), isTest: column("isTest"), phoneNumberId: column("phoneNumberId"), phoneNumber: column("phoneNumber"), updatedAt: column("updatedAt") };

  function matches(row: Record<string, unknown>, condition: unknown): boolean {
    if (!condition || typeof condition !== "object") return true;
    const c = condition as { op?: string; key?: string; value?: unknown; values?: unknown[] };
    if (c.op === "eq") return row[c.key!] === c.value;
    if (c.op === "ne") return row[c.key!] !== c.value;
    if (c.op === "isNull") return row[c.key!] == null;
    if (c.op === "and") return (c.values ?? []).every((v) => matches(row, v));
    if (c.op === "or") return (c.values ?? []).some((v) => matches(row, v));
    return true;
  }
  const rowsFor = (table: typeof metaCredentials | typeof template | typeof conversation) => table.__tableName === "credentials" ? state.credentials : table.__tableName === "conversation" ? state.conversations : state.templates;

  function database() {
    const transactionContext: { db?: unknown } = {};
    const db = {
      select: () => ({ from: (table: typeof metaCredentials | typeof template | typeof conversation) => {
        let condition: unknown;
        const query = {
          where(value: unknown) { condition = value; return query; },
          orderBy() { return query; },
          limit(n: number) { return Promise.resolve(rowsFor(table).filter((row) => matches(row, condition)).slice(0, n)); },
          then(resolve: (value: Record<string, unknown>[]) => unknown, reject?: (reason: unknown) => unknown) {
            return Promise.resolve(rowsFor(table).filter((row) => matches(row, condition))).then(resolve, reject);
          },
        };
        return query;
      } }),
      insert: (table: typeof metaCredentials | typeof template | typeof conversation) => ({ values: (value: Record<string, unknown>) => {
        if (table.__tableName === "credentials") state.credentials.push(value);
        else state.templates.push(value);
        state.inserted.push(value);
        return Promise.resolve();
      } }),
      update: (table: typeof metaCredentials | typeof template | typeof conversation) => ({ set: (values: Record<string, unknown>) => ({ where: async (condition: unknown) => {
        for (const row of rowsFor(table)) if (matches(row, condition)) Object.assign(row, values);
      } }) }),
      execute: async () => {},
      transaction: async <T>(fn: (transaction: unknown) => Promise<T>) => fn(transactionContext.db),
    };
    transactionContext.db = db;
    return db;
  }

  return { getDb: database, schema: { metaCredentials, template, conversation } };
});

beforeAll(() => {
  process.env.APP_BASE_URL = "http://localhost:3000";
  process.env.DATABASE_URL = "postgresql://t:t@localhost:5432/t";
  process.env.BETTER_AUTH_SECRET = "secret-de-test-suficiente";
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  process.env.META_WEBHOOK_VERIFY_TOKEN = "verify-test";
});

beforeEach(() => {
  state.credentials = [];
  state.conversations = [];
  state.templates = [];
  state.inserted = [];
});

describe("credenciales de WhatsApp por línea", () => {
  it("cifra el token y no guarda el texto plano", async () => {
    const { saveCredentials } = await import("@/server/whatsapp/credentials");
    const token = "EAAG-token-super-secreto-abcd";
    await saveCredentials({ organizationId: "org_1", wabaId: "waba1", phoneNumberId: "pn1", token });
    const row = state.credentials[0]!;
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row.tokenCipher).toBeTruthy();
    expect(row.tokenIv).toBeTruthy();
    expect(row.tokenTag).toBeTruthy();
    const { decryptSecret } = await import("@/lib/crypto");
    expect(decryptSecret({ cipher: row.tokenCipher as string, iv: row.tokenIv as string, tag: row.tokenTag as string })).toBe(token);
  });

  it("guarda dos números de una organización y resuelve cada conversación por su Phone Number ID", async () => {
    const { getCredentialsByOrg, getCredentialsForConversation, listCredentialsByOrg, saveCredentials } = await import("@/server/whatsapp/credentials");
    await saveCredentials({ organizationId: "org_1", wabaId: "waba1", messagingAccountId: "account1", phoneNumberId: "pn1", token: "token-1" });
    await saveCredentials({ organizationId: "org_1", wabaId: "waba1", messagingAccountId: "account1", phoneNumberId: "pn2", token: "token-2" });

    expect((await listCredentialsByOrg("org_1")).map((c) => c.phoneNumberId)).toEqual(["pn1", "pn2"]);
    expect(await getCredentialsByOrg("org_1")).toBeNull();
    expect((await getCredentialsForConversation("org_1", "pn2"))?.token).toBe("token-2");
  });

  it("al recuperar la primera línea, asigna chats históricos sin línea solo a esa conexión", async () => {
    state.conversations = [
      { organizationId: "org_1", channel: "whatsapp", isTest: false, phoneNumberId: null },
      { organizationId: "org_2", channel: "whatsapp", isTest: false, phoneNumberId: null },
      { organizationId: "org_1", channel: "instagram", isTest: false, phoneNumberId: null },
      { organizationId: "org_1", channel: "whatsapp", isTest: true, phoneNumberId: null },
    ];
    const { saveCredentials } = await import("@/server/whatsapp/credentials");
    await saveCredentials({ organizationId: "org_1", wabaId: "waba1", phoneNumberId: "pn1", token: "token-1", displayPhoneNumber: "+1 555" });
    expect(state.conversations.map((c) => c.phoneNumberId)).toEqual(["pn1", null, null, null]);
    expect(state.conversations[0]!.phoneNumber).toBe("+1 555");
  });

  it("rechaza reutilizar un número o una cuenta Meta desde otra organización", async () => {
    const { CredentialsConflict, saveCredentials } = await import("@/server/whatsapp/credentials");
    await saveCredentials({ organizationId: "org_1", wabaId: "waba1", messagingAccountId: "account1", phoneNumberId: "pn1", token: "token-1" });

    await expect(saveCredentials({ organizationId: "org_2", wabaId: "waba2", phoneNumberId: "pn1", token: "token-2" })).rejects.toBeInstanceOf(CredentialsConflict);
    await expect(saveCredentials({ organizationId: "org_2", wabaId: "waba1", messagingAccountId: "account1", phoneNumberId: "pn2", token: "token-2" })).rejects.toMatchObject({ code: "account_in_use" });
    expect(state.credentials).toHaveLength(1);
  });

  it("permite vaciar la cuenta de mensajes de la única línea sin tratar null como omitido", async () => {
    const { saveCredentials } = await import("@/server/whatsapp/credentials");
    await saveCredentials({ organizationId: "org_1", wabaId: "waba1", messagingAccountId: "account1", phoneNumberId: "pn1", token: "token-1" });
    await saveCredentials({ organizationId: "org_1", wabaId: "waba1", messagingAccountId: null, phoneNumberId: "pn1", token: "token-2" });
    expect(state.credentials[0]!.messagingAccountId).toBeNull();
    expect(state.credentials[0]!.tokenCipher).not.toBe("token-2");
  });

  it("tokenLast4 solo expone los últimos cuatro caracteres", async () => {
    const { tokenLast4 } = await import("@/server/whatsapp/credentials");
    expect(tokenLast4("EAAG-token-super-secreto-abcd")).toBe("abcd");
  });
});
