import { authCallbackUrl, safeReturnPath } from "./deployment";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase, backend } from "./supabase";

export type Role = "owner" | "admin" | "student";

interface AuthContextValue {
  configured: boolean;
  /** Session check has finished. */
  loading: boolean;
  /** Session AND role for the current user are known. Route guards must wait for this. */
  ready: boolean;
  user: User | null;
  /** Role for the current user; null for guests, or while the role is unknown. */
  role: Role | null;
  /** The role lookup failed; the UI should offer a retry instead of treating the user as a student. */
  roleError: boolean;
  isGuest: boolean;
  isStaff: boolean;
  signInWithGoogle: (next?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

interface RoleResult {
  userId: string;
  role: Role | null;
  failed: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoading, setSessionLoading] = useState(isSupabaseConfigured);
  const [roleResult, setRoleResult] = useState<RoleResult | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        setSessionLoading(false);
      })
      .catch(() => {
        if (active) {
          setSession(null);
          setSessionLoading(false);
        }
      });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) =>
      setSession(next),
    );
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;

  // Fetch the role for the current user only. Results are tagged with the user id,
  // so a slow response for a previous user can never be applied to the current one.
  useEffect(() => {
    if (!supabase || !userId) return;
    let active = true;
    supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        setRoleResult({
          userId,
          role: error ? null : ((data?.role as Role | undefined) ?? null),
          failed: Boolean(error),
        });
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const roleKnown = !userId || roleResult?.userId === userId;
  const currentRole =
    userId && roleResult?.userId === userId ? roleResult.role : null;
  const roleError = Boolean(
    userId && roleResult?.userId === userId && roleResult.failed,
  );

  const value = useMemo<AuthContextValue>(() => {
    const user = session?.user ?? null;
    const ready = !sessionLoading && roleKnown;
    return {
      configured: isSupabaseConfigured,
      loading: sessionLoading,
      ready,
      user,
      role: currentRole,
      roleError,
      isGuest: !user,
      isStaff: currentRole === "owner" || currentRole === "admin",
      signInWithGoogle: async (next = "/subjects") => {
        if (!supabase) throw new Error("Supabase is not configured.");
        if (backend.preview) {
          try {
            sessionStorage.setItem("med26-auth-return", safeReturnPath(next));
          } catch {
            /* Callback safely falls back to Subjects. */
          }
        }
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            // Keep the callback inside the active deployment, including the
            // repository path used by GitHub Pages.
            redirectTo:
              import.meta.env.BASE_URL === "/"
                ? authCallbackUrl(window.location.origin)
                : new URL(
                    `${import.meta.env.BASE_URL}#/auth/callback`,
                    window.location.origin,
                  ).href,
          },
        });
        if (error) throw error;
      },
      signOut: async () => {
        if (!supabase) return;
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      },
    };
  }, [session, sessionLoading, roleKnown, currentRole, roleError]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
