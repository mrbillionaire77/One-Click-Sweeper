export function BrandLogo({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect width="36" height="36" rx="9" fill="#0D0D0D" stroke="#A47148" strokeWidth="1.5" />
      <path
        d="M10 12.5H20.5C22.433 12.5 24 14.067 24 16V16C24 17.933 22.433 19.5 20.5 19.5H14"
        stroke="#F7F5F2"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M10 23.5H25"
        stroke="#A47148"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M22 20.5L25.5 23.5L22 26.5"
        stroke="#A47148"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="11" cy="18" r="1.75" fill="#A47148" />
    </svg>
  );
}
