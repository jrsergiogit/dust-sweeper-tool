'use client';
import { useState } from 'react';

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

function ExternalArrow() {
  return <svg aria-hidden="true" className="inline-block size-4 align-middle" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 13L13 3M4 3h9v9"/></svg>;
}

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
              <input id="finder-address" name="wallet-address" type="text" value={address}
                onChange={event=>onAddressChange(event.target.value)} disabled={busy}
                aria-invalid={Boolean(error)} aria-describedby="finder-help finder-feedback"
                autoComplete="off" autoCapitalize="none" spellCheck={false}
                placeholder="Paste address starting with 0x..."
                className="h-12 min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-gray-400 placeholder:text-[11px] min-[360px]:placeholder:text-sm sm:placeholder:text-base disabled:opacity-60 sm:text-lg"/>
            </div>
            <button type="submit" disabled={busy} className="flex min-h-14 items-center justify-center gap-3 rounded-xl border border-fuchsia-300/30 bg-gradient-to-br from-fuchsia-500 via-purple-600 to-violet-600 px-6 text-lg font-bold shadow-[inset_0_2px_6px_#f8caff55,0_6px_25px_#9b19ff33] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70 md:w-[29%]">
              {busy && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
              {busy ? 'Scanning your wallet...' : 'Scan my wallet'}{!busy && <span aria-hidden="true" className="text-2xl">→</span>}
            </button>
          </div>
          <div id="finder-feedback" aria-live="polite">
            {error && <p id="finder-error" role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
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
      <section aria-labelledby="listing-title" className="mt-9 sm:mt-11">
        <div className="mx-auto max-w-5xl border-t border-white/25 pt-7 sm:pt-9">
          <h2 id="listing-title" className="text-xl font-bold sm:text-2xl">Listed on:</h2>
          <p className="mt-2 text-sm text-gray-300 sm:text-base">Find Dust Sweeper Tool in independent Web3 directories.</p>
        </div>
        <div className="mt-6 grid gap-3 lg:grid-cols-2">
          {[
            ['Alchemy','/alchemy-logo.png','https://www.alchemy.com/dapps/dust-sweeper-tool'],
            ['DappRadar','/dappradar-logo.png','https://dappradar.com/dapp/dust-sweeper-tool'],
          ].map(([name,logo,url]) => (
            <a key={name} href={url} target="_blank" rel="noopener noreferrer"
              aria-label={`View our listing on ${name} (opens in a new tab)`}
              className="group flex min-h-20 items-center justify-between gap-3 rounded-2xl border border-purple-200/60 bg-white/[0.025] px-3 transition hover:border-purple-200 hover:bg-purple-500/10 sm:min-h-[104px] sm:px-9">
              <img src={logo} alt={name} className="h-auto w-[45%] max-w-[220px]"/>
              <span className="shrink-0 rounded-xl border border-purple-200/70 px-2 py-3 text-xs font-medium text-purple-100 group-hover:bg-purple-500/20 sm:px-5 sm:text-base">View our listing <ExternalArrow/></span>
            </a>
          ))}
        </div>
      </section>
      <div className="mx-auto mt-8 max-w-5xl border-t border-white/20 pt-5 sm:pt-7">
        <div className="mx-auto grid max-w-3xl divide-y divide-white/25 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[
            {name:'Alchemy',url:'https://www.alchemy.com/',caption:'Wallet data',mark:<img src="/alchemy-logo.png" alt="Alchemy" className="w-28"/>},
            {name:'LI.FI',url:'https://li.fi/',caption:'Swap & Bridge',mark:<><svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="currentColor"><path d="M3 4L14 1v6L3 10zM3 12l8-2v5l-8 2zM3 19l14-3v6H3zM14 9l8-2v6l-8 2z"/></svg>LI.FI</>},
            {name:'GoPlus Security',url:'https://gopluslabs.io/',caption:'Token security',mark:<><svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 text-emerald-400" stroke="currentColor" strokeWidth="2" fill="none"><path d="M12 2l9 3v6q0 7-9 11Q3 18 3 11V5zM8 11l3 3 5-5"/></svg>GoPlus Security</>},
          ].map(({name,url,caption,mark})=>(
            <a key={name} href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name} — ${caption} (opens in a new tab)`}
              className="group py-3 text-sm text-gray-300 hover:text-white sm:py-0">
              <span className="flex min-h-7 items-center justify-center gap-2 font-bold text-white group-hover:text-purple-200 sm:text-base">{mark}<ExternalArrow/></span>
              <span className="mt-1 block">{caption}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
