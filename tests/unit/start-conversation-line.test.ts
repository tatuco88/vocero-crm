import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  lines: [] as { id: string; organizationId: string; wabaId: string; messagingAccountId: string | null; phoneNumberId: string; displayPhoneNumber: string | null; token: string; status: "connected" | "reconnect_required" }[],
  rows: [] as Record<string, unknown>[][],
  created: vi.fn(),
  sent: vi.fn(),
  resolvedLine: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  UnauthorizedError: class UnauthorizedError extends Error {},
  requireSession: async () => ({ userId: "user_1", organizationId: "org_1", role: "owner" }),
  getSessionOrNull: async () => ({ userId: "user_1", organizationId: "org_1", role: "owner" }),
}));
vi.mock("@/server/contacts", () => ({ getContactById: async () => ({ id: "contact_1", phone: "+15550001111", waIdentity: "15550001111" }) }));
vi.mock("@/server/inbox/ingest", () => ({ getOrCreateConversation: h.created }));
vi.mock("@/server/inbox/reactivacion", () => ({ anotarSalidaDelEquipo: async () => {} }));
vi.mock("@/server/inbox/send", () => ({ SendError: class SendError extends Error { code = "not_connected"; } }));
vi.mock("@/server/inbox/window", () => ({ isWindowOpen: () => false }));
vi.mock("@/server/whatsapp/credentials", () => ({
  listCredentialsByOrg: async () => h.lines,
  getCredentialsByPhoneNumberIdAndOrg: async (_org: string, phoneNumberId: string) => {
    const line = h.lines.find((l) => l.phoneNumberId === phoneNumberId) ?? null;
    h.resolvedLine(phoneNumberId);
    return line;
  },
}));
vi.mock("@/server/whatsapp/templates", () => ({
  sendTemplate: h.sent,
  TemplateError: class TemplateError extends Error { code = "not_found"; },
  templateErrorStatus: () => 404,
}));
vi.mock("@/lib/db/tenant", () => ({ scoped: () => ({}) }));
vi.mock("@/lib/db", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => h.rows.shift() ?? [] }) }),
    }),
  }),
  schema: {
    conversation: { id: "conversation.id", lastInboundAt: "conversation.lastInboundAt", organizationId: "conversation.organizationId", contactId: "conversation.contactId", isTest: "conversation.isTest", channel: "conversation.channel", phoneNumberId: "conversation.phoneNumberId" },
    template: { accountId: "template.accountId", organizationId: "template.organizationId", id: "template.id" },
  },
}));

import { POST } from "@/app/api/contacts/[id]/start-conversation/route";

const request = (body: unknown) => new Request("https://crm.test/api/contacts/contact_1/start-conversation", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const line = (phoneNumberId: string, accountId: string) => ({
  id: `conn_${phoneNumberId}`,
  organizationId: "org_1",
  wabaId: "waba_1",
  messagingAccountId: accountId,
  phoneNumberId,
  displayPhoneNumber: `+1 ${phoneNumberId}`,
  token: "token",
  status: "connected" as const,
});

beforeEach(() => {
  h.lines = [line("phone_a", "account_a"), line("phone_b", "account_b")];
  h.rows = [];
  h.created.mockReset().mockResolvedValue({ id: "conversation_new" });
  h.sent.mockReset().mockResolvedValue({ messageId: "message_1" });
  h.resolvedLine.mockReset();
});

describe("iniciar una conversación manual por línea", () => {
  it("exige elegir el número si la organización tiene más de una línea", async () => {
    const response = await POST(request({ templateId: "template_a" }), { params: Promise.resolve({ id: "contact_1" }) });
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("phone_number_required");
    expect(h.created).not.toHaveBeenCalled();
    expect(h.sent).not.toHaveBeenCalled();
  });

  it("crea el hilo en la línea elegida y envía la plantilla de esa misma cuenta", async () => {
    h.rows = [[{ accountId: "account_b" }], []];
    const response = await POST(request({ templateId: "template_b", phoneNumberId: "phone_b" }), { params: Promise.resolve({ id: "contact_1" }) });
    expect(response.status).toBe(200);
    expect(h.resolvedLine).toHaveBeenCalledWith("phone_b");
    expect(h.created).toHaveBeenCalledWith("org_1", "contact_1", expect.objectContaining({ phoneNumberId: "phone_b", phoneNumber: "+1 phone_b" }));
    expect(h.sent).toHaveBeenCalledWith(expect.objectContaining({ conversationId: "conversation_new", templateId: "template_b" }));
  });

  it("conserva compatibilidad cuando solo hay una línea conectada", async () => {
    h.lines = [line("phone_a", "account_a")];
    h.rows = [[{ accountId: "account_a" }], []];
    const response = await POST(request({ templateId: "template_a" }), { params: Promise.resolve({ id: "contact_1" }) });
    expect(response.status).toBe(200);
    expect(h.created).toHaveBeenCalledWith("org_1", "contact_1", expect.objectContaining({ phoneNumberId: "phone_a" }));
  });

  it("rechaza una plantilla que pertenece a otra cuenta Meta", async () => {
    h.rows = [[{ accountId: "account_a" }]];
    const response = await POST(request({ templateId: "template_a", phoneNumberId: "phone_b" }), { params: Promise.resolve({ id: "contact_1" }) });
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("template_line_mismatch");
    expect(h.created).not.toHaveBeenCalled();
    expect(h.sent).not.toHaveBeenCalled();
  });
});
