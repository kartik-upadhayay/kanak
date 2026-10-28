import { BrowserRouter, Route, Routes } from "react-router";
import { TopBar } from "./ui/TopBar.tsx";
import { SimProvider, useSimLoad, type Sim } from "./lib/world.tsx";
import { MapScreen } from "./screens/MapScreen.tsx";
import { QueueScreen } from "./screens/QueueScreen.tsx";
import { DispatchScreen } from "./screens/DispatchScreen.tsx";
import { LedgerScreen } from "./screens/LedgerScreen.tsx";
import { HowScreen } from "./screens/HowScreen.tsx";
import { useT } from "./lib/params.ts";
import type { StringKey } from "./core/i18n/strings.ts";

function Screens() {
  const t = useT();
  const load = useSimLoad();
  if (load.state === "loading") {
    return (
      <div className="loading" role="status">
        <div className="loading-sheet notebook" aria-hidden />
        <p>{t("map.loading")}</p>
      </div>
    );
  }
  if (load.state === "error") {
    return (
      <div className="loading" role="alert">
        <p>{load.message}</p>
      </div>
    );
  }
  const sim: Sim = load.sim;
  return (
    <Routes>
      <Route path="/" element={<MapScreen sim={sim} />} />
      <Route path="/queue" element={<QueueScreen sim={sim} />} />
      <Route path="/dispatch" element={<DispatchScreen sim={sim} />} />
      <Route path="/verify" element={<Later k="nav.verify" />} />
      <Route path="/ledger" element={<LedgerScreen sim={sim} />} />
      <Route path="/how" element={<HowScreen />} />
    </Routes>
  );
}

function Later({ k }: { k: StringKey }) {
  const t = useT();
  return (
    <div className="loading">
      <h1>{t(k)}</h1>
      <p className="muted">Next on the build list.</p>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <SimProvider>
        <div className="app">
          <TopBar />
          <main className="app-main">
            <Screens />
          </main>
        </div>
      </SimProvider>
    </BrowserRouter>
  );
}
