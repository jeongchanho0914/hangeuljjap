import {inspectOriginalHwpx} from './style-risk-core.mjs';
let state=null;const activeOpens=new Set();
export function beginStyleOpen(wasm){const token={wasm,start:generation(wasm),contended:false};for(const open of activeOpens)if(open.wasm===wasm){open.contended=true;token.contended=true}activeOpens.add(token);return token}
export function styleOpenUntrusted(token,wasm){const now=generation(wasm);return !activeOpens.has(token)||token.wasm!==wasm||token.contended||token.start===null||now===null||now!==token.start+1}
export function endStyleOpen(token){activeOpens.delete(token)}
const generation=wasm=>Number.isSafeInteger(wasm?.documentGeneration)?wasm.documentGeneration:null;
/** Called after successful common-path open and document swap. */
export function captureStyleRisk(wasm,bytes,originalHandle,{recovered=false,untrusted=false}={}){
 const gen=generation(wasm);let format;try{format=wasm.getSourceFormat()}catch{format='unknown'}
 let risk=recovered||untrusted?'unknown':(['hwp','hml','pdf'].includes(format)?'none':'unknown'),reasons=[];if(!recovered&&!untrusted&&format==='hwpx'){const result=inspectOriginalHwpx(bytes);risk=result.risk;reasons=result.reasons??[]}
 state={wasm,generation:gen,risk,reasons,originalHandle:originalHandle??null};return risk;
}
export function getStyleRisk(wasm){
 let source;try{source=wasm?.getSourceFormat?.()}catch{source='unknown'}
 if(state?.wasm===wasm&&state.generation!==null&&state.generation===generation(wasm))return state;
 return {wasm,generation:generation(wasm),risk:['hwp','hml','pdf'].includes(source)?'none':'unknown',originalHandle:null};
}
export function markNewCharacterStyleRisk(wasm){const current=getStyleRisk(wasm);state={...current,risk:'present',reasons:[...new Set([...(current.reasons??[]),...(current.risk==='unknown'?['unknown']:[]),'characterStyle'])]};}
export function assertProgrammaticExportSafe(wasm){const {risk}=getStyleRisk(wasm);if(risk!=='none')throw Error('이 문서는 일부 내용이나 서식이 손실될 수 있어 자동 내보내기가 중단됐습니다. 편집기에서 경고를 확인하고 사본으로 저장해 주세요.')}
export function copyName(name,extension,reasons=[]){let raw=String(name||'문서').trim().replace(/[\\/]/g,'_');const n=raw.replace(/\.[^.]+$/,'')||'문서';return `${n}-${reasons.includes('hiddenComment')?'내용-확인':'서식-연결-손실'}-사본${extension}`}
