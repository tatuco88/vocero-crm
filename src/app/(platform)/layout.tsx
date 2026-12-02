export default function PlatformLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <main className="min-h-screen bg-subtle text-foreground">{children}</main>;
}
