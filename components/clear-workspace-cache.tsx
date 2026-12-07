"use client";

import { useEffect } from "react";

export function ClearWorkspaceCache() {
  useEffect(() => {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("ptero_cache_v1_")) localStorage.removeItem(key);
      }
    } catch {
      // Browser storage may be disabled.
    }
  }, []);
  return null;
}
