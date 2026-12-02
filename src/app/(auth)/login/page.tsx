"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { signIn } from "@/lib/auth/client";
import { siguienteSeguro } from "@/lib/oauth-next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [mostrarPassword, setMostrarPassword] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const { error: err } = await signIn.email({ email, password });
      if (err) {
        setError(
          err.status === 429
            ? "Demasiados intentos. Espera unos minutos y vuelve a probar."
            : "El correo o la contraseña no son correctos."
        );
        return;
      }

      // 069 — El OAuth del MCP solo puede volver a una ruta propia de `/oauth/`.
      const next = siguienteSeguro(
        new URLSearchParams(window.location.search).get("next") ?? undefined
      );
      if (next) {
        window.location.assign(next);
        return;
      }

      // La raíz decide si corresponde mostrar la guía o la Bandeja.
      router.push("/");
      router.refresh();
    } catch {
      setError("No pudimos conectar con el servidor. Inténtalo otra vez.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="border-0 bg-transparent shadow-none">
      <CardHeader className="gap-3 p-0 pb-8">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-text">
          Tu espacio de trabajo
        </p>
        <h1 className="font-[var(--font-archivo)] text-3xl font-semibold leading-tight tracking-[-0.04em] text-foreground sm:text-[2.15rem]">
          Iniciar sesión
        </h1>
        <p className="max-w-sm text-[15px] leading-6 text-muted-foreground">
          Ingresa tus datos para continuar con tu equipo.
        </p>
      </CardHeader>

      <CardContent className="p-0">
        <form onSubmit={onSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="email" className="text-sm font-semibold">
              Correo electrónico
            </Label>
            <Input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "login-error" : undefined}
              className="h-12 rounded-xl bg-background px-4 text-base shadow-none placeholder:text-text-4 focus-visible:ring-2"
              placeholder="nombre@empresa.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password" className="text-sm font-semibold">
              Contraseña
            </Label>
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={mostrarPassword ? "text" : "password"}
                autoComplete="current-password"
                enterKeyHint="done"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "login-error" : undefined}
                className="h-12 rounded-xl bg-background py-2 pl-4 pr-12 text-base shadow-none placeholder:text-text-4 focus-visible:ring-2"
                placeholder="Tu contraseña"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="absolute inset-y-0 right-1.5 inline-flex w-10 items-center justify-center rounded-lg text-text-3 transition-colors hover:bg-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                aria-controls="password"
                aria-pressed={mostrarPassword}
                onClick={() => setMostrarPassword((visible) => !visible)}
              >
                {mostrarPassword ? (
                  <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
                ) : (
                  <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <p
              id="login-error"
              className="rounded-xl border border-danger-soft bg-danger-tint px-4 py-3 text-sm leading-5 text-danger-text"
              role="alert"
            >
              {error}
            </p>
          )}

          <Button
            type="submit"
            size="lg"
            className="h-12 w-full justify-between rounded-xl px-5 text-[15px]"
            disabled={loading}
          >
            <span className="inline-flex items-center gap-2">
              {loading && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {loading ? "Validando acceso…" : "Entrar a mi cuenta"}
            </span>
            {!loading && <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />}
          </Button>

          <p className="pt-2 text-center text-sm leading-6 text-muted-foreground">
            ¿Necesitas crear la primera cuenta?{" "}
            <Link
              href="/register"
              className="font-semibold text-brand-text underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Configúrala aquí
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
