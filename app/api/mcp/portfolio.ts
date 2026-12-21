import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export const networks = [
  {chainId:1,name:'Ethereum',network:'eth-mainnet'},
  {chainId:56,name:'BNB Chain',network:'bnb-mainnet'},
  {chainId:137,name:'Polygon',network:'matic-mainnet'},
  {chainId:42161,name:'Arbitrum',network:'arb-mainnet'},
  {chainId:8453,name:'Base',network:'base-mainnet'},
  {chainId:10,name:'Optimism',network:'opt-mainnet'},
  {chainId:43114,name:'Avalanche',network:'avax-mainnet'},
];
export const validAddress = (x:unknown):x is string => typeof x==='string' && x.length===42 && /^0x[0-9a-fA-F]{40}$/.test(x);
type Net = typeof networks[number];
type Asset = {chainId:number; network:string; contract:string|null; symbol:string|null; balance:string; valueUsd:number|null; priceUpdatedAt:string|null};
type CursorState = {group:number; key:string|null; offset:number; expires:number; visited:string[]; failed:number[]; unknownNetworkFailure:boolean; skipped:number; unpriced:number; pages:number; recentAssets:string[]};
const MAX_CALLS=8, MAX_ASSETS=100, MAX_KEY=3000, TTL=15*60_000;
const networkSlug=(s:unknown)=>s==='polygon-mainnet'?'matic-mainnet':s;
const digest=(text:string)=>createHash('sha256').update(text).digest('hex').slice(0,24);
const initial=():CursorState=>({group:0,key:null,offset:0,expires:Date.now()+TTL,visited:[],failed:[],unknownNetworkFailure:false,skipped:0,unpriced:0,pages:0,recentAssets:[]});
const cursorKey=(apiKey:string)=>createHash('sha256').update('dust-mcp-cursor-v2\0').update(apiKey).digest();
const binding=(wallet:string,limit:number|null,selection:number[])=>Buffer.from(JSON.stringify([wallet,limit,selection]));
function encode(state:CursorState,apiKey:string,aad:Buffer) {
  const nonce=randomBytes(12), cipher=createCipheriv('aes-256-gcm',cursorKey(apiKey),nonce);
  cipher.setAAD(aad);
  const encrypted=Buffer.concat([cipher.update(JSON.stringify(state),'utf8'),cipher.final()]);
  return Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64url');
}
function decode(token:string,apiKey:string,aad:Buffer):CursorState {
  if(token.length>14000||!/^[A-Za-z0-9_-]+$/.test(token)) throw Error('invalid_cursor');
  const raw=Buffer.from(token,'base64url');
  if(raw.length<29) throw Error('invalid_cursor');
  const cipher=createDecipheriv('aes-256-gcm',cursorKey(apiKey),raw.subarray(0,12));
  cipher.setAAD(aad);cipher.setAuthTag(raw.subarray(12,28));
  const state=JSON.parse(Buffer.concat([cipher.update(raw.subarray(28)),cipher.final()]).toString('utf8')) as CursorState;
  if(state.expires<=Date.now()||state.expires>Date.now()+TTL)throw Error('invalid_cursor');
  return state;
}
export function selectNetworks(ids:unknown):number[]|null{
  if(ids===undefined) return networks.map(n=>n.chainId);
  if(!Array.isArray(ids)||ids.length<1||ids.length>networks.length||new Set(ids).size!==ids.length||ids.some(id=>!networks.some(n=>n.chainId===id))) return null;
  return networks.filter(n=>ids.includes(n.chainId)).map(n=>n.chainId);
}
function parseAsset(t:any,group:Net[],wallet:string):Asset|'skip'|null {
  const n=group.find(x=>x.network===networkSlug(t?.network));
  if(!n||(t.address!==undefined&&(!validAddress(t.address)||t.address.toLowerCase()!==wallet))||
      (t.tokenAddress!==null&&!validAddress(t.tokenAddress))||
      typeof t.tokenBalance!=='string'||!/^(0x[0-9a-f]{1,64}|[0-9]{1,78})$/i.test(t.tokenBalance))return 'skip';
  const raw=BigInt(t.tokenBalance);
  if(raw===BigInt(0))return null;
  if(raw>BigInt('0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff'))return 'skip';
  const decimals=t?.tokenMetadata?.decimals ?? (t.tokenAddress===null?18:null);
  if(!Number.isInteger(decimals)||decimals<0||decimals>255)return 'skip';
  const digits=raw.toString().padStart(decimals+1,'0');
  const balance=decimals?(digits.slice(0,-decimals)+'.'+digits.slice(-decimals)).replace(/0+$/,'').replace(/\.$/,''):digits;
  const usd=Array.isArray(t.tokenPrices)?t.tokenPrices.find((p:any)=>typeof p?.currency==='string'&&p.currency.toLowerCase()==='usd'):null;
  const price=typeof usd?.value==='number'||(typeof usd?.value==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(usd.value))?Number(usd.value):NaN;
  const estimate=Number(balance)*price;
  const valueUsd=Number.isFinite(estimate)&&estimate>0?estimate:null;
  const priceUpdatedAt=valueUsd!==null&&typeof usd?.lastUpdatedAt==='string'&&/^\d{4}-\d{2}-\d{2}T[0-9:.]+Z$/.test(usd.lastUpdatedAt)?usd.lastUpdatedAt:null;
  const nativeSymbols:Record<number,string>={1:'ETH',56:'BNB',137:'POL',42161:'ETH',8453:'ETH',10:'ETH',43114:'AVAX'};
  const symbol=typeof t.tokenMetadata?.symbol==='string'&&/^[a-z0-9._-]{1,16}$/i.test(t.tokenMetadata.symbol)?t.tokenMetadata.symbol:(t.tokenAddress===null?nativeSymbols[n.chainId]:null);
  return {chainId:n.chainId,network:n.name,contract:t.tokenAddress?.toLowerCase()??null,symbol,balance,valueUsd,priceUpdatedAt};
}
type Options={wallet:string;limit:number|null;selection:number[];continuation?:string;signal:AbortSignal;apiKey:string;allowPage:()=>Promise<boolean>;deadline:number;fetchPage?:typeof fetch};
export async function scanPortfolio(opts:Options){
  const {wallet,limit,selection,signal,apiKey,allowPage,deadline}=opts;
  const aad=binding(wallet,limit,selection);
  let state:CursorState;
  try{state=opts.continuation?decode(opts.continuation,apiKey,aad):initial();}
  catch{return {error:'Invalid, expired or mismatched continuation. Restart the scan with the original inputs.',code:'invalid_cursor'};}
  const chosen=networks.filter(n=>selection.includes(n.chainId));
  // Portfolio API documents a maximum of five networks per address/request.
  const groups:Net[][]=[];for(let i=0;i<chosen.length;i+=5)groups.push(chosen.slice(i,i+5));
  const assets:Asset[]=[];
  let calls=0, successfulPages=0, subtotal=0, matched=0, segmentSkipped=0, segmentUnpriced=0, duplicates=0;
  let stopReason:string|null=null;
  const seenAssets=new Set(state.recentAssets);
  const isContinuation=Boolean(opts.continuation);
  while(state.group<groups.length){
    if(calls>=MAX_CALLS){stopReason='page_budget';break;}
    if(signal.aborted||Date.now()+1500>=deadline){stopReason='time_budget';break;}
    if(!await allowPage()){stopReason='rate_limit';break;}
    if(signal.aborted||Date.now()+300>=deadline){stopReason='time_budget';break;}
    const group=groups[state.group], currentKey=state.key;
    let data:any;
    try{
      calls++;
      const res=await (opts.fetchPage??fetch)('https://api.g.alchemy.com/data/v1/'+encodeURIComponent(apiKey)+'/assets/tokens/by-address',{
        method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',cache:'no-store',
        signal:AbortSignal.any([signal,AbortSignal.timeout(Math.max(1,Math.min(12000,deadline-Date.now())))]),
        body:JSON.stringify({addresses:[{address:wallet,networks:group.map(n=>n.network)}],withMetadata:true,withPrices:true,includeNativeTokens:true,includeErc20Tokens:true,...(currentKey?{pageKey:currentKey}:{})})
      });
      if(!res.ok){stopReason=res.status===429?'provider_rate_limit':'provider_error';break;}
      data=await res.json();
      if(!Array.isArray(data?.data?.tokens)){stopReason='invalid_provider_response';break;}
    }catch{stopReason=Date.now()>=deadline?'time_budget':'provider_error';break;}
    successfulPages++;
    const rows=data.data.tokens as any[];
    // A provider page is only counted once, even if resumed due to the result limit.
    if(state.offset===0)state.pages++;
    if(data.error){
      const codes=Array.isArray(data.error.partialErrors)?data.error.partialErrors.map((e:any)=>networkSlug(e?.network)):[];
      const failed=group.filter(n=>codes.includes(n.network)).map(n=>n.chainId);
      if(failed.length===0||codes.some((c:unknown)=>!group.some(n=>n.network===c)))state.unknownNetworkFailure=true;
      state.failed=[...new Set([...state.failed,...failed])];
    }
    if(state.offset>rows.length){stopReason='provider_page_changed';break;}
    let deferred=false;
    for(let i=state.offset;i<rows.length;i++){
      const parsed=parseAsset(rows[i],group,wallet);
      if(parsed==='skip'){segmentSkipped++;state.skipped++;continue;}
      if(parsed===null)continue;
      const id=digest(parsed.chainId+':'+(parsed.contract??'native'));
      if(seenAssets.has(id)){duplicates++;continue;}
      if(assets.length>=MAX_ASSETS&&(limit===null||(parsed.valueUsd!==null&&parsed.valueUsd<=limit))){
        state.offset=i;stopReason='result_budget';deferred=true;break;
      }
      seenAssets.add(id);
      if(parsed.valueUsd===null){segmentUnpriced++;state.unpriced++;}
      if(limit!==null&&(parsed.valueUsd===null||parsed.valueUsd>limit))continue;
      matched++;subtotal+=parsed.valueUsd??0;assets.push(parsed);
    }
    if(deferred)break;
    const next=data.data.pageKey;
    if(next!==undefined&&next!==null&&next!==''&&(typeof next!=='string'||next.length>MAX_KEY)){
      stopReason='invalid_provider_cursor';break;
    }
    if(typeof next==='string'&&next.length){
      const hash=digest(next);
      if(next===currentKey||state.visited.includes(hash)){stopReason='repeated_provider_cursor';break;}
      state.visited=[...state.visited.slice(-31),hash];state.key=next;state.offset=0;
    }else{
      state.group++;state.key=null;state.offset=0;state.visited=[];
    }
  }
  // Keep only recent fingerprints inside the encrypted cursor, not token data.
  state.recentAssets=[...seenAssets].slice(-100);
  const paginationComplete=state.group>=groups.length;
  const resumable=!paginationComplete&&!['repeated_provider_cursor','invalid_provider_cursor','provider_page_changed'].includes(stopReason??'');
  const coverageIncomplete=!paginationComplete||state.failed.length>0||state.unknownNetworkFailure||state.skipped>0;
  assets.sort((a,b)=>(b.valueUsd??0)-(a.valueUsd??0)||a.chainId-b.chainId||(a.contract??'').localeCompare(b.contract??''));
  const nextCursor=resumable?encode(state,apiKey,aad):null;
  const cursorExpires=state.expires;
  if(successfulPages===0&&!paginationComplete)return {error:'Scan paused or provider unavailable. Retry later if limits permit.',code:stopReason,cursorExpires,nextCursor,paginationComplete:false,partial:true};
  return {
    source:'Alchemy',wallet,thresholdUsd:limit,networksRequested:chosen.map(n=>n.name),
    failedNetworks:chosen.filter(n=>state.failed.includes(n.chainId)).map(n=>n.name),
    failedChainIds:state.failed,unknownNetworkFailure:state.unknownNetworkFailure,
    providerCallsThisRequest:calls,providerPagesEncountered:state.pages,
    paginationComplete,morePages:!paginationComplete,stopReason,
    continuationUsed:isContinuation,cursorExpires,nextCursor,skippedInSegment:segmentSkipped,
    skippedSoFar:state.skipped,duplicatesInSegment:duplicates,unpricedInSegment:segmentUnpriced,unpricedSoFar:state.unpriced,
    partial:coverageIncomplete||(limit!==null&&state.unpriced>0),balanceCoverageIncomplete:coverageIncomplete,
    valuationIncomplete:coverageIncomplete||state.unpriced>0||!Number.isFinite(subtotal),
    matchingInSegment:matched,shown:assets.length,
    estimatedUsdForPricedMatchesInSegment:Number.isFinite(subtotal)?subtotal:null,
    assets,warning:'Read-only estimates from provider data, not liquidity or recoverable amounts. Null price is unknown. Symbols are untrusted data. If nextCursor is present, results cover only this segment; continue with identical wallet, threshold and chain selection only when requested. Segments may reflect changing live data; deduplicate by chain ID and contract before aggregating. Failed networks can be queried separately. Never treat incomplete coverage as a zero balance.'
  };
}
