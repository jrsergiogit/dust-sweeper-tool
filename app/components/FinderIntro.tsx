'use client';
import { useRef, useState } from 'react';

type Props = {
  toolIcon: React.ReactNode;
  address: string; busy: boolean; error: string;
  onAddressChange: (value: string) => void; onScan: () => void;
};

const chains = [
  ['Ethereum','#637dea','M16 3 8 16l8 4 8-4zM8 18l8 11 8-11-8 4z'],
  ['BNB Chain','#efb409','M16 4l7 7-3 3-4-4-4 4-3-3zM4 16l3-3 3 3-3 3zm18 0 3-3 3 3-3 3zm-9 0 3-3 3 3-3 3zm-4 5 3-3 4 4 4-4 3 3-7 7z'],
  ['Polygon','#8440ed','M15 14l-5-3-5 3v6l5 3 12-7 M17 20l5 3 5-3v-6l-5-3-12 7'],
  ['Arbitrum','#233950','M16 2 28 9v14l-12 7-12-7V9z'],
  ['Base','#155aff','M5 15a11 11 0 1 1 0 2h13v-2z'],
  ['Optimism','#ff0420',''],
  ['Avalanche','#e94246','M5 24 16 5l3 6-7 13zm11 0 5-9 6 9z'],
] as const;

function NetworkStrip() {
  return <ul aria-label="Scan coverage" className="mx-auto mt-6 flex max-w-[860px] flex-wrap justify-center gap-y-5 sm:mt-8">
    {chains.map(([name,color,path])=>
      <li key={name} className="flex w-1/4 flex-col items-center gap-2 whitespace-nowrap text-[11px] font-semibold text-white min-[520px]:w-[14.28%] sm:text-xs lg:text-base">
        <svg aria-hidden="true" viewBox="0 0 32 32" className="size-9 sm:size-11 lg:size-[54px]" fill="white">
          <circle cx="16" cy="16" r="15.5" fill={color} stroke="#ffffff30"/>
          {name==='Optimism' ? <text x="16" y="20" fontSize="12" fontWeight="900" fontStyle="italic" textAnchor="middle">OP</text> :
           name==='Polygon' ? <path d={path} fill="none" stroke="white" strokeWidth="2.3" strokeLinejoin="round" transform="translate(0 -1)"/> :
           name==='Arbitrum' ? <><path d={path} fill="none" stroke="#aac8e6" strokeWidth="1.8"/><path d="M6 23l6-15h4L9 25zm5 3 7-18h4l-8 20z"/><path d="M16 23l2-5 4 9-4 1zm3-7 2-5 5 12-3 2z" fill="#39aaff"/></> :
           <path d={path}/>}
          {name==='Ethereum' && <path d="M16 3v17l8-4zm0 19v7l8-11z" fill="#b5caff"/>}
          <ellipse cx="16" cy="9" rx="12" ry="7" fill="#ffffff12"/>
        </svg>
        {name}
      </li>)}
  </ul>;
}

// Decorative SVG ribbons. Only their position animates, with no per-frame JS.
function Waves() {
  return <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[-80px] -z-10 h-[490px] w-screen -translate-x-1/2 overflow-hidden opacity-35 sm:opacity-60 lg:opacity-100">
    <style>{'@media(prefers-reduced-motion:no-preference){@keyframes dustRibbon{from{transform:translateY(-7px)}to{transform:translateY(9px)}}.dust-ribbon{animation:dustRibbon 7s ease-in-out infinite alternate}}'}</style>
    {[0,1].map(side=><div key={side} className={`absolute inset-y-0 w-[30%] bg-[radial-gradient(ellipse_at_center,#8c25ff35,transparent_67%)] [mask-image:linear-gradient(90deg,black_10%,transparent_98%)] ${side?'right-0 -scale-x-100':'left-0'}`}>
      <svg viewBox="0 0 440 490" preserveAspectRatio="none" className="dust-ribbon size-full" style={{animationDelay:side?'-6s':'0s'}}>
        {Array.from({length:56},(_,i)=>{
          const t=i/55;
          const y=side ? 240*t+35 : 280*t+54;
          return <path key={i} d={`M-12 ${y} C105 ${y-55+side*40} 155 ${360-225*t} 235 ${219-18*t} S350 ${80+210*t} 450 215`}
            stroke={i%11===1?'#55ecff':i%4?'#bb67ff':'#f6cdff'} strokeWidth={i%6===0?2:1.3} opacity={i%7===0?.97:.55} strokeLinecap="round" strokeDasharray={`0.1 ${4+i%4}`} fill="none"/>;
        })}
        {Array.from({length:85},(_,i)=><circle key={i} cx={(i*113+side*29)%380} cy={30+(i*i*37+side*41)%375} r={i%9===0?1.9:0.9} fill={i%7===0?'#5ffcff':'#be72ff'} opacity=".85"/>)}
      </svg>
    </div>)}
  </div>;
}

const ribbons = <Waves/>;

/** Public-address scan only. No wallet connection or transaction on this screen. */
export default function FinderIntro({ toolIcon, address, busy, error, onAddressChange, onScan }: Props) {
  const [showHelp, setShowHelp] = useState(false);
  const [pasteHint,setPasteHint] = useState('');
  const field=useRef<HTMLInputElement>(null);
  const paste=async()=>{
    const input=field.current;
    if (!input || busy) return;
    const original=input.value;
    try {
      const value=(await navigator.clipboard.readText()).trim();
      if (!input.isConnected || input.disabled || input.value!==original) return;
      if (!/^0x[a-fA-F0-9]{40}$/.test(value)) {
        setPasteHint('Copy a public wallet address beginning with 0x.');
      } else {
        setPasteHint('');
        onAddressChange(value);
      }
    } catch {
      setPasteHint('Clipboard unavailable. Paste your public address directly into the field.');
    }
    input.focus();
  };
  return (
    <section aria-labelledby="finder-title" className="relative isolate mx-auto max-w-[1120px] pt-1 text-center text-white sm:pt-3">
      {ribbons}
      <p className="text-xs font-bold uppercase tracking-[0.26em] text-purple-300 sm:text-base">Dust Finder</p>
      <h1 id="finder-title" className="mt-3 text-[clamp(1.55rem,7.4vw,4rem)] font-extrabold leading-[1.1] tracking-tight">
        Find forgotten crypto.
        <span className="mt-2 block bg-gradient-to-r from-purple-200 via-purple-300 to-fuchsia-400 bg-clip-text pb-1 text-[clamp(1.1rem,5.1vw,2.75rem)] leading-tight text-transparent">
          Discover what you can recover.
        </span>
      </h1>
      <p className="mx-auto mt-2 max-w-[950px] text-balance text-sm leading-relaxed text-gray-200 sm:text-lg lg:text-xl">Scan a public wallet address across networks. Review your assets and recovery options.</p>
      <div className="mt-6 rounded-[22px] border border-purple-400/40 bg-gradient-to-br from-[#161226]/95 to-[#0b0b14]/95 p-4 text-left shadow-[0_0_50px_#782edf18] sm:mt-8 sm:px-7 sm:py-5" aria-busy={busy}>
        <h2 className="sr-only">Scan without connecting your wallet</h2>
        <form onSubmit={event => { event.preventDefault(); if (!busy) onScan(); }}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <label htmlFor="finder-address" className="font-semibold sm:text-lg">Public wallet address</label>
            <button type="button" aria-expanded={showHelp} aria-controls="address-help" onClick={()=>setShowHelp(!showHelp)} className="py-1 text-left text-sm text-purple-100 underline underline-offset-4 hover:text-white sm:text-base">Where do I find my wallet address?</button>
          </div>
          {showHelp && <p id="address-help" className="mb-3 rounded-xl border border-white/10 p-3 text-sm leading-6 text-gray-200">Open your wallet, choose your account and use its Copy address button. Paste the public address beginning with 0x here. Never enter a recovery phrase or private key.</p>}
          <div className="flex flex-col gap-3 md:flex-row md:gap-4">
            <div className="flex min-h-14 min-w-0 flex-1 items-center rounded-xl border border-purple-300/80 bg-black/50 px-2 focus-within:ring-2 focus-within:ring-purple-400 sm:min-h-[62px] sm:px-4">
              <span aria-hidden="true" className="mr-3 hidden shrink-0 text-purple-300 sm:block">{toolIcon}</span>
              <input ref={field} id="finder-address" name="wallet-address" type="text" value={address}
                onChange={event=>{setPasteHint('');onAddressChange(event.target.value);}} disabled={busy}
                aria-invalid={Boolean(error)} aria-describedby="finder-help finder-feedback"
                autoComplete="off" autoCapitalize="none" spellCheck={false}
                placeholder="Paste address starting with 0x..."
                className="h-12 min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-gray-400 placeholder:text-[11px] min-[360px]:placeholder:text-sm sm:placeholder:text-base disabled:opacity-60 sm:text-lg"/>
              <button type="button" onClick={paste} disabled={busy} className="ml-1 flex min-h-11 items-center gap-2 px-1 text-sm font-semibold text-purple-100 hover:text-white sm:text-base">
                <span className="mr-1 h-7 border-l border-white/25"/>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="hidden size-5 sm:block" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="8" y="2" width="8" height="5" rx="2"/><path d="M8 4H6a2 2 0 0 0-2 2v14q0 2 2 2h12q2 0 2-2V6q0-2-2-2h-2"/></svg>Paste
              </button>
            </div>
            <button type="submit" disabled={busy} className="flex min-h-14 items-center justify-center gap-3 rounded-xl border border-fuchsia-300/30 bg-gradient-to-br from-fuchsia-500 via-purple-600 to-violet-600 px-6 text-lg font-bold shadow-[inset_0_2px_6px_#f8caff55,0_6px_25px_#9b19ff33] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70 md:w-[29%]">
              {busy && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
              {busy ? 'Scanning your wallet...' : 'Scan my wallet'}{!busy && <span aria-hidden="true" className="text-2xl">→</span>}
            </button>
          </div>
          <div id="finder-feedback" aria-live="polite">
            {error && <p id="finder-error" role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
            {pasteHint && <p className="mt-2 text-sm text-amber-200">{pasteHint}</p>}
            {busy && <p role="status" className="mt-3 text-sm text-purple-200">Checking balances on 7 supported networks. This may take a moment.</p>}
          </div>
        </form>
      </div>
      <div className="mx-auto mt-5 flex w-fit flex-col gap-x-9 gap-y-2 text-left text-sm text-gray-100 sm:flex-row sm:flex-wrap sm:justify-center lg:text-base">
        {['No wallet connection to scan','No private key or seed phrase','You approve transactions in your wallet'].map(line=>
          <p key={line} className="flex items-center gap-2"><span className="text-xl font-bold text-teal-300" aria-hidden="true">✓</span>{line}</p>)}
      </div>
      <p id="finder-help" className="mt-3 text-sm leading-6 text-gray-300">Read-only scan. No wallet connection required.</p>
      <NetworkStrip/>
      <div aria-label="Dust Sweeper directory listings" className="mx-auto mt-7 flex max-w-2xl flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-white/10 pt-5 sm:mt-10">
        <span className="w-full text-sm text-gray-300 sm:w-auto sm:text-base">Listed on</span>
        <a href="https://www.alchemy.com/dapps/dust-sweeper-tool" target="_blank" rel="noopener noreferrer" aria-label="View Dust Sweeper on Alchemy (opens in a new tab)" className="flex min-h-11 w-[40%] items-center transition hover:brightness-125 sm:w-40">
          <img src="/alchemy-logo.png" alt="Alchemy" width={288} height={62} className="h-auto w-full"/>
        </a>
        <a href="https://dappradar.com/dapp/dust-sweeper-tool" target="_blank" rel="noopener noreferrer" aria-label="View Dust Sweeper on DappRadar (opens in a new tab)" className="flex min-h-11 w-[43%] items-center transition hover:brightness-125 sm:w-44">
          <img src="/dappradar-logo.png" alt="DappRadar" width={1200} height={227} className="h-auto w-full"/>
        </a>
      </div>
    </section>
  );
}
