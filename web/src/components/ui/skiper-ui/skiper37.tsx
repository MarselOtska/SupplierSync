"use client";

import NumberFlow from "@number-flow/react";

/**
 * Animated counter built on NumberFlow, the technique used by Skiper UI skiper37.
 * Respects prefers-reduced-motion through NumberFlow's own handling.
 */
export const AnimatedNumber = ({
  value,
  className,
}: {
  value: number;
  className?: string;
}) => (
  <NumberFlow
    value={value}
    className={className}
    format={{ useGrouping: true, maximumFractionDigits: 0 }}
    transformTiming={{ duration: 600, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}
    spinTiming={{ duration: 600, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}
  />
);

/**
 * Adapted from Skiper UI (https://skiper-ui.com), free tier. Attribution to Skiper UI is required
 * and appears in the page footer. Author: @gurvinder-singh02, https://gxuri.me
 */
