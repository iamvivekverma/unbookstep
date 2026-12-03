"use client";

import { useEffect, useState } from "react";
import { registerSignInDialog } from "@/features/auth/AuthProvider";
import SignInModal from "./SignInModal";

/**
 * Mounts the single sign-in dialog and connects it to signIn(). Rendered once in the root
 * layout, so any component can call signIn() and get the popup, with no page navigation.
 */
export default function SignInModalHost() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    registerSignInDialog(() => setOpen(true));
    return () => registerSignInDialog(null);
  }, []);

  return <SignInModal isOpen={open} onClose={() => setOpen(false)} />;
}
