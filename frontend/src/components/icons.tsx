import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 18, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

export const Icon = {
  dashboard: (p: P) => <Svg {...p}><path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z" /></Svg>,
  catalog: (p: P) => <Svg {...p}><path d="M3 7l9-4 9 4-9 4-9-4z" /><path d="M3 7v10l9 4 9-4V7" /><path d="M12 11v10" /></Svg>,
  cart: (p: P) => <Svg {...p}><path d="M3 4h2l2.4 11.2a1 1 0 001 .8h9.2a1 1 0 001-.8L20 8H6.2" /><circle cx="9" cy="20" r="1.3" /><circle cx="17" cy="20" r="1.3" /></Svg>,
  orders: (p: P) => <Svg {...p}><path d="M7 3h10l3 3v15H4V6z" /><path d="M8 10h8M8 14h8M8 18h5" /></Svg>,
  invoice: (p: P) => <Svg {...p}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" /></Svg>,
  stock: (p: P) => <Svg {...p}><path d="M3 21V9l9-6 9 6v12" /><path d="M7 21v-7h10v7M7 17h10" /></Svg>,
  users: (p: P) => <Svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0113 0" /><path d="M16 4.5a3.5 3.5 0 010 7M18 14a6 6 0 013.5 6" /></Svg>,
  audit: (p: P) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>,
  logout: (p: P) => <Svg {...p}><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" /></Svg>,
  search: (p: P) => <Svg {...p}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></Svg>,
  plus: (p: P) => <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>,
  minus: (p: P) => <Svg {...p}><path d="M5 12h14" /></Svg>,
  check: (p: P) => <Svg {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>,
  x: (p: P) => <Svg {...p}><path d="M6 6l12 12M18 6L6 18" /></Svg>,
  alert: (p: P) => <Svg {...p}><path d="M12 3l10 18H2z" /><path d="M12 10v4M12 17.5v.5" /></Svg>,
  truck: (p: P) => <Svg {...p}><path d="M2 6h11v10H2zM13 10h4l4 3v3h-8" /><circle cx="6" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" /></Svg>,
  back: (p: P) => <Svg {...p}><path d="M15 6l-6 6 6 6" /></Svg>,
  trash: (p: P) => <Svg {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></Svg>,
  edit: (p: P) => <Svg {...p}><path d="M4 20h4L19 9l-4-4L4 16z" /></Svg>,
  power: (p: P) => <Svg {...p}><path d="M12 3v8M6.3 6.3a8 8 0 1011.4 0" /></Svg>,
  adjust: (p: P) => <Svg {...p}><path d="M4 8h10M18 8h2M4 16h2M10 16h10" /><circle cx="16" cy="8" r="2" /><circle cx="8" cy="16" r="2" /></Svg>,
  menu: (p: P) => <Svg {...p}><path d="M4 7h16M4 12h16M4 17h16" /></Svg>,
  chevronDown: (p: P) => <Svg {...p}><path d="M6 9l6 6 6-6" /></Svg>,
  chevronRight: (p: P) => <Svg {...p}><path d="M9 6l6 6-6 6" /></Svg>,
  building: (p: P) => <Svg {...p}><path d="M4 21V5l8-2v18M12 8h8v13M8 8v.01M8 12v.01M8 16v.01M16 12v.01M16 16v.01M2 21h20" /></Svg>,
  shield: (p: P) => <Svg {...p}><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></Svg>,
  bolt: (p: P) => <Svg {...p}><path d="M13 3L5 14h6l-1 7 8-11h-6z" /></Svg>,
  mail: (p: P) => <Svg {...p}><path d="M3 6h18v12H3z" /><path d="M3 7l9 6 9-6" /></Svg>,
  user: (p: P) => <Svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0116 0" /></Svg>,
  coffee: (p: P) => <Svg {...p}><path d="M4 9h12v5a5 5 0 01-5 5H9a5 5 0 01-5-5z" /><path d="M16 11h1.5a2.5 2.5 0 010 5H16M8 3v3M12 3v3" /></Svg>,
  bottle: (p: P) => <Svg {...p}><path d="M10 3h4v3l2 3v12H8V9l2-3z" /><path d="M8 13h8" /></Svg>,
  box: (p: P) => <Svg {...p}><path d="M3 7l9-4 9 4v10l-9 4-9-4z" /><path d="M3 7l9 4 9-4M12 11v10" /></Svg>,
  jar: (p: P) => <Svg {...p}><path d="M7 7h10v13H7z" /><path d="M8 3h8v4H8zM10 12h4" /></Svg>,
  spray: (p: P) => <Svg {...p}><path d="M8 9h7l1 3v9H7v-9z" /><path d="M10 9V5h4v4M14 5h4l1 2" /></Svg>,
  clock: (p: P) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>,
};

/** Small category tile used beside product names. */
const CATEGORY_ICON: Record<string, [keyof typeof Icon, string]> = {
  Beverages: ["coffee", "cat-amber"],
  "Dairy & Alternatives": ["bottle", "cat-blue"],
  Packaging: ["box", "cat-stone"],
  Pantry: ["jar", "cat-rose"],
  Cleaning: ["spray", "cat-green"],
};

export function CategoryThumb({ category }: { category: string | null }) {
  const [name, tone] = CATEGORY_ICON[category ?? ""] ?? ["box", "cat-stone"];
  const Glyph = Icon[name];
  return <span className={`thumb ${tone}`} aria-hidden="true"><Glyph size={18} /></span>;
}
