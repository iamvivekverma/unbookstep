import { notFound } from "next/navigation";
import AdminGate from "@/components/AdminGate";
import { adminMetadata, verifyAdminServer } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  return adminMetadata("AI Assistant");
}

export default async function AdminAIPage() {
  const gate = await verifyAdminServer();
  if (gate.state === "denied") notFound();

  return <AdminGate view="ai" initialEmail={gate.state === "authorized" ? gate.email : undefined} />;
}
