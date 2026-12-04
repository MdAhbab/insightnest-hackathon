export function ResearchVisual({ variant = 0 }: { variant?: number }) {
  const color = ["var(--oxford)", "var(--moss)", "var(--gold)"][variant % 3];
  return (
    <div className="relative h-28 overflow-hidden bg-[var(--paper-deep)]" aria-hidden="true">
      <svg viewBox="0 0 500 160" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
        <defs><pattern id={`grid-${variant}`} width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="var(--rule)" strokeWidth=".7" /></pattern></defs>
        <rect width="500" height="160" fill={`url(#grid-${variant})`} />
        {variant % 3 === 0 && <g stroke={color} fill={color}>{[0,1,2,3].flatMap(c => [0,1,2,3].map(r => <g key={`${c}-${r}`}><line x1={80+c*110} y1={25+r*36} x2={190+c*90} y2={25+((r+c+1)%4)*36} strokeOpacity=".2"/><circle cx={80+c*110} cy={25+r*36} r={r===c?5:3} fillOpacity=".7"/></g>))}</g>}
        {variant % 3 === 1 && <g fill="none" stroke={color}>{Array.from({length:10},(_,i)=><path key={i} d={`M-10 ${10+i*17} C 90 ${-45+i*20}, 160 ${130+i*4}, 260 ${45+i*10} S 410 ${20+i*12}, 520 ${70+i*9}`} strokeOpacity={.25+i*.05}/>)}</g>}
        {variant % 3 === 2 && <g transform="translate(130 -10)" fill={color} stroke={color}>{Array.from({length:18},(_,i)=>{const x=Math.sin(i*.55)*62,y=i*10;return <g key={i}><line x1={120-x} y1={y} x2={120+x} y2={y} strokeOpacity=".3"/><circle cx={120-x} cy={y} r="3.5" fillOpacity=".7"/><circle cx={120+x} cy={y} r="3.5" fillOpacity=".35"/></g>})}</g>}
      </svg>
      <span className="absolute bottom-2 right-3 rounded border border-[var(--rule)] bg-[var(--paper-raised)] px-2 py-0.5 text-[10px] text-[var(--ink-soft)]">RESEARCH PREVIEW</span>
    </div>
  );
}

export function ResearchAvatar({ name, small = false }: { name: string; small?: boolean }) {
  const initials = name.replace(/^Dr\.\s*/, "").split(" ").map(part => part[0]).slice(0, 2).join("");
  return <span className={`inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--rule-strong)] bg-[var(--paper-deep)] font-medium text-[var(--oxford)] ${small ? "h-8 w-8 text-xs" : "h-11 w-11 text-sm"}`} aria-hidden="true">{initials}</span>;
}
