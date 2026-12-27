import { notFound } from "next/navigation";

// With separate layouts for the app and the docs, unknown addresses need a route to show the 404 page.
export default function Missing() {
  notFound();
}
