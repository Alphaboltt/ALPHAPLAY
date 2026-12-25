import React, { useEffect, useMemo, useState } from 'react'
import styles from './Snowfall.module.css'
const MODES=['Off','Calm','Full']
export default function Snowfall(){
 const festive=new Date().getMonth()===11
 const [mode,setMode]=useState(()=>{try{const raw=localStorage.getItem('alphaplay-snow');const v=raw===null?null:Number(raw);return [0,1,2].includes(v)?v:(matchMedia('(prefers-reduced-motion: reduce)').matches?1:2)}catch{return 2}})
 const [shake,setShake]=useState(0)
 useEffect(()=>{try{localStorage.setItem('alphaplay-snow',String(mode))}catch{}},[mode])
 const count=mode===2?110:mode===1?42:0
 const flakes=useMemo(()=>Array.from({length:110},(_,i)=>({left:(i*37.7)%100,size:2+(i%5),dur:7+(i%11),delay:-(i%13),drift:((i%9)-4)*14,op:.35+((i%6)/10)})),[])
 if(!festive)return null
 return <><div key={shake} className={`${styles.snow} ${shake?styles.shaking:''}`} aria-hidden="true">{flakes.slice(0,count).map((f,i)=><span key={i} style={{left:`${f.left}%`,width:f.size,height:f.size,opacity:f.op,animationDuration:`${f.dur}s`,animationDelay:`${f.delay}s`,'--drift':`${f.drift}px`}}/>)}</div>
 <div className={styles.control}><label>Snow <strong>{MODES[mode]}</strong><input aria-label="Snow amount" type="range" min="0" max="2" step="1" value={mode} onChange={e=>setMode(Number(e.target.value))}/></label><button type="button" onClick={()=>setShake(s=>s+1)} disabled={!mode}>Shake</button></div></>
}
