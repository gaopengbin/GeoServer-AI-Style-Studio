import React from "react";
import { createRoot } from "react-dom/client";

import { App } from "@/app/App";
import "@/styles/app.css";

createRoot(document.getElementById("app")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
