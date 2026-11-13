import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Reads `?restart=1` once when the page mounts, then removes it from the URL.
 * Keeping the flag in the URL would restart the session again on every refresh.
 */
export function useRestartParam(): boolean {
  const [search, setSearch] = useSearchParams();
  const [restart] = useState(() => search.get("restart") === "1");
  useEffect(() => {
    if (search.has("restart")) {
      const next = new URLSearchParams(search);
      next.delete("restart");
      setSearch(next, { replace: true });
    }
    // Only on mount: the flag is captured once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return restart;
}
