import Image from "next/image";
import { notFound } from "next/navigation";
import { recEnabled } from "@/lib/recruitment/flags";

export const dynamic = "force-dynamic";

/**
 * The Recruitment pages that work without signing in: /apply/<token> (the application form) and /offer/<token> (a candidate's offer). The
 * link is the key; src/proxy.ts lets these addresses through without a hub session.
 */
export default function RecPublicLayout({ children }: { children: React.ReactNode }) {
  if (!recEnabled()) notFound();
  return (
    <div className="min-h-dvh bg-alt">
      <header className="flex h-16 items-center gap-3 border-b border-line bg-white px-5 sm:px-8">
        <Image src="/mccia-logo.png" alt="MCCIA" width={134} height={36} priority className="h-8 w-auto" />
        <span className="border-l border-line pl-3 text-[0.68rem] font-bold uppercase tracking-widest text-primary">Careers</span>
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
