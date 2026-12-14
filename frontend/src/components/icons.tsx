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
};

/** Category artwork for product cards — simple line drawings of the goods. */
const CATEGORY_ART: Record<string, { tint: string; draw: React.ReactNode }> = {
  Beverages: {
    tint: "#F3E7D3",
    draw: <><path d="M14 22h22l-2 18a4 4 0 01-4 3.5H20a4 4 0 01-4-3.5z" /><path d="M36 26h3a4 4 0 010 8h-4" /><path d="M20 16c0-3 3-3 3-6M26 16c0-3 3-3 3-6" /></>,
  },
  "Dairy & Alternatives": {
    tint: "#E3EEF0",
    draw: <><path d="M19 12h12v5l4 6v20H15V23l4-6z" /><path d="M15 28h20" /><path d="M19 12V8h12v4" /></>,
  },
  Packaging: {
    tint: "#EDE6DA",
    draw: <><path d="M8 18l17-7 17 7-17 7z" /><path d="M8 18v17l17 7 17-7V18" /><path d="M25 25v17M16.5 14.5l17 7" /></>,
  },
  Pantry: {
    tint: "#F1E8D8",
    draw: <><path d="M14 16h22v26H14z" /><path d="M17 10h16v6H17z" /><path d="M19 26h12M19 32h8" /></>,
  },
  Cleaning: {
    tint: "#E2EEE7",
    draw: <><path d="M18 20h12l2 5v18H16V25z" /><path d="M21 20v-6h6v6M27 14h7l2 3" /><path d="M20 32h8" /></>,
  },
};

export function CategoryArt({ category }: { category: string | null }) {
  const art = CATEGORY_ART[category ?? ""] ?? CATEGORY_ART.Packaging;
  return (
    <div className="category-art" style={{ background: art.tint }}>
      <svg viewBox="0 0 50 50" width="64" height="64" fill="none" stroke="currentColor"
        strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {art.draw}
      </svg>
    </div>
  );
}
