/** 모락의 심볼(DECISIONS 18차 78번). m 은 글자색을 따르고 점만 주황이다. 원본은 `docs/brand/morak-symbol.svg`. */
export function MorakSymbol({ label, className }: { /** 옆에 이름이 없을 때만 넣는다. */ label?: string; className: string }) {
  return (
    <svg
      viewBox="40 14 186 186"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`shrink-0 text-ink ${className}`}
    >
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth={28}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M54 186V154a29 29 0 0 1 58 0v32m0-32V94a37 37 0 0 1 74 0v92"
      />
      <circle cx="208" cy="32" r="18" className="fill-brand" />
    </svg>
  );
}
