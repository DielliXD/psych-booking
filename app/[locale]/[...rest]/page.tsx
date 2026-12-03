import { notFound } from "next/navigation";
// Unknown paths under /sq or /en get our own 404 instead of Next's default.
export default function CatchAll() {
  notFound();
}
