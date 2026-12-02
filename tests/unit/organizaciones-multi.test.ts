import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  accesoDeTenant,
  invitacionAceptable,
  puedeUsarCerebroGlobal,
} from "@/server/auth/politica-organizaciones";
import { hashInvitationToken } from "@/server/auth/organizaciones";

const AHORA = new Date("2026-12-02T12:00:00.000Z");

describe("política de acceso a organizaciones", () => {
  it("guarda una huella irreversible para el token de activación", () => {
    const token = "token-opaco-de-prueba";
    const hash = hashInvitationToken(token);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashInvitationToken(token)).toBe(hash);
  });

  it("solo permite una membresía de una organización activa", () => {
    expect(accesoDeTenant(true, "active")).toBe("permitido");
    expect(accesoDeTenant(true, "suspended")).toBe("suspendido");
    expect(accesoDeTenant(false, "active")).toBe("sin_membresia");
    expect(accesoDeTenant(true, null)).toBe("sin_membresia");
  });

  it("acepta una invitación vigente solo para el correo invitado y un tenant activo", () => {
    const invitacion = {
      email: "dueno@example.com",
      status: "pending",
      expiresAt: new Date("2026-12-04T12:00:00.000Z"),
      organizationStatus: "active",
    };
    expect(invitacionAceptable(invitacion, "DUENO@example.com", AHORA)).toBe(true);
    expect(invitacionAceptable(invitacion, "otra@example.com", AHORA)).toBe(false);
    expect(invitacionAceptable({ ...invitacion, status: "canceled" }, invitacion.email, AHORA)).toBe(false);
    expect(invitacionAceptable({ ...invitacion, expiresAt: AHORA }, invitacion.email, AHORA)).toBe(false);
    expect(invitacionAceptable({ ...invitacion, organizationStatus: "suspended" }, invitacion.email, AHORA)).toBe(false);
  });

  it("mantiene el cerebro global limitado al tenant principal", () => {
    expect(puedeUsarCerebroGlobal("principal")).toBe(true);
    expect(puedeUsarCerebroGlobal("cliente-a")).toBe(false);
    expect(puedeUsarCerebroGlobal(null)).toBe(false);
  });
});

describe("integración de las guardas", () => {
  it("toma el tenant de la sesión y consulta la membresía vigente", () => {
    const source = readFileSync("src/lib/auth/session.ts", "utf8");
    expect(source).toContain("session.session.activeOrganizationId");
    expect(source).toContain("resolveMembership(session.user.id, activeOrganizationId)");
    expect(source).toContain("OrganizationSuspendedError");
  });

  it("desactiva la creación nativa de organizaciones y conserva una expiración de 48 horas", () => {
    const source = readFileSync("src/lib/auth/index.ts", "utf8");
    expect(source).toContain("allowUserToCreateOrganization: false");
    expect(source).toContain("invitationExpiresIn: 48 * 60 * 60");
  });

  it("no persiste el token de activación en claro", () => {
    const source = readFileSync("src/server/auth/organizaciones.ts", "utf8");
    expect(source).toContain("activationTokenHash: hashInvitationToken(token)");
    expect(source).not.toContain("id: token");
  });

  it("solo promueve al propietario único de principal durante el backfill", () => {
    const migration = readFileSync("drizzle/0035_organizaciones_multi.sql", "utf8");
    expect(migration).toContain("o.\"slug\" = 'principal'");
    expect(migration).toContain("m.\"role\" = 'owner'");
    expect(migration).toContain("SELECT count(*)");
    expect(migration).toContain("ON CONFLICT DO NOTHING");
  });
});
