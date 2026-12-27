import "@fontsource-variable/plus-jakarta-sans/index.css";
import "@fontsource-variable/inter/index.css";
import "fumadocs-ui/style.css";
import "./docs.css";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";
import type { ReactNode } from "react";
import { key } from "../theme";
import { Logo } from "../ui";
import { source } from "./source";

// A separate root layout, so the app's styles and the docs' styles never load on the same page.
export default function DocsRoot({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {/* Shares the light, dark or system choice with the app. */}
        <RootProvider search={{ enabled: false }} theme={{ storageKey: key, defaultTheme: "system", hotKey: false }}>
          <DocsLayout
            tree={source.getPageTree()}
            tabs={false}
            nav={{ title: <span className="docsBrand"><Logo />Twiggy docs</span>, url: "/docs/mcp" }}
            links={[{ text: "Open Twiggy", url: "/" }]}
          >
            {children}
          </DocsLayout>
        </RootProvider>
      </body>
    </html>
  );
}
