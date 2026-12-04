import { authCallbackUrl, safeReturnPath } from "./deployment";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "./supabase";

export type Role = "owner" | "admin" | "student";

interface AuthContextValue {
  configured: boolean;
  /** The initial session check is still in progress. */
  loading: boolean;
  /** Session AND role for the current user are known. Route guards must wait for this. */
  ready: boolean;
  sessionError: boolean;
  retrySession: () => void;
  user: User | null;
  /** Role for the current user; null for guests, or while the role is unknown. */
  role: Role | null;
  /** A missing, invalid, or unavailable profile must not be treated as a student. */
  roleError: boolean;
  retryRole: () => void;
  isGuest: boolean;
  isStaff: boolean;
  signInWithGoogle: (next?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

interface RoleResult {
  userId: string;
  revision: number;
  role: Role | null;
  failed: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState({
    session: null as Session | null,
    loading: isSupabaseConfigured,
    revision: 0,
    roleRefresh: 0,
    sessionError: false,
  });
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [roleResult, setRoleResult] = useState<RoleResult | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    let authEvents = 0;
    const updateSession = (session: Session | null, event = "INITIAL_SESSION") => {
      if (!active) return;
      setAuthState((previous) => {
        const sameUser = Boolean(session && previous.session?.user.id === session.user.id);
        // Supabase emits SIGNED_IN again on tab focus. Do not reset a live quiz
        // or re-query the profile for an unchanged session.
        if (sameUser && !previous.loading && event === "SIGNED_IN" &&
          previous.session?.access_token === session?.access_token) {
          return { ...previous, session, sessionError: false };
        }
        // Token renewal is not an account switch. Revalidate the current role
        // in the background without toggling ready and destroying study state.
        // Server RLS remains authoritative while that lookup is in flight.
        if (sameUser && !previous.loading && event === "TOKEN_REFRESHED") {
          return { ...previous, session, sessionError: false, roleRefresh: previous.roleRefresh + 1 };
        }
        return { session, loading: false, revision: previous.revision + 1, roleRefresh: 0, sessionError: false };
      });
    };
    const failSession = () => {
      if (!active) return;
      // Unknown authentication is not a confirmed guest: do not save a logged-in
      // student's work into guest storage after a transient refresh/network error.
      setAuthState((previous) => ({
        ...previous, session: null, loading: false,
        revision: previous.revision + 1, sessionError: true,
      }));
    };
    // Subscribe first: an auth event is newer than the pending initial snapshot.
    // Keep this callback synchronous to avoid Supabase's auth-lock deadlock.
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      // INITIAL_SESSION omits the lookup error. Let getSession establish whether
      // a null session is a genuine guest or an unavailable session check.
      if (event === "INITIAL_SESSION") return;
      authEvents += 1;
      updateSession(next, event);
    });
    const initialEvents = authEvents;
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (active && authEvents === initialEvents) {
          if (error) failSession();
          else updateSession(data.session);
        }
      })
      .catch(() => {
        if (active && authEvents === initialEvents) failSession();
      });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [sessionAttempt]);

  const { session, loading: sessionLoading, revision, roleRefresh, sessionError } = authState;
  const userId = session?.user.id ?? null;

  // Tag both the user and the auth revision. Signing out and back in as the same
  // user must never temporarily reuse the previous session's staff role.
  useEffect(() => {
    if (!supabase || !userId) return;
    let active = true;
    const failed = () => {
      if (active) setRoleResult({ userId, revision, role: null, failed: true });
    };
    supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        const role = data?.role;
        if (error || (role !== "owner" && role !== "admin" && role !== "student")) {
          failed();
          return;
        }
        setRoleResult({ userId, revision, role, failed: false });
      }, failed);
    return () => {
      active = false;
    };
  }, [userId, revision, roleRefresh]);

  const currentResult =
    roleResult?.userId === userId && roleResult.revision === revision
      ? roleResult
      : null;
  const roleKnown = !userId || Boolean(currentResult);
  const currentRole = userId ? currentResult?.role ?? null : null;
  const roleError = Boolean(userId && currentResult?.failed);

  const value = useMemo<AuthContextValue>(() => {
    const user = session?.user ?? null;
    const ready = !sessionLoading && !sessionError && roleKnown;
    return {
      configured: isSupabaseConfigured,
      loading: sessionLoading,
      ready,
      sessionError,
      retrySession: () => {
        setAuthState((previous) => ({ ...previous, loading: isSupabaseConfigured, sessionError: false }));
        setSessionAttempt((attempt) => attempt + 1);
      },
      user,
      role: currentRole,
      roleError,
      retryRole: () => setAuthState((previous) => ({
        ...previous,
        revision: previous.revision + 1,
      })),
      isGuest: ready && !user,
      isStaff: currentRole === "owner" || currentRole === "admin",
      signInWithGoogle: async (next = "/subjects") => {
        if (!supabase) throw new Error("Supabase is not configured.");
        try {
          // Production and previews both need the requested route after OAuth.
          sessionStorage.setItem("med26-auth-return", safeReturnPath(next));
        } catch {
          try { sessionStorage.removeItem("med26-auth-return"); } catch { /* Unavailable storage */ }
        }
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: authCallbackUrl(window.location.origin, import.meta.env.BASE_URL),
          },
        });
        if (error) {
          try { sessionStorage.removeItem("med26-auth-return"); } catch { /* Unavailable storage */ }
          throw error;
        }
      },
      signOut: async () => {
        if (!supabase) return;
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      },
    };
  }, [session, sessionLoading, sessionError, roleKnown, currentRole, roleError]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

// Academic choices are browser preferences, not server-side authorization.
// Retain the legacy guest choice; new account choices are isolated by user id.
const ACADEMIC_STORAGE_KEY = "med26-academic-context-v2";
const ACADEMIC_CHANGE_EVENT = "med26-academic-change";
export const academicYears = [
  { value: "second_medicine", label: "السنة الثانية", detail: "طب وجراحة" },
  { value: "third_medicine", label: "السنة الثالثة", detail: "طب وجراحة" },
  { value: "fourth_medicine", label: "السنة الرابعة", detail: "طب وجراحة" },
  { value: "fifth_medicine", label: "السنة الخامسة", detail: "طب وجراحة" },
  { value: "sixth_medicine", label: "السنة السادسة", detail: "طب وجراحة" },
] as const;
export type AcademicYear = (typeof academicYears)[number]["value"];
export interface AcademicContext {
  year?: AcademicYear;
  module?: "MSS";
}

export function parseAcademicContext(raw: string | null): AcademicContext {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const context = value as Record<string, unknown>;
    const year = academicYears.find((item) => item.value === context.year)?.value;
    if (!year) return {};
    return {
      year,
      module: year === "second_medicine" && context.module === "MSS" ? "MSS" : undefined,
    };
  } catch {
    return {};
  }
}

function academicSnapshot(userId: string | null): string | null {
  try {
    const scoped = userId ? localStorage.getItem(`${ACADEMIC_STORAGE_KEY}:${userId}`) : null;
    // Preserve existing pre-audit choices as the default for an unmigrated account.
    return scoped ?? localStorage.getItem(ACADEMIC_STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribeAcademicChoice(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(ACADEMIC_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(ACADEMIC_CHANGE_EVENT, onChange);
  };
}

export function useAcademicContext(): AcademicContext {
  const { user } = useAuth();
  const raw = useSyncExternalStore(
    subscribeAcademicChoice,
    () => academicSnapshot(user?.id ?? null),
    () => null,
  );
  return useMemo(() => parseAcademicContext(raw), [raw]);
}

/** Throws on unavailable/full storage so the caller can offer an actionable retry. */
export function saveAcademicContext(userId: string | null, context: AcademicContext): void {
  const valid = parseAcademicContext(JSON.stringify(context));
  if (!valid.year) throw new Error("Invalid academic year");
  const key = userId ? `${ACADEMIC_STORAGE_KEY}:${userId}` : ACADEMIC_STORAGE_KEY;
  localStorage.setItem(key, JSON.stringify({ ...valid, updatedAt: new Date().toISOString() }));
  window.dispatchEvent(new Event(ACADEMIC_CHANGE_EVENT));
}
