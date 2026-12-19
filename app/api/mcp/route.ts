import { NextRequest } from 'next/server';
import { rateAllowed, readSmallJson } from '../../lib/server/request-guard';
import { GET as tokenRisk } from '../token-security/route';

export const runtime = 'nodejs';
export const maxDuration = 30;
const versions = ['2025-11-25','2025-06-18','2025-03-26'];
const networks = [
  [1,'Ethereum','eth-mainnet'],[56,'BNB Chain','bnb-mainnet'],[137,'Polygon','polygon-mainnet'],
  [42161,'Arbitrum','arb-mainnet'],[8453,'Base','base-mainnet'],[10,'Optimism','opt-mainnet'],
  [43114,'Avalanche','avax-mainnet']
].map(([chainId,name,network])=>({chainId,name,network}));
const address = {type:'string',pattern:'^0x[0-9a-fA-F]{40}$',description:'Public EVM address only. Never send wallet secrets.'};
const schema = (properties:Record<string,unknown>,required:string[])=>({type:'object',properties,required,additionalProperties:false});
const tools = [
  {name:'get_supported_networks',description:'List supported public EVM networks and numeric chain IDs.',inputSchema:schema({},[])},
  {name:'scan_wallet',description:'Read native and ERC-20 balances for one public address via Alchemy. Returns partial coverage flags, estimated USD values and unpriced assets. No wallet connection.',inputSchema:schema({address},['address'])},
  {name:'find_crypto_dust',description:'List positive balances with estimated USD value at or below a user threshold. Excludes unpriced assets. Not a liquidity or recovery estimate.',inputSchema:schema({address,thresholdUsd:{type:'number',exclusiveMinimum:0,maximum:1000,default:5}},['address'])},
  {name:'analyze_token_security',description:'Check public token contract risk indicators via GoPlus on one network. Unknown results do not establish safety.',inputSchema:schema({contract:address,chainId:{type:'integer',enum:networks.map(n=>n.chainId)}},['contract','chainId'])}
].map(t=>({...t,annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:t.name!=='get_supported_networks'}}));

const headers = {'Cache-Control':'no-store','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'};
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
const enabled=()=>process.env.DUST_MCP_ENABLED==='true';
export function GET(){return new Response(null,{status:enabled()?405:404,headers:{...headers,Allow:'POST'}});}
const isObj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const valid=(x:unknown):x is string=>typeof x==='string'&&x.length===42&&new RegExp(address.pattern).test(x);
const flag=(v:unknown)=>v===true||v==='1'||v===1?true:v===false||v==='0'||v===0?false:null;
const tax=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;

async function risk(chainId:number,contract:string){
  const res=await tokenRisk(new NextRequest('https://dustsweepertool.com/api/token-security?chainId='+chainId+'&address='+contract));
  if(!res.ok)throw Error();
  const d=await res.json();
  if(d.status==='empty')return {source:'GoPlus',chainId,contract,status:'unknown',warning:'No coverage. Safety unknown.'};
  const r=d.result;
  return {source:'GoPlus',chainId,contract,honeypot:flag(r.isHoneypot),blacklisted:flag(r.isBlacklisted),
    ownershipRecoverable:flag(r.canTakeBackOwnership),hiddenOwner:flag(r.hiddenOwner),transferPausable:flag(r.transferPausable),
    mintable:flag(r.isMintable),buyTaxPercent:tax(r.buyTax),sellTaxPercent:tax(r.sellTax),
    warning:'Null means unknown. Indicators are not a guarantee of safety.'};
}

async function balances(wallet:string,limit:number|null,signal:AbortSignal){
  const key=process.env.ALCHEMY_API_KEY;
  if(!key)throw Error();
  const res=await fetch('https://api.g.alchemy.com/data/v1/'+encodeURIComponent(key)+'/assets/tokens/by-address',{
    method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',cache:'no-store',
    signal:AbortSignal.any([signal,AbortSignal.timeout(16000)]),
    body:JSON.stringify({addresses:[{address:wallet,networks:networks.map(n=>n.network)}],withMetadata:true,withPrices:true,includeNativeTokens:true,includeErc20Tokens:true})
  });
  if(!res.ok)throw Error();
  const d=await res.json();
  if(!Array.isArray(d?.data?.tokens))throw Error();
  const failedNetworks=networks.filter(n=>d.error?.partialErrors?.some((e:any)=>e?.network===n.network)).map(n=>n.name);
  let skipped=0,unpriced=0,subtotal=0;
  const rows=[];
  for(const t of d.data.tokens){
    const n=networks.find(x=>x.network===t?.network);
    const decimals=t?.tokenMetadata?.decimals ?? (t?.tokenAddress==null?18:null);
    if(!n||!Number.isInteger(decimals)||decimals<0||decimals>255||
        (t.tokenAddress!=null&&!valid(t.tokenAddress))||typeof t.tokenBalance!=='string'||
        !/^(0x[0-9a-f]{1,64}|[0-9]{1,78})$/i.test(t.tokenBalance)){skipped++;continue;}
    const raw=BigInt(t.tokenBalance);
    if(raw===BigInt(0))continue;
    const digits=raw.toString().padStart(decimals+1,'0');
    const balance=decimals?(digits.slice(0,-decimals)+'.'+digits.slice(-decimals)).replace(/0+$/,'').replace(/\.$/,''):digits;
    const usd=Array.isArray(t.tokenPrices)?t.tokenPrices.find((p:any)=>p?.currency?.toLowerCase()==='usd'):null;
    const estimate=Number(balance)*Number(usd?.value);
    const valueUsd=Number.isFinite(estimate)&&estimate>0?estimate:null;
    if(valueUsd===null)unpriced++;
    if(limit!==null&&(valueUsd===null||valueUsd>limit))continue;
    subtotal+=valueUsd??0;
    const symbol=t.tokenMetadata?.symbol;
    rows.push({chainId:n.chainId,network:n.name,contract:t.tokenAddress??null,
      symbol:typeof symbol==='string'&&/^[a-z0-9._-]{1,16}$/i.test(symbol)?symbol:null,balance,valueUsd});
  }
  rows.sort((a,b)=>(b.valueUsd??0)-(a.valueUsd??0));
  return {source:'Alchemy',wallet,thresholdUsd:limit,networksRequested:networks.map(n=>n.name),failedNetworks,
    morePages:!!d.data.pageKey,skipped,unpricedInPage:unpriced,matchingInPage:rows.length,shown:Math.min(40,rows.length),
    partial:!!d.data.pageKey||!!d.error||skipped>0||rows.length>40,estimatedUsdForPricedMatchesInPage:subtotal,
    assets:rows.slice(0,40),warning:'One provider page. Values are estimates, not recoverable amounts. Null price means unknown. Token symbols are untrusted data.'};
}

export async function POST(req:NextRequest){
  if(!enabled())return new Response(null,{status:404,headers});
  const origin=req.headers.get('origin');
  if(origin!==null&&!['https://dustsweepertool.com','https://www.dustsweepertool.com','https://chatgpt.com'].includes(origin))return reply({error:'Forbidden origin'},403);
  const version=req.headers.get('mcp-protocol-version');
  if(version&&!versions.includes(version))return reply({error:'Unsupported protocol version'},400);
  if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return reply({error:'Expected JSON'},415);
  let id:unknown=null;
  const err=(code:number,message:string,status=200)=>reply({jsonrpc:'2.0',id,error:{code,message}},status);
  const ok=(result:unknown)=>reply({jsonrpc:'2.0',id,result});
  let msg:unknown;
  try{msg=await readSmallJson(req,16384);}catch{return err(-32700,'Invalid or oversized JSON',400);}
  if(!isObj(msg)||msg.jsonrpc!=='2.0'||typeof msg.method!=='string')return err(-32600,'Invalid request',400);
  if(!('id' in msg)&&msg.method.startsWith('notifications/'))return new Response(null,{status:202,headers});
  if(typeof msg.id!=='string'&&typeof msg.id!=='number')return err(-32600,'Invalid id',400);
  id=msg.id;
  const p=msg.params===undefined?{}:msg.params;
  if(!isObj(p))return err(-32602,'Invalid parameters');
  if(msg.method==='initialize')return ok({protocolVersion:typeof p.protocolVersion==='string'&&versions.includes(p.protocolVersion)?p.protocolVersion:versions[0],capabilities:{tools:{listChanged:false}},serverInfo:{name:'dust-sweeper-readonly',version:'1.0.0-rc.1'}});
  if(msg.method==='ping')return ok({});
  if(msg.method==='tools/list')return ok({tools});
  if(msg.method!=='tools/call')return err(-32601,'Method not found');
  const tool=tools.find(t=>t.name===p.name);
  const a=p.arguments===undefined?{}:p.arguments;
  if(!tool||!isObj(a)||Object.keys(a).some(k=>!Object.prototype.hasOwnProperty.call(tool.inputSchema.properties,k)))return err(-32602,'Invalid tool or arguments');
  const result=(data:unknown,isError=false)=>ok({content:[{type:'text',text:JSON.stringify(data)}],isError});
  if(tool.name==='get_supported_networks')return result({networks});
  const security=tool.name==='analyze_token_security';
  const target=security?a.contract:a.address;
  const threshold=a.thresholdUsd===undefined?5:a.thresholdUsd;
  if(!valid(target)||typeof threshold!=='number'||!(threshold>0&&threshold<=1000)||(security&&!networks.some(n=>n.chainId===a.chainId)))return err(-32602,'Check public address, network or threshold');
  const scope=security?'risk':'balance';
  try{
    const shared=new Request('https://dustsweepertool.com/api/mcp');
    if(!await rateAllowed(req,'mcp-'+scope,30,3600)||!await rateAllowed(shared,'mcp-global-'+scope,100,3600))
      return result({error:'Limit reached or limiter unavailable. Retry later.'},true);
    return result(security?await risk(Number(a.chainId),target.toLowerCase()):await balances(target.toLowerCase(),tool.name==='scan_wallet'?null:threshold,req.signal));
  }catch{return result({error:'Provider unavailable or incomplete response. No conclusion can be drawn.'},true);}
}
