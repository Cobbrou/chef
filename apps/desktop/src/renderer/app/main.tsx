import { Toaster } from "@chef/ui/components/sonner";
import { TooltipProvider } from "@chef/ui/components/tooltip";
import { ThemeProvider } from "next-themes";
import { RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { router } from "./router";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Renderer root is missing");
createRoot(root).render(
  <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
    <TooltipProvider>
      <RouterProvider router={router} />
      <Toaster position="bottom-right" />
    </TooltipProvider>
  </ThemeProvider>,
);
