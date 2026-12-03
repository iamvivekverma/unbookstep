import { notFound } from "next/navigation";
import AdminGate from "@/components/AdminGate";
import { adminMetadata, verifyAdminServer } from "@/lib/admin-auth";

// The admin area is private: keep it out of search engines and never cache it,
// so an authorised session is always re-checked on the server per request.
export const dynamic = "force-dynamic";

export function generateMetadata() {
  return adminMetadata("Admin");
}

export default async function AdminPage() {
  const gate = await verifyAdminServer();
  if (gate.state === "denied") notFound();

  return <AdminGate view="studio" initialEmail={gate.state === "authorized" ? gate.email : undefined} />;
}
