import { useEffect } from "react";

/**
 * Chromium can run an SVG filter on the backdrop (backdrop-filter: url(#...)); Safari and Firefox
 * parse it but do not render it, and CSS.supports() reports true there too, so a capability probe
 * cannot tell them apart. The brand check below is the only reliable signal today. Everywhere else
 * the .liquid surfaces keep the plain frosted recipe.
 */
function supportsBackdropSvgFilter(): boolean {
  const data = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData;
  return Boolean(data?.brands?.some((b) => /Chromium/i.test(b.brand)));
}

/** Mount once per page: defines the lens filter and flags the document when it can be used. */
export function GlassDefs() {
  useEffect(() => {
    if (supportsBackdropSvgFilter()) document.documentElement.dataset.refraction = "on";
    return () => {
      delete document.documentElement.dataset.refraction;
    };
  }, []);

  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: "absolute" }}>
      <filter id="liquid-lens" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.006 0.014" numOctaves="2" seed="11" result="noise" />
        <feGaussianBlur in="noise" stdDeviation="3" result="field" />
        <feDisplacementMap in="SourceGraphic" in2="field" scale="22" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}
