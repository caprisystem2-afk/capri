// Receive Payment used to live on its own page. It is now a modal on
// the Parties list and on each party's page, so this route redirects
// there — old bookmarks and links keep working.

import { redirect } from "next/navigation";

export default function NewPaymentPage() {
  redirect("/parties");
}
