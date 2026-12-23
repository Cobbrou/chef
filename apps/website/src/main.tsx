import "./styles/global.css";
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";

import { LandingPage } from "./components/LandingPage";

const root = document.getElementById("root");

if (!root) throw new Error("Expected the page root");

const page = (
  <StrictMode>
    <LandingPage />
  </StrictMode>
);

if (root.hasChildNodes()) hydrateRoot(root, page);
else createRoot(root).render(page);
