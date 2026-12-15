// 자체 제작 로고: 말풍선 + 체크 (멘토 서류 확인 의미)
export default function Mascot({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="멘토정산">
      <rect x="6" y="8" width="52" height="40" rx="14" fill="#4f6df5" />
      <path d="M20 48 L16 59 L31 48 Z" fill="#4f6df5" />
      <path d="M21 28 l7 7 l15 -15" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
