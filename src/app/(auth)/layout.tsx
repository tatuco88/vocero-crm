import Image from "next/image";
import { isVoceroName } from "@/lib/brand";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { getBranding } from "@/server/branding";
import { BrandLogo } from "@/components/brand-mark";

function AuthLogo({
  branding,
  vocero,
  invertido = false,
}: {
  branding: Awaited<ReturnType<typeof getBranding>>;
  vocero: boolean;
  invertido?: boolean;
}) {
  if (vocero && !branding.favicon) {
    return (
      <Image
        src={
          invertido
            ? "/branding/utopic-isologo-negative.svg"
            : "/branding/utopic-isologo-positive.svg"
        }
        alt="U-Topic Marketing"
        width={196}
        height={99}
        priority
        className="h-auto w-[164px] object-contain sm:w-[180px]"
      />
    );
  }
  return (
    <BrandLogo
      branding={branding}
      size="lg"
      className={invertido ? "text-[#fffdf6]" : undefined}
    />
  );
}

/** Marco de acceso compartido por login, invitaciones y autorización OAuth. */
export default async function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const branding = await getBranding().catch(() => DEFAULT_BRANDING);
  const vocero = isVoceroName(branding.name);

  return (
    <main className="auth-page min-h-dvh bg-background text-foreground">
      <div className="mx-auto grid min-h-dvh w-full max-w-[1600px] grid-cols-1 lg:grid-cols-[minmax(0,0.96fr)_minmax(480px,1.04fr)]">
        <aside className="auth-brand-panel relative hidden min-h-dvh overflow-hidden px-12 py-10 lg:flex lg:flex-col lg:justify-between xl:px-16 xl:py-12">
          <div className="auth-orbit auth-orbit-one" aria-hidden="true" />
          <div className="auth-orbit auth-orbit-two" aria-hidden="true" />
          <div className="auth-orbit-dot" aria-hidden="true" />

          <div className="relative z-10">
            <AuthLogo branding={branding} vocero={vocero} invertido />
          </div>

          <div className="relative z-10 max-w-xl pb-16 xl:pb-24">
            <p className="mb-5 text-xs font-bold uppercase tracking-[0.2em] text-[#48c4c9]">
              {vocero ? "U-Topic Marketing · CRM" : "Espacio de trabajo"}
            </p>
            <h1 className="max-w-[13ch] font-[var(--font-archivo)] text-5xl font-semibold leading-[1.08] tracking-[-0.045em] text-[#fffdf6] xl:text-6xl">
              {vocero
                ? "Cada conversación abre una oportunidad."
                : `Bienvenido a ${branding.name}.`}
            </h1>
            <p className="mt-6 max-w-md text-base leading-7 text-[#c5d0d0] xl:text-lg xl:leading-8">
              {vocero
                ? "Organiza tus chats, acompaña cada oportunidad y mantén a tu equipo en sintonía."
                : "Accede a las conversaciones y oportunidades de tu equipo desde un solo lugar."}
            </p>
          </div>

          <p className="relative z-10 text-sm text-[#9baaaa]">
            {vocero
              ? "Un solo espacio para conversar, organizar y avanzar."
              : `Acceso privado · ${branding.name}`}
          </p>
        </aside>

        <section className="flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8 lg:px-14 xl:px-20">
          <div className="w-full max-w-[420px]">
            <div className="mb-12 lg:hidden">
              <AuthLogo branding={branding} vocero={vocero} />
            </div>
            {children}
            <p className="mt-10 text-center text-xs leading-5 text-text-3">
              {vocero
                ? "Una experiencia de U-Topic Marketing"
                : `Espacio privado de ${branding.name}`}
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
