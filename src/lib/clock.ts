import { useEffect, useState } from "react";

/** The time now, renewed as each minute begins, so a clock turns with the computer's (D-287). */
export function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    const next = () => {
      const at = new Date();
      setNow(at);
      timer = window.setTimeout(next, 60_000 - (at.getSeconds() * 1000 + at.getMilliseconds()) + 50);
    };
    timer = window.setTimeout(next, 60_000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
    // Back from sleep, or the computer's clock changed: at once.
    const wake = () => document.visibilityState === "visible" && setNow(new Date());
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return now;
}

/** The time of day as the computer shows it: its own 12 or 24 hours. */
export const timeOfDay = (at: Date) => at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
