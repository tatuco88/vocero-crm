import { afterEach, describe, expect, it, vi } from "vitest";

const BASE_ENV = {
  APP_BASE_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  BETTER_AUTH_SECRET: "secreto-de-pruebas-suficiente",
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  META_WEBHOOK_VERIFY_TOKEN: "verify-token-test",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("conexión del cerebro por organización", () => {
  it("genera una llave aleatoria, almacena hash y cifra recuperable", async () => {
    for (const [key, value] of Object.entries(BASE_ENV)) vi.stubEnv(key, value);
    vi.resetModules();
    const { decryptSecret } = await import("@/lib/crypto");
    const { generarLlaveCerebro, hashLlaveCerebro } = await import(
      "@/server/brains/connection"
    );

    const first = generarLlaveCerebro();
    const second = generarLlaveCerebro();
    expect(first.apiKey).toMatch(/^vbk_[A-Za-z0-9_-]{40}$/);
    expect(first.apiKey).not.toBe(second.apiKey);
    expect(first.hash).toBe(hashLlaveCerebro(first.apiKey));
    expect(first.hash).not.toContain(first.apiKey);
    expect(decryptSecret({ cipher: first.cipher, iv: first.iv, tag: first.tag })).toBe(
      first.apiKey
    );
  });

  it("compara llaves sin diferencia por longitudes y normaliza solo URLs seguras", async () => {
    vi.resetModules();
    const {
      compararSecreto,
      normalizarUrlCerebro,
    } = await import("@/server/brains/connection");

    expect(compararSecreto("igual-secreto", "igual-secreto")).toBe(true);
    expect(compararSecreto("igual-secreto", "otro-secreto")).toBe(false);
    expect(compararSecreto("corta", "mucho-mas-larga")).toBe(false);
    expect(normalizarUrlCerebro(" http://nea:8000/vocero/dispatch ")).toBe(
      "http://nea:8000/vocero/dispatch"
    );
    expect(normalizarUrlCerebro("ftp://nea/vocero/dispatch")).toBeNull();
    expect(normalizarUrlCerebro("https://user:pass@nea/dispatch")).toBeNull();
    expect(normalizarUrlCerebro("https://nea/dispatch#secret")).toBeNull();
  });
});
