import { Suspense } from "react";
import { OfflineBanner } from "@/components/pwa/OfflineBanner";
import { AppNav, AppNavActive } from "@/components/shell/AppNav";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh md:pl-20 xl:pl-60">
      <Suspense fallback={<AppNav path="" />}>
        <AppNavActive />
      </Suspense>
      <div className="mx-auto w-full max-w-6xl px-4 pb-32 pt-6 md:px-8 md:pb-12">
        <OfflineBanner />
        {children}
      </div>
    </div>
  );
}
