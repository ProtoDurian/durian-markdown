import React from "react";

/** A native 44 px touch box can paint a 32 px field without stealing a neighbour's tap. */
export function TapField({ children, fit = false }: { children: React.ReactNode; fit?: boolean }) {
  return <span className={`dh-tap-field${fit ? " is-fit" : ""}`}>{children}</span>;
}
