import { mediaSrcSet } from "@/lib/media";
export function CompanyLogo({ name, logoUrl, size = 40 }: { name: string; logoUrl?: string | null; size?: number }) {
  const initials = name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  const hue = Array.from(name).reduce((acc, c) => acc + c.charCodeAt(0), 0) % 360;
  if (logoUrl) {
    return <img src={logoUrl} srcSet={mediaSrcSet(logoUrl)} sizes={size + "px"} alt={name + " logo"} width={size} height={size} loading="lazy" decoding="async" style={{ width: size, height: size, borderRadius: 8, objectFit: "cover", border: "1px solid var(--border)" }} />;
  }
  return (
    <span aria-hidden style={{
      width: size, height: size, borderRadius: 8, display: "inline-flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.34, fontWeight: 700, color: "#fff",
      background: "linear-gradient(135deg, hsl(" + hue + " 62% 52%), hsl(" + ((hue + 40) % 360) + " 62% 40%))",
    }}>{initials}</span>
  );
}
