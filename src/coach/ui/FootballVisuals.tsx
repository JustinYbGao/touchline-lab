import { useId } from 'react';
import type { ReactNode } from 'react';

export function PlayerKit({ number }: { number?: number }) {
  const id = useId().replaceAll(':', '');
  return <div className="football-kit" aria-hidden="true">
    <span className="football-kit-orbit" />
    <svg viewBox="0 0 240 260" fill="none">
      <defs>
        <linearGradient id={`${id}-shirt`} x1="45" y1="30" x2="190" y2="240" gradientUnits="userSpaceOnUse">
          <stop stopColor="#d9ff84" /><stop offset=".45" stopColor="#b8ed44" /><stop offset="1" stopColor="#719926" />
        </linearGradient>
        <linearGradient id={`${id}-shade`} x1="70" x2="170" gradientUnits="userSpaceOnUse">
          <stop stopColor="#14300c" stopOpacity=".28" /><stop offset=".35" stopColor="#efffb7" stopOpacity=".12" /><stop offset="1" stopColor="#18320e" stopOpacity=".35" />
        </linearGradient>
        <pattern id={`${id}-weave`} width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0L4 4M4 0L0 4" stroke="#fff" strokeOpacity=".1" strokeWidth=".5" /></pattern>
      </defs>
      <path d="M83 37L52 47 13 94 48 124 65 105 58 226Q120 245 182 226L175 105 192 124 227 94 188 47 157 37Q120 59 83 37Z" fill={`url(#${id}-shirt)`} stroke="#d3fa89" strokeWidth="1.2" />
      <path d="M83 37L52 47 13 94 48 124 65 105 58 226Q120 245 182 226L175 105 192 124 227 94 188 47 157 37Q120 59 83 37Z" fill={`url(#${id}-weave)`} />
      <path d="M65 66L75 111 67 228M175 66L165 111 173 228M79 185Q120 195 161 185" stroke="#344b1b" strokeOpacity=".28" strokeWidth="2" />
      <path d="M83 37Q120 60 157 37L152 49Q120 71 88 49Z" fill="#1e2918" />
      <path d="M17 90L51 119M189 119L223 90" stroke="#283b1a" strokeWidth="9" />
      <path d="M65 105L58 226Q120 245 182 226L175 105 157 53Q120 76 83 53Z" fill={`url(#${id}-shade)`} />
      <text x="120" y="92" textAnchor="middle" fill="#243319" fontFamily="sans-serif" fontSize="8" fontWeight="700" letterSpacing="3">TOUCHLINE</text>
      <text x="120" y="184" textAnchor="middle" fill="#1d2b14" fontFamily="'Barlow Condensed', Impact, sans-serif" fontWeight="800" fontSize="100">{number ?? 'TL'}</text>
      <path d="M99 211H141" stroke="#293c19" strokeWidth="2" />
    </svg>
    <span className="football-kit-caption">PLAYER DEVELOPMENT</span>
  </div>;
}

export function PitchStage({ children, training = false }: { children: ReactNode; training?: boolean }) {
  return <div className={`football-stage${training ? ' is-training-ground' : ''}`}>
    <div className="football-stage-lights" aria-hidden="true"><i /><i /><i /><i /></div>
    <div className="football-stage-hud"><span><i />{training ? 'Training ground' : 'Tactical view'}</span><span>TOUCHLINE / LAB</span></div>
    <div className="football-stage-surface">{children}</div>
    <div className="football-stage-legend"><span><i />{training ? 'Attack' : 'Home'}</span><span><i />{training ? 'Defence' : 'Away'}</span><span className="football-stage-direction">ATTACK →</span></div>
  </div>;
}
