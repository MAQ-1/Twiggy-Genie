import "@fontsource-variable/plus-jakarta-sans/index.css";
import "@fontsource-variable/inter/index.css";
export const viewport = { interactiveWidget: "resizes-content" as const };
import "./globals.css";

export const metadata = {
  title: "Twiggy Genie",
  description:
    "Ask Genie for food that fits your diet, allergies, time and budget, then order from local restaurants.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
