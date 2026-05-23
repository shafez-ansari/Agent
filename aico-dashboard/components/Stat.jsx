export default function Stat({ label, value, hint, tone = 'info' }) {
  return (
    <div className="card">
      <div className="card-body">
        <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">{label}</div>
        <div className="mt-2 text-3xl font-bold text-white">{value}</div>
        {hint != null && (
          <div className={`mt-1 text-xs ${
            tone === 'ok' ? 'text-emerald-400' :
            tone === 'warn' ? 'text-amber-400' :
            tone === 'fail' ? 'text-rose-400' :
            'text-slate-400'
          }`}>{hint}</div>
        )}
      </div>
    </div>
  );
}
