import "@fontsource-variable/plus-jakarta-sans/index.css";
import "@fontsource-variable/inter/index.css";
export const viewport = { interactiveWidget: "resizes-content" as const };
import "../globals.css";
import { boot } from "../theme";
import { ThemeSync } from "../theme-switch";

export const metadata = {
  title: "Twiggy Genie",
  description:
    "Ask Genie for food that fits your diet, allergies, time and budget, then order from local restaurants.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The script adds data-theme before React starts, which React would otherwise report as a mismatch.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
      </head>
      <body>
        {children}
        <ThemeSync />
      </body>
    </html>
  );
}
