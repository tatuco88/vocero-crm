/**
 * Self-test E2E de organizaciones y aislamiento multi-tenant (081–082).
 *
 * Conduce el flujo real por HTTP: primer superadmin, invitación, aceptación,
 * organización activa, aislamiento por ID, suspensión y revocación de enlaces.
 * Solo se permite apuntar a una base local cuyo nombre comience por
 * `vocero_multi_`; usa una base desechable ya migrada.
 *
 * Uso: node --env-file=.env scripts/e2e-organizaciones.mjs
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import postgres from "postgres";
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const DATABASE_URL = process.env.DATABASE_URL;
assert(DATABASE_URL, "DATABASE_URL no está definida");
const database = new URL(DATABASE_URL);
const databaseName = decodeURIComponent(database.pathname.slice(1));
assert(
  ["localhost", "127.0.0.1", "::1"].includes(database.hostname) &&
    databaseName.startsWith("vocero_multi_"),
  "Este guion solo corre contra una base local desechable llamada vocero_multi_*"
);
const baseUrl = new URL(BASE);
assert(
  ["localhost", "127.0.0.1", "::1"].includes(baseUrl.hostname),
  "APP_BASE_URL debe apuntar a localhost"
);

const sql = postgres(DATABASE_URL, { max: 1, onnotice: () => {} });
let checks = 0;
let failures = 0;

function check(name, condition, detail = "") {
  checks++;
  if (condition) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function client(ip) {
  const cookies = new Map();
  return {
    async request(path, { method = "GET", body, headers = {} } = {}) {
      const requestHeaders = new Headers({ origin: BASE, "x-forwarded-for": ip, ...headers });
      if (body !== undefined) requestHeaders.set("content-type", "application/json");
      if (cookies.size) {
        requestHeaders.set(
          "cookie",
          [...cookies].map(([name, value]) => `${name}=${value}`).join("; ")
        );
      }
      const response = await fetch(new URL(path, BASE), {
        method,
        headers: requestHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "manual",
      });
      for (const header of response.headers.getSetCookie?.() ?? []) {
        const pair = header.split(";", 1)[0];
        const separator = pair.indexOf("=");
        if (separator > 0) {
          cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
        }
      }
      const data = await response.json().catch(() => null);
      return { response, data };
    },
    cookiesForBrowser() {
      return [...cookies].map(([name, value]) => ({ name, value, url: BASE }));
    },
  };
}

async function expectStatus(who, method, path, body, expected, label) {
  const { response, data } = await who.request(path, { method, body });
  check(label, response.status === expected, `HTTP ${response.status}, esperado ${expected}`);
  return { response, data };
}

async function verificarPantallaCerebro() {
  let browser;
  try {
    try {
      browser = await chromium.launch();
    } catch {
      const { existsSync } = await import("node:fs");
      const candidatos = [
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
      ];
      const executablePath = candidatos.find((path) => existsSync(path));
      browser = await chromium.launch(executablePath ? { executablePath } : {});
    }

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addCookies(admin.cookiesForBrowser());
    // El stream SSE no interviene en la pantalla y consume una conexión del
    // servidor durante el self-test.
    await context.route("**/api/events*", (route) => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const response = await page.goto(`${BASE}/settings/brain`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Conexión del cerebro" }).waitFor({ state: "visible" });
    const desktopOk =
      response?.status() === 200 &&
      new URL(page.url()).pathname === "/settings/brain" &&
      (await page.getByRole("heading", { name: "Conexión del cerebro" }).count()) === 1 &&
      (await page.getByLabel("URL de despacho").isVisible()) &&
      (await page.getByRole("button", { name: "Guardar conexión" }).isVisible());
    check("Ajustes → Cerebro carga y muestra controles en escritorio", desktopOk);

    await page.getByLabel("URL de despacho").fill("http://brain-a.test/vocero/dispatch");
    await page.getByRole("button", { name: "Guardar conexión" }).click();
    const secret = page.getByLabel("Llave nueva del cerebro");
    await secret.waitFor({ state: "visible" });
    const generatedKey = await secret.inputValue();
    check("la interfaz muestra una llave nueva una sola vez", generatedKey.startsWith("vbk_") && generatedKey.length > 30);

    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    await page.getByRole("button", { name: "Copiar llave" }).click();
    await page.getByRole("button", { name: "Copiada" }).waitFor({ state: "visible" });
    const clipboardKey = await page.evaluate(() => navigator.clipboard.readText());
    check("el botón Copiar coloca la llave en el portapapeles", clipboardKey === generatedKey);

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Rotar llave" }).click();
    await secret.waitFor({ state: "visible" });
    const rotatedKey = await secret.inputValue();
    check("la rotación desde la UI reemplaza la llave visible", rotatedKey.startsWith("vbk_") && rotatedKey !== generatedKey);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Conexión del cerebro" }).waitFor();
    const mobile = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
      dispatchVisible: Boolean(document.querySelector("#brain-dispatch-url")),
    }));
    const mobileOk =
      mobile.content <= mobile.viewport + 1 &&
      mobile.dispatchVisible &&
      (await page.getByRole("button", { name: "Guardar conexión" }).isVisible()) &&
      (await page.getByRole("button", { name: "Rotar llave" }).isVisible()) &&
      (await page.getByRole("button", { name: "Revocar llave" }).isVisible()) &&
      (await page.locator("[data-secret-once]").count()) === 0;
    check("la vista móvil no desborda y la llave no reaparece al recargar", mobileOk);

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Revocar llave" }).click();
    await page.getByText("Llave revocada. Para reconectar, guarda la URL y se generará una llave nueva.").waitFor();
    check("revocar desde la UI elimina la llave activa", (await page.locator('[data-brain-connection="revoked"]').count()) === 1);
    await context.close();
  } catch (error) {
    check(
      "pantalla Cerebro en escritorio y móvil",
      false,
      error instanceof Error ? error.message : String(error)
    );
  } finally {
    await browser?.close().catch(() => {});
  }
}

function tokenDe(url) {
  const parsed = new URL(url);
  return new URLSearchParams(parsed.hash.slice(1)).get("token");
}

const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const password = "e2e-organizaciones-2026";
const adminEmail = `admin-${runId}@vocero.test`;
const ownerEmail = `owner-${runId}@vocero.test`;
// IPs sintéticas separan los buckets del limitador: son actores distintos,
// aunque el guion corra desde una sola máquina.
const admin = client("198.51.100.10");
const owner = client("198.51.100.11");
let brainKeyA = "";
let brainKeyB = "";

try {
  const [existingData] = await sql`
    select
      (select count(*)::int from "user") as users,
      (select count(*)::int from organization) as organizations
  `;
  assert.equal(
    existingData?.users === 0 && existingData?.organizations === 0,
    true,
    "la base debe estar vacía; no se modificará una base con datos"
  );
  check("la base desechable empieza vacía", true);

  console.log("== Superadmin e invitación de propietario ==");
  const signupAdmin = await expectStatus(
    admin,
    "POST",
    "/api/auth/sign-up/email",
    { name: "Admin E2E", email: adminEmail, password },
    200,
    "el primer registro crea sesión y superadmin"
  );
  check("el primer registro devuelve usuario", Boolean(signupAdmin.data?.user?.id));

  const platform = await expectStatus(
    admin,
    "GET",
    "/api/platform/organizations",
    undefined,
    200,
    "el superadmin puede abrir la consola de organizaciones"
  );
  void platform;
  const adminMemberships = await expectStatus(
    admin,
    "GET",
    "/api/organizations",
    undefined,
    200,
    "el superadmin conserva su membresía de negocio"
  );
  const principal = adminMemberships.data?.organizations?.find((org) => org.role === "owner");
  assert.ok(principal?.id, "el primer registro debe conservar principal");
  check(
    "el primer superadmin conserva una sola membresía en principal",
    Boolean(principal) && adminMemberships.data?.organizations?.length === 1
  );

  console.log("== Compatibilidad del cerebro principal ==");
  const legacyKey = process.env.BOT_API_KEY;
  const legacyWasAvailable = Boolean(legacyKey && legacyKey.length >= 16);
  if (legacyWasAvailable) {
    const legacyProfile = await admin.request("/api/bot/profile", {
      headers: { "x-api-key": legacyKey },
    });
    check("la llave heredada autentica solo la organización principal", legacyProfile.response.status === 200);
  }
  const savedPrincipal = await expectStatus(
    admin,
    "PUT",
    "/api/settings/brain",
    { dispatchUrl: "http://127.0.0.1:19000/vocero/dispatch", healthUrl: null },
    200,
    "principal guarda su conexión de cerebro"
  );
  const principalKey = savedPrincipal.data?.apiKey ?? legacyKey ?? "";
  check(
    "la primera conexión principal importa la llave heredada sin volver a mostrarla",
    legacyWasAvailable
      ? savedPrincipal.data?.apiKey == null && savedPrincipal.data?.connection?.keyConfigured === true
      : principalKey.startsWith("vbk_")
  );
  const storedPrincipal = await sql`
    select key_hash, key_cipher from brain_connection
    where organization_id = ${principal.id}
  `;
  check(
    "la llave principal queda guardada como hash y ciphertext",
    storedPrincipal[0]?.key_hash === createHash("sha256").update(principalKey).digest("hex") &&
      storedPrincipal[0]?.key_cipher !== principalKey
  );
  const importedProfile = await admin.request("/api/bot/profile", {
    headers: { "x-api-key": principalKey },
  });
  check("la llave importada conserva el acceso de la organización original", importedProfile.response.status === 200);
  await expectStatus(
    admin,
    "DELETE",
    "/api/settings/brain",
    undefined,
    200,
    "principal puede revocar su llave de prueba"
  );
  const revokedPrincipalKey = await admin.request("/api/bot/profile", {
    headers: { "x-api-key": legacyWasAvailable ? legacyKey : principalKey },
  });
  check("la fila tombstone evita que la variable antigua reactive la llave", revokedPrincipalKey.response.status === 401);

  const ownerSignupWithoutToken = await expectStatus(
    owner,
    "POST",
    "/api/auth/sign-up/email",
    { name: "Registro bloqueado", email: `closed-${runId}@vocero.test`, password },
    403,
    "el registro público permanece cerrado"
  );
  void ownerSignupWithoutToken;

  const createdA = await expectStatus(
    admin,
    "POST",
    "/api/platform/organizations",
    { name: `Cliente A ${runId}`, ownerEmail },
    201,
    "el superadmin crea la primera organización cliente"
  );
  const organizationA = createdA.data?.organization;
  const invitationA = createdA.data?.activationUrl;
  assert.ok(organizationA?.id && invitationA, "la creación debe devolver organización y enlace");
  const tokenA = tokenDe(invitationA);
  check("la invitación trae token solo en fragmento URL", Boolean(tokenA) && invitationA.includes(`#token=${tokenA}`));
  check(
    "la creación evita caché",
    (createdA.response.headers.get("cache-control") ?? "").includes("no-store")
  );

  await expectStatus(
    admin,
    "POST",
    "/api/platform/organizations",
    { name: `Duplicada ${runId}`, ownerEmail },
    409,
    "no crea dos invitaciones pendientes para el mismo correo"
  );

  const listingA = await admin.request("/api/platform/organizations");
  const listingText = JSON.stringify(listingA.data);
  check("el listado administrativo no vuelve a revelar el enlace", !listingText.includes(tokenA));

  const wrongEmail = client("198.51.100.12");
  await expectStatus(
    wrongEmail,
    "POST",
    "/api/auth/sign-up/email",
    { name: "Correo incorrecto", email: `wrong-${runId}@vocero.test`, password, invitationToken: tokenA },
    403,
    "no se registra con un correo distinto al invitado"
  );

  const lookupA = await expectStatus(
    owner,
    "POST",
    "/api/invitations/lookup",
    { token: tokenA },
    200,
    "la invitación vigente se puede consultar"
  );
  const invitationIdA = lookupA.data?.invitationId;
  assert.ok(invitationIdA, "el lookup válido debe devolver el ID interno de la invitación");
  check("el lookup devuelve el correo invitado", lookupA.data?.email === ownerEmail);

  const signupOwner = await expectStatus(
    owner,
    "POST",
    "/api/auth/sign-up/email",
    { name: "Owner E2E", email: ownerEmail, password, invitationToken: tokenA },
    200,
    "el dueño invitado crea su cuenta con el token válido"
  );
  check("la cuenta invitada queda iniciada", Boolean(signupOwner.data?.user?.id));
  await expectStatus(
    owner,
    "POST",
    "/api/auth/organization/accept-invitation",
    { invitationId: invitationIdA },
    200,
    "el dueño acepta la invitación"
  );
  const replay = await owner.request("/api/auth/organization/accept-invitation", {
    method: "POST",
    body: { invitationId: invitationIdA },
  });
  check(
    "la invitación aceptada no se puede repetir",
    replay.response.status >= 400 && replay.response.status < 500,
    `HTTP ${replay.response.status}`
  );
  const acceptedMemberships = await sql`
    select count(*)::int as total
    from member
    where organization_id = ${organizationA.id}
      and user_id = ${signupOwner.data?.user?.id ?? ""}
  `;
  check("la repetición no duplica la membresía", acceptedMemberships[0]?.total === 1);
  await expectStatus(
    owner,
    "POST",
    "/api/invitations/lookup",
    { token: tokenA },
    404,
    "el token deja de ser consultable después de aceptarse"
  );

  console.log("== Membresía y aislamiento entre dos organizaciones ==");
  const forbiddenAdmin = await expectStatus(
    owner,
    "POST",
    "/api/platform/organizations",
    { name: `No autorizado ${runId}`, ownerEmail: `other-${runId}@vocero.test` },
    403,
    "un propietario cliente no puede crear organizaciones"
  );
  void forbiddenAdmin;

  const createdB = await expectStatus(
    admin,
    "POST",
    "/api/platform/organizations",
    { name: `Cliente B ${runId}`, ownerEmail },
    201,
    "un mismo usuario puede ser invitado a una segunda organización"
  );
  const organizationB = createdB.data?.organization;
  assert.ok(organizationB?.id && createdB.data?.activationUrl, "la segunda organización debe devolver enlace");
  const tokenB = tokenDe(createdB.data.activationUrl);
  const lookupB = await expectStatus(
    owner,
    "POST",
    "/api/invitations/lookup",
    { token: tokenB },
    200,
    "la segunda invitación es válida"
  );
  assert.ok(lookupB.data?.invitationId, "la segunda invitación debe ser consultable");
  await expectStatus(
    owner,
    "POST",
    "/api/auth/organization/accept-invitation",
    { invitationId: lookupB.data?.invitationId },
    200,
    "el dueño acepta la segunda invitación"
  );
  const memberships = await expectStatus(
    owner,
    "GET",
    "/api/organizations",
    undefined,
    200,
    "el usuario puede listar sus membresías"
  );
  const memberIds = new Set((memberships.data?.organizations ?? []).map((org) => org.id));
  check("el dueño ve las dos membresías", memberIds.has(organizationA?.id) && memberIds.has(organizationB?.id));
  check("el rol superadmin no agrega acceso a principal", !memberIds.has(principal?.id));

  await expectStatus(
    owner,
    "POST",
    "/api/organizations/active",
    { organizationId: principal?.id ?? "org_ajena" },
    403,
    "no se puede activar una organización sin membresía"
  );

  await expectStatus(
    owner,
    "POST",
    "/api/organizations/active",
    { organizationId: organizationA.id },
    200,
    "el usuario puede seleccionar su primera organización"
  );
  const createdContact = await expectStatus(
    owner,
    "POST",
    "/api/contacts",
    {
      name: `Contacto aislado ${runId}`,
      phone: `5255${Date.now().toString().slice(-8)}`,
      email: `contact-${runId}@vocero.test`,
    },
    201,
    "el contacto de prueba se crea en Cliente A"
  );
  const contactId = createdContact.data?.contact?.id;
  check("la API devuelve el ID del contacto de Cliente A", Boolean(contactId));
  assert.ok(contactId, "el contacto de prueba debe tener ID");

  await expectStatus(
    owner,
    "POST",
    "/api/organizations/active",
    { organizationId: organizationB.id },
    200,
    "el usuario puede cambiar a su segunda organización"
  );
  const contactInB = await expectStatus(
    owner,
    "GET",
    `/api/contacts/${encodeURIComponent(contactId)}`,
    undefined,
    404,
    "Cliente B no puede leer por ID un contacto de Cliente A"
  );
  void contactInB;
  await expectStatus(
    owner,
    "PATCH",
    `/api/contacts/${encodeURIComponent(contactId)}`,
    { name: "Intento cruzado" },
    404,
    "Cliente B no puede modificar por ID un contacto de Cliente A"
  );
  const contactsInB = await owner.request("/api/contacts");
  check(
    "la lista de Cliente B no contiene el contacto de Cliente A",
    !(contactsInB.data?.contacts ?? []).some((contact) => contact.id === contactId)
  );
  const brainStatus = await owner.request("/api/agent/brain-status");
  check(
    "el nuevo tenant no ve como propia la conexión global del cerebro",
    brainStatus.response.status === 200 && brainStatus.data?.external?.keyConfigured === false
  );
  const enableAgent = await owner.request("/api/agent/profile", {
    method: "PUT",
    body: { enabled: true },
  });
  check(
    "el agente del nuevo tenant no se puede encender con la configuración global",
    enableAgent.response.status === 409 &&
      String(enableAgent.data?.error?.message ?? "").includes("Ajustes → Cerebro"),
    `HTTP ${enableAgent.response.status}`
  );

  const createdContactB = await expectStatus(
    owner,
    "POST",
    "/api/contacts",
    {
      name: `Contacto B ${runId}`,
      phone: `5277${Date.now().toString().slice(-8)}`,
      email: `contact-b-${runId}@vocero.test`,
    },
    201,
    "el contacto de prueba se crea en Cliente B"
  );
  const contactBId = createdContactB.data?.contact?.id;
  assert.ok(contactBId, "el contacto de Cliente B debe tener ID");
  const [stageB] = await sql`
    select id from pipeline_stage
    where organization_id = ${organizationB.id}
    order by position limit 1
  `;

  await expectStatus(
    owner,
    "POST",
    "/api/organizations/active",
    { organizationId: organizationA.id },
    200,
    "el dueño vuelve a Cliente A para verificar sus lecturas"
  );
  const foreignStagePhone = `5278${Date.now().toString().slice(-8)}`;
  const foreignStage = await expectStatus(
    owner,
    "POST",
    "/api/contacts",
    {
      name: `Etapa ajena ${runId}`,
      phone: foreignStagePhone,
      email: `foreign-stage-${runId}@vocero.test`,
      stageId: stageB?.id,
    },
    422,
    "no se puede crear un lead en una etapa de Cliente B"
  );
  void foreignStage;
  const [foreignStageContact] = await sql`
    select count(*)::int as total from contact
    where organization_id = ${organizationA.id} and phone = ${foreignStagePhone}
  `;
  check(
    "la etapa ajena se rechaza antes de insertar el contacto",
    foreignStageContact?.total === 0
  );

  console.log("== Llaves y destinos de cerebro por organización ==");
  const savedA = await expectStatus(
    owner,
    "PUT",
    "/api/settings/brain",
    {
      dispatchUrl: "http://127.0.0.1:19001/vocero/dispatch",
      healthUrl: null,
    },
    200,
    "Cliente A guarda su destino de cerebro"
  );
  brainKeyA = savedA.data?.apiKey ?? "";
  check("Cliente A recibe una llave nueva una sola vez", brainKeyA.startsWith("vbk_"));
  const readA = await owner.request("/api/settings/brain");
  check(
    "GET de Ajustes no vuelve a revelar la llave completa",
    readA.response.status === 200 && !JSON.stringify(readA.data).includes(brainKeyA)
  );

  await expectStatus(
    owner,
    "POST",
    "/api/organizations/active",
    { organizationId: organizationB.id },
    200,
    "el dueño cambia a Cliente B para configurar su cerebro"
  );
  const savedB = await expectStatus(
    owner,
    "PUT",
    "/api/settings/brain",
    {
      dispatchUrl: "http://127.0.0.1:19002/vocero/dispatch",
      healthUrl: null,
    },
    200,
    "Cliente B guarda su propio destino de cerebro"
  );
  const firstKeyB = savedB.data?.apiKey ?? "";
  brainKeyB = firstKeyB;
  check(
    "cada organización recibe una llave distinta",
    brainKeyB.startsWith("vbk_") && brainKeyA !== brainKeyB
  );
  const rotatedB = await expectStatus(
    owner,
    "POST",
    "/api/settings/brain/rotate",
    undefined,
    200,
    "Cliente B puede rotar su llave"
  );
  brainKeyB = rotatedB.data?.apiKey ?? "";
  check("la rotación emite una llave nueva", brainKeyB.startsWith("vbk_") && brainKeyB !== firstKeyB);
  const oldKeyB = await owner.request("/api/bot/profile", {
    headers: { "x-api-key": firstKeyB },
  });
  check("la llave anterior de B deja de autenticar inmediatamente", oldKeyB.response.status === 401);
  const activeKeyA = await owner.request("/api/bot/profile", {
    headers: { "x-api-key": brainKeyA },
  });
  check("rotar B no afecta la llave de A", activeKeyA.response.status === 200);

  await expectStatus(
    owner,
    "POST",
    "/api/organizations/active",
    { organizationId: organizationA.id },
    200,
    "el dueño vuelve a Cliente A para continuar el self-test"
  );

  const mediaBId = `ma_e2e_${runId}`;
  const conversationAId = `cv_e2e_a_${runId}`;
  const foreignContactConversationId = `cv_e2e_bad_${runId}`;
  const conversationBId = `cv_e2e_b_${runId}`;
  const messageAId = `msg_e2e_a_${runId}`;
  const messageBId = `msg_e2e_b_${runId}`;
  const crossTenantMessageId = `msg_e2e_cross_${runId}`;
  const runAId = `tr_e2e_a_${runId}`;
  await sql`
    insert into media_asset (id, organization_id, kind, mime_type, caption, storage_path, fetch_status)
    values (${mediaBId}, ${organizationB.id}, 'image', 'image/png', 'caption privada de B', ${`${organizationB.id}/${mediaBId}`}, 'available')
  `;
  await sql`
    insert into conversation (id, organization_id, contact_id, is_test)
    values
      (${conversationAId}, ${organizationA.id}, ${contactId}, false),
      (${foreignContactConversationId}, ${organizationA.id}, ${contactBId}, false),
      (${conversationBId}, ${organizationB.id}, ${contactBId}, false)
  `;
  await sql`
    insert into message (id, organization_id, conversation_id, direction, type, text, media_asset_id, status, origin)
    values
      (${messageAId}, ${organizationA.id}, ${conversationAId}, 'in', 'image', 'mensaje de A', ${mediaBId}, 'delivered', 'operator'),
      (${messageBId}, ${organizationB.id}, ${conversationBId}, 'in', 'text', ${`secreto-mensaje-${runId}`}, null, 'delivered', 'operator'),
      (${crossTenantMessageId}, ${organizationB.id}, ${conversationAId}, 'out', 'text', 'respuesta ajena', null, 'delivered', 'ai')
  `;

  const contextA = await owner.request(
    `/api/bot/context?conversationId=${encodeURIComponent(conversationAId)}`,
    { headers: { "x-api-key": brainKeyA } }
  );
  const contextB = await owner.request(
    `/api/bot/context?conversationId=${encodeURIComponent(conversationBId)}`,
    { headers: { "x-api-key": brainKeyB } }
  );
  const crossAtoB = await owner.request(
    `/api/bot/context?conversationId=${encodeURIComponent(conversationBId)}`,
    { headers: { "x-api-key": brainKeyA } }
  );
  const crossBtoA = await owner.request(
    `/api/bot/context?conversationId=${encodeURIComponent(conversationAId)}`,
    { headers: { "x-api-key": brainKeyB } }
  );
  check("la llave de A lee su conversación", contextA.response.status === 200);
  check("la llave de B lee su conversación", contextB.response.status === 200);
  check("la llave de A no puede leer conversaciones de B", crossAtoB.response.status === 404);
  check("la llave de B no puede leer conversaciones de A", crossBtoA.response.status === 404);
  const crossMutation = await owner.request("/api/bot/ficha", {
    method: "PUT",
    headers: { "x-api-key": brainKeyA },
    body: { conversationId: conversationBId, ficha: { secreto: "cruce" } },
  });
  check("la llave de A tampoco puede modificar conversaciones de B", crossMutation.response.status === 404);
  await sql`
    insert into agent_test_run (id, organization_id, status, score)
    values (${runAId}, ${organizationA.id}, 'done', 100)
  `;
  await sql`
    insert into agent_test_case (id, organization_id, run_id, persona, transcript, status)
    values (${`tc_e2e_b_${runId}`}, ${organizationB.id}, ${runAId}, 'extranjero', ${sql.json([{ text: `transcript privado B ${runId}` }])}, 'done')
  `;

  const badConversation = await expectStatus(
    owner,
    "GET",
    `/api/conversations/${encodeURIComponent(foreignContactConversationId)}/messages`,
    undefined,
    404,
    "la conversación con contacto ajeno se oculta como inexistente"
  );
  void badConversation;
  const listA = await owner.request("/api/conversations");
  check(
    "la lista de Cliente A no mezcla el contacto ni el hilo de Cliente B",
    !(listA.data?.conversations ?? []).some(
      (row) => row.id === foreignContactConversationId || row.contact?.id === contactBId
    )
  );
  const messagesA = await expectStatus(
    owner,
    "GET",
    `/api/conversations/${encodeURIComponent(conversationAId)}/messages`,
    undefined,
    200,
    "Cliente A puede leer sus mensajes"
  );
  const messageDto = messagesA.data?.messages?.find((message) => message.id === messageAId);
  check(
    "un mensaje de Cliente A no incluye metadatos de un adjunto de Cliente B",
    Boolean(messageDto) && messageDto.media == null
  );
  await expectStatus(
    owner,
    "GET",
    `/api/media/${encodeURIComponent(mediaBId)}`,
    undefined,
    404,
    "Cliente A no puede descargar un archivo de Cliente B"
  );
  const searchA = await owner.request(
    `/api/conversations/search-messages?q=${encodeURIComponent(`secreto-mensaje-${runId}`)}`
  );
  check(
    "la búsqueda de Cliente A no encuentra mensajes de Cliente B",
    searchA.response.status === 200 && (searchA.data?.resultados ?? []).length === 0
  );
  const botMetricsA = await owner.request("/api/analytics/bot");
  check(
    "Resultados de A no cuenta como propia una respuesta de B ligada a su conversación",
    botMetricsA.response.status === 200 &&
      botMetricsA.data?.aiReplyRate?.value === 0 &&
      botMetricsA.data?.aiReplyRate?.sample === 1
  );
  const labA = await expectStatus(
    owner,
    "GET",
    `/api/lab/runs/${encodeURIComponent(runAId)}`,
    undefined,
    200,
    "Cliente A puede abrir su corrida del Laboratorio"
  );
  check(
    "la corrida de Cliente A no devuelve casos guardados bajo Cliente B",
    (labA.data?.cases ?? []).length === 0
  );
  await expectStatus(
    owner,
    "POST",
    "/api/organizations/active",
    { organizationId: organizationB.id },
    200,
    "el dueño vuelve a Cliente B para seguir verificando suspensión"
  );

  console.log("== Suspensión y control de invitaciones ==");
  await expectStatus(
    admin,
    "PATCH",
    `/api/platform/organizations/${encodeURIComponent(organizationB.id)}`,
    { status: "suspended" },
    200,
    "el superadmin puede suspender una organización"
  );
  const blocked = await owner.request("/api/contacts");
  check("una sesión activa queda bloqueada al suspender su organización", blocked.response.status === 403, `HTTP ${blocked.response.status}`);
  const botBlocked = await owner.request("/api/bot/profile", {
    headers: { "x-api-key": brainKeyB },
  });
  check("la llave del cerebro de una organización suspendida se rechaza", botBlocked.response.status === 401, `HTTP ${botBlocked.response.status}`);
  await expectStatus(
    admin,
    "PATCH",
    `/api/platform/organizations/${encodeURIComponent(organizationB.id)}`,
    { status: "active" },
    200,
    "el superadmin puede reactivar la organización"
  );
  await expectStatus(owner, "GET", "/api/contacts", undefined, 200, "el acceso vuelve al reactivar");

  const emailC = `cancel-${runId}@vocero.test`;
  const createdC = await expectStatus(
    admin,
    "POST",
    "/api/platform/organizations",
    { name: `Cliente C ${runId}`, ownerEmail: emailC },
    201,
    "se prepara invitación para comprobar cancelación"
  );
  const orgCId = createdC.data?.organization?.id;
  assert.ok(orgCId && createdC.data?.activationUrl, "la tercera organización debe devolver enlace");
  const tokenC = tokenDe(createdC.data.activationUrl);
  const cancelC = await expectStatus(
    admin,
    "DELETE",
    `/api/platform/organizations/${encodeURIComponent(orgCId)}/invitations`,
    undefined,
    200,
    "el superadmin cancela una invitación"
  );
  check("se canceló exactamente una invitación", cancelC.data?.canceled === 1);
  await expectStatus(
    wrongEmail,
    "POST",
    "/api/invitations/lookup",
    { token: tokenC },
    404,
    "un token cancelado ya no se consulta"
  );
  const reissued = await expectStatus(
    admin,
    "POST",
    `/api/platform/organizations/${encodeURIComponent(orgCId)}/invitations`,
    undefined,
    200,
    "el superadmin vuelve a emitir la invitación"
  );
  assert.ok(reissued.data?.activationUrl, "la reemisión debe devolver un enlace nuevo");
  const tokenC2 = tokenDe(reissued.data.activationUrl);
  check("la nueva emisión usa un token distinto", Boolean(tokenC2) && tokenC2 !== tokenC);
  await expectStatus(
    wrongEmail,
    "POST",
    "/api/invitations/lookup",
    { token: tokenC2 },
    200,
    "el token nuevo es válido"
  );
  await expectStatus(
    admin,
    "DELETE",
    `/api/platform/organizations/${encodeURIComponent(orgCId)}/invitations`,
    undefined,
    200,
    "la invitación de prueba se cancela al terminar"
  );

  const emailD = `expired-${runId}@vocero.test`;
  const createdD = await expectStatus(
    admin,
    "POST",
    "/api/platform/organizations",
    { name: `Cliente D ${runId}`, ownerEmail: emailD },
    201,
    "se prepara invitación para comprobar vencimiento"
  );
  assert.ok(createdD.data?.activationUrl, "la cuarta organización debe devolver enlace");
  const tokenD = tokenDe(createdD.data.activationUrl);
  const lookupD = await admin.request("/api/invitations/lookup", {
    method: "POST",
    body: { token: tokenD },
  });
  const tokenHashD = createHash("sha256").update(tokenD).digest("hex");
  await sql`
    update invitation
    set expires_at = now() - interval '1 minute'
    where activation_token_hash = ${tokenHashD}
  `;
  await expectStatus(
    wrongEmail,
    "POST",
    "/api/invitations/lookup",
    { token: tokenD },
    404,
    "una invitación vencida deja de ser válida"
  );
  check("la invitación existió antes de forzar su vencimiento", lookupD.response.status === 200);

  await expectStatus(
    admin,
    "GET",
    "/api/platform/organizations",
    undefined,
    200,
    "el panel administrativo sigue disponible"
  );

  await verificarPantallaCerebro();
} catch (error) {
  failures++;
  console.error("  ✗ error E2E:", error instanceof Error ? error.message : error);
} finally {
  await sql.end();
}

console.log(`\n${checks - failures}/${checks} comprobaciones`);
console.log(failures ? `ROJO: ${failures} fallo(s)` : "VERDE");
process.exit(failures ? 1 : 0);
