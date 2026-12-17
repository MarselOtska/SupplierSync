import type { ReactNode } from "react";

/** Marked section lead: a small mono eyebrow, a 1px rule, then a heading that can trail off at 40%. */
export function SectionLead({
  id,
  eyebrow,
  title,
  fade,
  children,
  dark = false,
}: {
  id?: string;
  eyebrow: string;
  title: string;
  fade?: string;
  children?: ReactNode;
  dark?: boolean;
}) {
  return (
    <header id={id} className="scroll-mt-6">
      <p className={`t-eyebrow eyebrow-cursor ${dark ? "text-ice/50" : "text-navy/50"}`}>{eyebrow}</p>
      <div className={`mt-6 h-px w-full ${dark ? "bg-ice/15" : "bg-edge"}`} />
      <h2 className={`mt-6 ${dark ? "max-w-[900px]" : "max-w-[760px]"} ${dark ? "t-dark-heading text-ice" : "t-heading text-navy"}`}>
        {title}
        {fade ? <span className="opacity-40"> {fade}</span> : null}
      </h2>
      {children ? (
        <div className={`t-body mt-3 max-w-[600px] ${dark ? "text-ice/70" : "text-navy/60"}`}>{children}</div>
      ) : null}
    </header>
  );
}
