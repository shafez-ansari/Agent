export default function Pill({ kind = 'idle', children }) {
  return <span className={`pill pill-${kind}`}>{children}</span>;
}
