import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import Landing from "./landing/Landing";

// Two routes, no router library: the landing page ships in the entry chunk for a fast first
// paint, and the console (with its animation and polling code) loads only on /console.
const Console = lazy(() => import("./App"));
const isConsole = window.location.pathname.replace(/\/+$/, "").startsWith("/console");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isConsole ? (
      <Suspense fallback={null}>
        <Console />
      </Suspense>
    ) : (
      <Landing />
    )}
  </StrictMode>,
);
