export type EstadoOrganizacion = "active" | "suspended" | string | null | undefined;

export type InvitacionParaValidar = {
  email: string;
  status: string;
  expiresAt: Date;
  organizationStatus: EstadoOrganizacion;
};

/** La instalación solo puede abrir el tenant validado por una membresía vigente. */
export function accesoDeTenant(
  tieneMembresia: boolean,
  status: EstadoOrganizacion
): "permitido" | "suspendido" | "sin_membresia" {
  if (!tieneMembresia) return "sin_membresia";
  if (status === "suspended") return "suspendido";
  return status === "active" ? "permitido" : "sin_membresia";
}

/** Una invitación exige estado pendiente, correo coincidente y vigencia. */
export function invitacionAceptable(
  invitation: InvitacionParaValidar,
  email: string,
  ahora: Date = new Date()
): boolean {
  return (
    invitation.status === "pending" &&
    invitation.organizationStatus === "active" &&
    invitation.email.trim().toLowerCase() === email.trim().toLowerCase() &&
    invitation.expiresAt.getTime() > ahora.getTime()
  );
}

/** La variable global del cerebro pertenece al tenant original mientras llega fase 3. */
export function puedeUsarCerebroGlobal(slug: string | null | undefined): boolean {
  return slug === "principal";
}
