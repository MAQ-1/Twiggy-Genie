import "@fontsource-variable/manrope/index.css";
import "@fontsource-variable/inter/index.css";
export const viewport = { interactiveWidget: "resizes-content" as const };
import "./globals.css";

export const metadata = { title: "Twiggy Genie" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
