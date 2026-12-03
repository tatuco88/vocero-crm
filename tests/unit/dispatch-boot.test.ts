import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boot = vi.hoisted(() => ({
  hayDespachosConfigurados: vi.fn<() => Promise<boolean>>(),
  iniciarWorker: vi.fn(),
  tanda: vi.fn(),
  iniciarRedDeSeguridad: vi.fn(),
  leerConfigDespacho: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ getDb: vi.fn(), schema: {} }));
vi.mock("@/server/media-dir", () => ({ mediaDirStatus: vi.fn() }));
vi.mock("@/server/brains/connection", () => ({
  hayDespachosConfigurados: boot.hayDespachosConfigurados,
}));
vi.mock("@/server/brains/config", () => ({ leerConfigDespacho: boot.leerConfigDespacho }));
vi.mock("@/server/dispatch/worker", () => ({
  iniciarWorker: boot.iniciarWorker,
  tanda: boot.tanda,
}));
vi.mock("@/server/dispatch/red-de-seguridad", () => ({
  iniciarRedDeSeguridad: boot.iniciarRedDeSeguridad,
}));
vi.mock("@/server/zernio/secreto-guardado", () => ({ cifrarSecretosEnClaro: vi.fn() }));
vi.mock("@/server/webhooks/worker", () => ({ barrido: vi.fn(), iniciarBarrido: vi.fn() }));

import { resumeDispatch } from "@/instrumentation-node";

describe("resumeDispatch", () => {
  beforeEach(() => {
    boot.hayDespachosConfigurados.mockReset();
    boot.iniciarWorker.mockClear();
    boot.tanda.mockClear();
    boot.iniciarRedDeSeguridad.mockClear();
    boot.leerConfigDespacho.mockReset();
    boot.leerConfigDespacho.mockReturnValue({ active: false, host: null, problem: null });
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("retoma los workers cuando hay una conexión de cerebro administrada por tenant", async () => {
    boot.hayDespachosConfigurados.mockResolvedValue(true);

    await resumeDispatch();

    expect(boot.iniciarWorker).toHaveBeenCalledOnce();
    expect(boot.iniciarRedDeSeguridad).toHaveBeenCalledOnce();
    expect(boot.tanda).toHaveBeenCalledOnce();
  });

  it("no arranca los workers cuando no hay conexiones configuradas", async () => {
    boot.hayDespachosConfigurados.mockResolvedValue(false);

    await resumeDispatch();

    expect(boot.iniciarWorker).not.toHaveBeenCalled();
    expect(boot.iniciarRedDeSeguridad).not.toHaveBeenCalled();
    expect(boot.tanda).not.toHaveBeenCalled();
  });
});
