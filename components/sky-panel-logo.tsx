export function SkyPanelLogo({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="skyPanelWing" x1="4" y1="6" x2="28" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fdba74" />
          <stop offset="50%" stopColor="#f97316" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      {/* Stylized soaring wing / server chevron */}
      <path
        d="M4 11.5L16 5l12 6.5-5.5 3L16 11l-6.5 3.5L4 11.5Z"
        fill="url(#skyPanelWing)"
      />
      <path
        d="M6.5 16.5L16 11.8l9.5 4.7-4.5 2.4L16 16.4l-5 2.5-4.5-2.4Z"
        fill="#fb923c"
        fillOpacity="0.88"
      />
      <path
        d="M10.5 21.2L16 18.5l5.5 2.7L16 27l-5.5-5.8Z"
        fill="#fdba74"
        fillOpacity="0.95"
      />
    </svg>
  );
}
