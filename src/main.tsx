import "@fontsource-variable/nunito";
// Cinematic's fonts (D-015, D-023), loaded only when that look is on.
import "@fontsource-variable/inter";
import "@fontsource-variable/archivo/wdth.css";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/looks.css";
import "./styles/views.css";
import "./styles/bigpicture.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { router } from "./app/router";
import { FloatingPlayerApp } from "./features/music/FloatingPlayer";
import { FLOATING_WINDOW } from "./lib/music/floating";
import { startEdgeFades } from "./lib/edgeFade";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 } },
});

startEdgeFades();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {/* The floating music player's window (D-328) shows it alone; the main window, Digitify. */}
      {getCurrentWindow().label === FLOATING_WINDOW ? <FloatingPlayerApp /> : <RouterProvider router={router} />}
    </QueryClientProvider>
  </StrictMode>,
);
