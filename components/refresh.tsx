"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
export function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, 20000);
    return () => clearInterval(timer);
  }, [router]);
  return <button onClick={() => router.refresh()}>Refresh now</button>;
}
