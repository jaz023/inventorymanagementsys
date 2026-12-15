(function(root){"use strict";
const fields=["ToolID","SID","BoxID","Tana","ToolName"];
function clean(v){return String(v??"").trim();}
function encode(r){if(!clean(r.ToolID)||!clean(r.SID))throw Error("ToolID / SID 必須");return ["TYPE=TOOL",...fields.map(k=>{const v=clean(r[k]);if(/[|=\r\n]/.test(v))throw Error(k+" に使用できない文字");return k+"="+v;})].join("|");}
function parse(s){const o=Object.create(null);for(const p of clean(s).split("|")){const i=p.indexOf("=");if(i<1)throw Error("QR形式エラー");const k=p.slice(0,i);if(Object.hasOwn(o,k))throw Error("重複フィールド");o[k]=p.slice(i+1);}if(o.TYPE!=="TOOL"||!clean(o.ToolID)||!clean(o.SID))throw Error("工具QRではありません");return o;}
function find(rows,q){q=clean(q).toLowerCase();return rows.filter(r=>[r.ToolID,r.SID,r.BoxID,r.ToolName].some(v=>clean(v).toLowerCase().includes(q)));}
function add(rows,text){const r=parse(text);const old=rows.find(x=>clean(x.SID).toLowerCase()===clean(r.SID).toLowerCase());if(old)throw Error(old.QRText===text?"作成済：再印刷してください":"SID競合：要確認");return [...rows,{...r,QRText:text,CreatedAt:new Date().toISOString(),PrintRequests:0}];}
function previewLog(data,existing){let rows=[...existing],issues=[];for(const [i,r] of data.entries()){if(clean(r.Action).toUpperCase()!=="CREATE"){issues.push({row:i+2,reason:"CREATE以外：履歴確認"});continue;}try{const p=parse(r.QRText);if(clean(r.SID)&&clean(r.SID)!==p.SID)throw Error("SID不一致");rows=add(rows,r.QRText);}catch(e){issues.push({row:i+2,reason:e.message});}}return {rows,issues};}
function replayLog(data,existing){
 const state=new Map(),issues=[],history=[];
 for(const [i,r] of data.entries()){
  try{
   const action=clean(r.Action).toUpperCase(), p=parse(r.QRText), key=clean(p.SID).toLowerCase();
   if(!["CREATE","DELETE"].includes(action))throw Error("不明な操作");
   if(clean(r.SID)!==p.SID||clean(r.ToolID)!==p.ToolID)throw Error("識別情報不一致");
   const old=state.get(key);
   if(action==="CREATE"&&old?.active)throw Error("重複作成");
   if(action==="DELETE"&&(!old?.active||old.text!==r.QRText))throw Error("削除対象不一致");
   state.set(key,{active:action==="CREATE",text:r.QRText});
   history.push({Action:action,SID:p.SID,QRText:r.QRText,Time:clean(r.Time)});
  }catch(e){issues.push({row:i+2,reason:e.message});}
 }
 let rows=[...existing];
 for(const [key,s] of state){
  const old=rows.find(r=>clean(r.SID).toLowerCase()===key);
  if(!s.active){if(old)issues.push({row:0,reason:"削除履歴と既存データ競合: "+key});continue;}
  if(old){if(old.QRText!==s.text)issues.push({row:0,reason:"SID競合: "+key});continue;}
  rows=add(rows,s.text);
 }
 return {rows,issues,history,deleted:[...state.values()].filter(s=>!s.active).length};
}
const api={encode,parse,find,add,previewLog,replayLog};if(typeof module!=="undefined"&&module.exports){module.exports=api;return;}root.ToolQrCore=api;
})(globalThis);
