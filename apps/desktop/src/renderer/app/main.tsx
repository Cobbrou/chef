import { Toaster } from "@chef/ui/components/sonner";
import { TooltipProvider } from "@chef/ui/components/tooltip";
import { RouterProvider } from "@tanstack/react-router";
import { ThemeProvider } from "next-themes";
import { createRoot } from "react-dom/client";

import { router } from "./router";

import "./styles.css";

const root = document.getElementById("root");

if (!root) throw new Error("Renderer root is missing");

createRoot(root).render(
  <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
    <TooltipProvider delay={400}>
      <RouterProvider router={router} />
      {/* Left side: Project drawers open on the right and keep their primary action at the bottom. */}
      <Toaster position="bottom-left" />
    </TooltipProvider>
  </ThemeProvider>,
);
