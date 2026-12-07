type BossFeedback = {
  name: string;
  health: number;
  miniboss: boolean;
  phase: number;
  guardLabel?: string;
  guarded: boolean;
};

/** Stateless production HUD presentation shared with the isolated visual lab. */
export default function CombatFeedbackHud({ cue, boss }: { cue?: string; boss?: BossFeedback }) {
  return <>
    {cue && <div className="cue" role="status">{cue}</div>}
    {boss && <div className="boss-hud">
      <div><span>{boss.miniboss ? 'MINIBOSS' : `PHASE ${boss.phase}/2`}</span><b>{boss.name.toUpperCase()}</b><span>{Math.ceil(boss.health * 100)}%</span></div>
      <div className="boss-track" role="progressbar" aria-label={boss.name + ' health'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.ceil(boss.health * 100)}>
        <i style={{ transform: `scaleX(${boss.health})` }} />
      </div>
      {boss.guardLabel && <div className={'guard-label ' + (boss.guarded ? 'guard-on' : '')}>{boss.guardLabel}</div>}
    </div>}
  </>;
}
