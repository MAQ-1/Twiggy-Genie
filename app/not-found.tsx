import Link from "next/link";
import { GenieMark } from "./ui";

export const metadata = { title: "Page not found · Twiggy Genie" };
export default function NotFound() {
  return (
    <main className="wrap notice">
      <GenieMark />
      <h1>Page not found</h1>
      <p>This page doesn’t exist or has moved.</p>
      <Link href="/">Back to Twiggy Genie</Link>
    </main>
  );
}
