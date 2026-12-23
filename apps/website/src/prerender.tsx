import { StrictMode } from "react";
import { renderToString } from "react-dom/server";

import { LandingPage } from "./components/LandingPage";

export const renderPage = () =>
  renderToString(
    <StrictMode>
      <LandingPage />
    </StrictMode>,
  );
