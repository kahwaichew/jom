import Link from "next/link";
import { JomLogo } from "@/components/brand/JomLogo";

export default function Splash() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-between bg-lime px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-16 text-forest">
      <div />
      <div className="flex flex-col items-center">
        <h1 className="sr-only">Jom</h1>
        <JomLogo className="w-56 text-white sm:w-72" />
        <p className="mt-3 max-w-56 text-center text-sm font-semibold text-white sm:max-w-72">Plan to go, go as planned.</p>
      </div>
      <div className="flex w-full max-w-sm flex-col items-center gap-4">
        <Link
          href="/sign-in"
          className="flex h-12 w-full items-center justify-center rounded-[14px] bg-forest font-bold text-lime"
        >
          Get started
        </Link>
        <Link href="/sign-in" className="text-sm font-bold">
          I already have an account
        </Link>
      </div>
    </main>
  );
}
