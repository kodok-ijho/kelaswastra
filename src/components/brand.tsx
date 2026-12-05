import Link from 'next/link';
export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      href="/"
      className={`brand ${light ? 'brand-light' : ''}`}
      aria-label="KelasWastra beranda"
    >
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span>
        Kelas<span className="brand-serif">Wastra</span>
        <span className="brand-dot">.</span>
      </span>
    </Link>
  );
}
export function FabricArt({
  kind = 'batik',
  id = 'fabric',
  className = '',
}: {
  kind?: string;
  id?: string;
  className?: string;
}) {
  return (
    <div
      className={`fabric-art fabric-${kind} ${className}`}
      role="img"
      aria-label={`Ilustrasi motif ${kind}`}
    >
      <svg viewBox="0 0 600 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <pattern
            id={id}
            width="100"
            height="100"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-22)"
          >
            <path
              d="M50 4C80 30 80 70 50 96C20 70 20 30 50 4Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M4 50C30 20 70 20 96 50C70 80 30 80 4 50Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <circle cx="50" cy="50" r="10" fill="none" stroke="currentColor" />
            <circle cx="0" cy="0" r="3" fill="currentColor" />
            <circle cx="50" cy="50" r="3" fill="currentColor" />
            <path
              d="M46 17L54 17M46 83L54 83M17 46L17 54M83 46L83 54"
              stroke="currentColor"
              strokeWidth="2"
            />
          </pattern>
        </defs>
        <rect width="600" height="400" fill={`url(#${id})`} />
      </svg>
      <div className="fabric-texture" />
    </div>
  );
}
