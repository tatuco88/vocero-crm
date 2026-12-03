import { afterEach, describe, expect, it, vi } from "vitest";
import { publish, subscribe, type SseEvent } from "@/server/events/bus";

const evento: SseEvent = {
  type: "conversation.deleted",
  data: { conversationId: "cv_1", contactId: "ct_1", contactDeleted: false },
};

describe("bus SSE por organización", () => {
  const cleanup: (() => void)[] = [];

  afterEach(() => {
    cleanup.splice(0).forEach((unsubscribe) => unsubscribe());
  });

  it("entrega el evento solo a suscriptores del tenant indicado", () => {
    const clienteA = vi.fn();
    const clienteB = vi.fn();
    cleanup.push(subscribe("org_fase2_a", clienteA));
    cleanup.push(subscribe("org_fase2_b", clienteB));

    publish("org_fase2_a", evento);

    expect(clienteA).toHaveBeenCalledOnce();
    expect(clienteA).toHaveBeenCalledWith(evento);
    expect(clienteB).not.toHaveBeenCalled();
  });
});
