"use client";

import { useEffect } from "react";

/** Prevent mouse wheel scrolling from changing focused number inputs. */
export function NumberInputWheelGuard() {
  useEffect(() => {
    function onWheel(event: WheelEvent) {
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement &&
        active.type === "number" &&
        (event.target === active ||
          (event.target instanceof Node && active.contains(event.target)))
      ) {
        active.blur();
      }
    }

    document.addEventListener("wheel", onWheel, { capture: true, passive: true });
    return () => {
      document.removeEventListener("wheel", onWheel, { capture: true });
    };
  }, []);

  return null;
}
