import {
  OrganizationSuspendedError,
  requireSession,
  UnauthorizedError,
} from "@/lib/auth/session";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { resolveMembership } from "@/server/auth/on-signup";
import { subscribe } from "@/server/events/bus";

/**
 * Canal SSE de la bandeja (contrato sse.md).
 * Headers exactos + heartbeat ~25s para sobrevivir detrás de Caddy/Traefik.
 * El servidor no garantiza replay: el cliente hace catch-up con `since=`.
 */
export const dynamic = "force-dynamic";

const HEARTBEAT_MS = 25_000;
const encoder = new TextEncoder();

export async function GET(req: Request) {
  let session;
  try {
    session = await requireSession();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return new Response("No autenticado", { status: 401 });
    }
    if (err instanceof OrganizationSuspendedError) {
      return new Response("La organización está suspendida", { status: 403 });
    }
    throw err;
  }
  const { organizationId, userId } = session;

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup?.();
        }
      };

      send(`: conectado\n\n`);

      let checkedAt = 0;
      let checking: Promise<boolean> | null = null;
      const sigueAutorizado = async () => {
        if (Date.now() - checkedAt < 1000) return true;
        if (!checking) {
          checking = (async () => {
            const current = await leerSesion(req.headers);
            const membership = await resolveMembership(userId, organizationId);
            const ok = Boolean(
              current &&
              current.user.id === userId &&
              current.session.activeOrganizationId === organizationId &&
              membership
            );
            checkedAt = Date.now();
            return ok;
          })().finally(() => {
            checking = null;
          });
        }
        return checking;
      };

      let colaEventos: Promise<void> = Promise.resolve();
      const unsubscribe = subscribe(organizationId, (event) => {
        colaEventos = colaEventos
          .then(async () => {
            if (!(await sigueAutorizado())) {
              cleanup?.();
              return;
            }
            send(
              `event: ${event.type}\n` +
                `id: ${Date.now()}\n` +
                `data: ${JSON.stringify(event.data)}\n\n`
            );
          })
          .catch(() => cleanup?.());
      });

      const heartbeat = setInterval(() => {
        void sigueAutorizado().then((ok) => {
          if (ok) send(`: ping\n\n`);
          else cleanup?.();
        }).catch(() => cleanup?.());
      }, HEARTBEAT_MS);

      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // ya cerrado
        }
      };

      req.signal.addEventListener("abort", () => cleanup?.());
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      Connection: "keep-alive",
    },
  });
}
