// ============================================================
// AsoLink Logo Component
// Swap /public/logo.svg with your actual logo file.
// Use size="full" for navbar, size="icon" for favicon-sized.
// ============================================================

import Image from "next/image";
import Link from "next/link";

interface Props {
  href?: string;
  size?: "sm" | "md" | "lg" | "icon";
  className?: string;
  /** Force white version for dark backgrounds (admin nav, green header) */
  invert?: boolean;
}

const SIZES = {
  icon: { w: 32,  h: 32,  src: "/logo-icon.png" },
  sm:   { w: 100, h: 25,  src: "/logo.png"       },
  md:   { w: 120, h: 30,  src: "/logo.png"       },
  lg:   { w: 160, h: 40,  src: "/logo.png"       },
};

export default function Logo({ href = "/", size = "md", className = "", invert = false }: Props) {
  const { w, h, src } = SIZES[size];

  const img = (
    <Image
      src={src}
      alt="AsoLink"
      width={w}
      height={h}
      priority
      className={`${invert ? "brightness-0 invert" : ""} ${className}`}
      style={{ objectFit: "contain" }}
    />
  );

  if (!href) return img;

  return (
    <Link href={href} className="inline-flex shrink-0">
      {img}
    </Link>
  );
}
