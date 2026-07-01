"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { getSupabaseClient, supabaseConfigured } from "@/lib/supabase";
import { useAppStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HistoryIcon, LogOutIcon, UserIcon } from "lucide-react";

export function UserNav() {
  const router = useRouter();
  const { user, setUser } = useAppStore();

  // Sync Supabase session → store on mount + auth state changes
  useEffect(() => {
    if (!supabaseConfigured) return;
    const supabase = getSupabaseClient();

    supabase.auth.getSession().then(({ data }: { data: { session: Session | null } }) => {
      const s = data.session;
      if (s?.user) setUser({ id: s.user.id, email: s.user.email });
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event: AuthChangeEvent, session: Session | null) => {
        if (session?.user) {
          setUser({ id: session.user.id, email: session.user.email });
        } else {
          setUser(null);
          if (event === "SIGNED_OUT") {
            router.push("/login");
          }
          if (event === "TOKEN_REFRESHED" && !session) {
            toast.error("Session expired — please sign in again.");
            router.push("/login");
          }
        }
      }
    );

    return () => subscription.unsubscribe();
  }, [setUser, router]);

  async function handleLogout() {
    if (supabaseConfigured) await getSupabaseClient().auth.signOut();
  }

  if (!user) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="flex items-center gap-2">
          <UserIcon className="h-4 w-4" />
          <span className="max-w-[160px] truncate text-sm hidden sm:block">
            {user.email}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={() => router.push("/history")}>
          <HistoryIcon className="mr-2 h-4 w-4" />
          Analysis history
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
          <LogOutIcon className="mr-2 h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
