// New Bill used to live on its own page. It is now a modal on /sales,
// so this route redirects there — old bookmarks and links keep working.

import { redirect } from "next/navigation";

export default function NewBillPage() {
  redirect("/sales");
}
