import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect } from "react";

import { reportLovableError } from "../lib/lovable-error-reporting";
import { WindowFrame } from "@/components/desktop/WindowFrame";
import { AegisProvider } from "@/lib/aegis-store";

function NotFoundComponent() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="font-display text-6xl font-bold text-primary/30 text-glow">404</p>
      <p className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground">
        Sector not found
      </p>
      <Link
        to="/"
        className="mt-2 border border-hud-line px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-primary transition-colors hover:bg-primary/10"
      >
        Return to console
      </Link>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-[11px] uppercase tracking-[0.28em] text-alert">Kernel fault</p>
      <p className="max-w-md text-[12px] text-muted-foreground">
        The recovery console hit an unexpected fault. The evidence chain on disk is untouched.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button
          onClick={() => {
            router.invalidate();
            reset();
          }}
          className="border border-hud-line bg-primary/10 px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-primary transition-colors hover:bg-primary/20"
        >
          Retry
        </button>
        <Link
          to="/"
          className="border border-hud-line px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-muted-foreground transition-colors hover:text-foreground"
        >
          Console
        </Link>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <AegisProvider>
        <WindowFrame>
          <Outlet />
        </WindowFrame>
      </AegisProvider>
    </QueryClientProvider>
  );
}
