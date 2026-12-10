"use strict";
const $=id=>document.getElementById(id);
const norm=v=>String(v??"").normalize("NFKC").trim().toUpperCase();
const nameNorm=v=>norm(v).replace(/\s+/g,"").replace(/[\[\]【】]/g,x=>("[【".includes(x)?"(":")"));
const key=v=>norm(v).replace(/\s+/g,"");
const num=v=>String(v??"").trim()!==""&&/^\d+$/.test(String(v).trim())&&Number.isSafeInteger(Number(v))?Number(v):null;
function parseCSV(s){
 s=s.replace(/^\uFEFF/,"");let rows=[],r=[],v="",q=false;
 for(let i=0;i<s.length;i++){let c=s[i];if(q){if(c==='"'&&s[i+1]==='"'){v+='"';i++;}else if(c==='"')q=false;else v+=c;}
 else if(c==='"'&&v==="")q=true;else if(c===","){r.push(v);v="";}else if(c==="\n"){r.push(v.replace(/\r$/,""));rows.push(r);r=[];v="";}else v+=c;}
 if(q)throw Error("CSV 引號未閉合");if(v||r.length){r.push(v.replace(/\r$/,""));rows.push(r);}
 rows=rows.filter(r=>r.some(x=>x.trim()));if(!rows.length)throw Error("空白 CSV");
 let h=rows.shift().map(key);if(new Set(h).size!==h.length)throw Error("重複欄位");
 return {headers:h,rows:rows.map((r,i)=>{if(r.length!==h.length)throw Error("CSV 欄位數錯誤："+(i+2));return Object.fromEntries(h.map((x,j)=>[x,r[j]]));})};
}
const aliases={account:["在庫口座","Model","Account"],drawing:["Drawing No.","DrawingNo","図番","Drawing"],serial:["Serial No.","SerialNo","Serial"],name:["名称","品目名称","PartsName JP","部品","PartsName"],qty:["棚卸実数","Stock","数量","実地数","実地数ジッチスウ"],shelf:["棚番","Tana"],note:["記事","備考","備考ビコウ","Remarks"],time:["日時","Time"],type:["種別","Type"],amount:["数量","Quantity"],before:["変動前在庫","StockBefore"],after:["変動後在庫","StockAfter"],reason:["理由","Reason"],operator:["担当者","Operator"],id:["TransactionID","取引ID"]};
const field=(r,k)=>{for(const a of aliases[k])if(Object.hasOwn(r,key(a)))return r[key(a)];return "";};
const has=(d,k)=>aliases[k].some(a=>d.headers.includes(key(a)));
function requireCols(d,ks,label){for(const k of ks)if(!has(d,k))throw Error(label+" 缺少欄位 "+aliases[k][0]);}
function parts(d){return d.rows.map((r,i)=>({row:i+2,account:field(r,"account"),drawing:field(r,"drawing"),serial:field(r,"serial"),name:field(r,"name"),qty:num(field(r,"qty")),shelf:field(r,"shelf"),note:field(r,"note"),japanBook:num(r[key("現在数")])}));}
function match(p,list){
 const a=key(p.account),d=norm(p.drawing);
 const aa=a?list.filter(r=>key(r.account)===a):[],dd=d?list.filter(r=>norm(r.drawing)===d):[];
 if(aa.length>1||dd.length>1)return {error:"重複識別"};
 if(aa.length&&dd.length&&aa[0]!==dd[0])return {error:"識別衝突"};
 if(a&&d&&((aa.length&&!dd.length&&aa[0].drawing)||(dd.length&&!aa.length&&dd[0].account)))return {error:"識別欄位不一致"};
 return {item:aa[0]||dd[0],error:aa.length||dd.length?"":a||d?"未登錄":"識別空白"};
}
function date(v){let s=String(v??"").trim().replace(/\//g,"-").replace(" ","T");if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s))s+="+08:00";else if(!/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(s))return NaN;return Date.parse(s);}
function reconcile(jp,prev,stock,logs,from,to,complete){
 let global=[],seen=new Set(),tx=[];
 for(const r of logs.rows){
  const t=date(field(r,"time"));if(!Number.isFinite(t)){global.push("履歴日期無效");continue;}
  if(t<=from||t>to)continue;
  const serial=key(field(r,"serial")),drawing=norm(field(r,"drawing")),type=norm(field(r,"type")),qty=num(field(r,"amount")),before=num(field(r,"before")),after=num(field(r,"after"));
  const id=field(r,"id")||JSON.stringify([t,serial,drawing,type,qty,before,after]);
  if(seen.has(id)){global.push("疑似重複交易");continue;}seen.add(id);
  if(!serial&&!drawing){global.push("履歴識別空白");continue;}
  tx.push({t,serial,drawing,type,qty,before,after});
 }
 return jp.map(p=>{
  let flags=[],s=match(p,stock),b=match(p,prev),l=s.item,old=b.item;
  if(match(p,jp).error)flags.push("日本清冊"+match(p,jp).error);
  if(s.error)flags.push(s.error);if(b.error)flags.push("前次："+b.error);
  if(!complete)flags.push("履歴完整性未確認");flags.push(...new Set(global));
  if(l&&(!p.name||!l.name||nameNorm(p.name)!==nameNorm(l.name)))flags.push("名稱差異");
  else if(l&&p.name!==l.name)flags.push("表記差異");
  if(l&&l.qty===null)flags.push("目前數量無效");
  if(p.japanBook!==null&&l?.qty!=null&&p.japanBook!==l.qty)flags.push("日本現在数與主系統不一致");
  if(old&&old.qty===null)flags.push("前次數量無效");
  let ins=0,outs=0,expected=old?.qty??null,chain=expected;
  if(l){const sid=key(l.serial),drawing=norm(l.drawing);
   if(sid&&stock.filter(x=>key(x.serial)===sid).length>1)flags.push("Serial 重複");
   const relevant=tx.filter(t=>(sid&&t.serial===sid)||(drawing&&t.drawing===drawing)).sort((a,b)=>a.t-b.t);
   for(let i=0;i<relevant.length;i++){let t=relevant[i];
    if(i&&t.t===relevant[i-1].t)flags.push("同時交易順序待確認");
    if((t.serial&&sid&&t.serial!==sid)||(t.drawing&&drawing&&t.drawing!==drawing)){flags.push("交易識別衝突");continue;}
    if(t.qty===null||t.before===null||t.after===null){flags.push("交易數量無效");continue;}
    let direction=/^入庫(?:\(新規\))?$/.test(t.type)?1:t.type==="出庫"?-1:0;
    if(!direction){flags.push("未知交易類型");continue;}
    if(t.before+direction*t.qty!==t.after)flags.push("交易算式異常");
    if(chain!==null&&chain!==t.before)flags.push("履歴不連續");
    chain=t.after;if(direction===1)ins+=t.qty;else outs+=t.qty;
   }
   if(expected!==null)expected+=ins-outs;
   if(expected!==null&&l.qty!==null&&expected!==l.qty)flags.push("數量差異");
   if(expected!==null&&expected<0)flags.push("負庫存");
   if(chain!==null&&l.qty!==null&&chain!==l.qty)flags.push("期末不一致");
  }
  return {p,l,previous:old?.qty??null,ins,outs,expected,stock:l?.qty??null,delta:expected!==null&&l?.qty!=null?l.qty-expected:null,flags:[...new Set(flags)],actual:"",note:"",verified:false,operator:"",confirmedAt:""};
 });
}
let results=[],meta={};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function render(){
 $("summary").textContent=results.length+" 筆；需優先確認 "+results.filter(r=>r.flags.length).length+" 筆；實物已確認 "+results.filter(r=>r.verified).length+" 筆";
 $("results").innerHTML=results.map((r,i)=>({r,i})).filter(({r})=>$("filter").value==="all"||($("filter").value==="diff"?r.flags.length:!r.verified)).map(({r,i})=>"<tr>"+[r.p.account+" / "+(r.l?.drawing||r.p.drawing),r.p.name+" / "+(r.l?.name??"")+(r.p.japanBook!=null?" [日本現在数: "+r.p.japanBook+"]":""),r.l?.shelf,r.previous,r.ins,r.outs,r.expected,r.stock,r.delta,r.flags.join("；")||"帳面一致"].map(x=>"<td>"+esc(x??"—")+"</td>").join("")+'<td><input type="number" min="0" step="1" data-i="'+i+'" data-k="actual" value="'+esc(r.actual)+'"></td><td><textarea data-i="'+i+'" data-k="note">'+esc(r.note)+'</textarea></td><td><input type="checkbox" data-i="'+i+'" data-k="verified" '+(r.verified?"checked":"")+"></td></tr>").join("");
}
function download(name,rows){const csv="\uFEFF"+rows.map(r=>r.map(v=>{let s=String(v??"");if(/^\s*[=+@-]/.test(s)&&!/^-\d+$/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(",")).join("\r\n");file(name,csv,"text/csv;charset=utf-8");}
function file(name,data,type){const u=URL.createObjectURL(new Blob([data],{type})),a=document.createElement("a");a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);}
async function read(id){const f=$(id).files[0];if(!f)throw Error("請選擇 "+id);return parseCSV(await f.text());}
$("run").onclick=async()=>{try{
 original=null;
 const epoch=++sourceEpoch;
 const [j,p,s,l]=await Promise.all(["jp","prev","stock","logs"].map(read));
 if(epoch!==sourceEpoch)throw Error("資料來源已變更，請重新比對");
 if(!j.rows.length)throw Error("日本清冊沒有部品");
 for(const [d,label] of [[j,"日本"],[p,"前次"],[s,"Stock"]]){if(!has(d,"account")&&!has(d,"drawing"))throw Error(label+" 缺少識別欄位");requireCols(d,["name"],label);}
 requireCols(p,["qty"],"前次");requireCols(s,["qty"],"Stock");requireCols(l,["time","type","amount","before","after"],"操作履歴");if(!has(l,"serial")&&!has(l,"drawing"))throw Error("履歴缺少識別欄位");
 const from=date($("from").value),to=date($("to").value);if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to)throw Error("請設定正確基準時間");
 results=reconcile(parts(j),parts(p),parts(s),l,from,to,$("complete").checked && !live.stock);
 meta={from:$("from").value,to:$("to").value,complete:$("complete").checked && !live.stock,sources:["jp","prev","stock","logs"].map(id=>$(id).files[0]?.name||"live/manual")};
 $("status").textContent="比對完成。帳面一致不等於實物確認。";render();
 }catch(e){results=[];meta={};render();$("status").textContent=e.message;}};
$("filter").onchange=render;
$("results").onchange=e=>{const {i,k}=e.target.dataset;if(i===undefined)return;let r=results[Number(i)];if(k==="verified"){if(e.target.checked&&(num(r.actual)===null||!$("operator").value.trim())){alert("請輸入有效實數及確認人");e.target.checked=false;return;}r.verified=e.target.checked;r.operator=r.verified?$("operator").value.trim():"";r.confirmedAt=r.verified?new Date().toISOString():"";}else{r[k]=e.target.value;r.verified=false;r.operator="";r.confirmedAt="";}render();};
const head=["在庫口座","図番","日本名称","Inventory名称","棚番","前次","入庫","出庫","預期","Stock","差異","判定","棚卸実数","記事","確認人","確認日時"];
function exportRows(rs){return [head,...rs.map(r=>[r.p.account,r.l?.drawing||r.p.drawing,r.p.name,r.l?.name,r.l?.shelf,r.previous,r.ins,r.outs,r.expected,r.stock,r.delta,r.flags.join("；")||"帳面一致",r.actual,r.note,r.operator,r.confirmedAt])];}
$("all").onclick=()=>download("stocktaking-all.csv",exportRows(results));
$("diff").onclick=()=>download("stocktaking-differences.csv",exportRows(results.filter(r=>r.flags.length)));
$("report").onclick=()=>{if(!results.length||results.some(r=>!r.verified||num(r.actual)===null||!r.operator||!r.confirmedAt)){alert("尚有實物未確認，不可輸出正式實數");return;}download("IMR710-confirmed.csv",[["在庫口座","名称","棚卸実数","単位","記事"],...results.map(r=>[r.p.account,r.p.name,r.actual,"PC",r.note])]);};
$("template").onclick=()=>download("IMR710-template.csv",[["在庫口座","名称","Drawing No.","棚番","棚卸実数","記事"]]);
$("save").onclick=()=>file("stocktaking-session.json",JSON.stringify({version:1,meta,results},null,2),"application/json");
$("restore").onchange=async()=>{try{const x=JSON.parse(await $("restore").files[0].text());if(x.version!==1||!Array.isArray(x.results)||x.results.some(r=>!r.p||!Array.isArray(r.flags)))throw Error("無效案件");original=null;results=x.results.map(r=>({...r,verified:false,operator:"",confirmedAt:""}));meta=x.meta||{};$("status").textContent="已載入案件；實物確認需重新確認。";render();}catch(e){alert(e.message);}};
