"use strict";
let live={},original=null,pdfUrl=null,sourceEpoch=0;
function invalidate(){sourceEpoch++;results=[];meta={};original=null;render();}
const base="https://script.google.com/macros/s/AKfycbxWrSPLy1xWPKcGi7Ltskk88e7Nlpqv4UnfGu4QEcEq6NgEtzkHSDVTPQ655T65U9mo/exec";
const nativeRead=read;
const matrix=d=>[d.headers,...d.rows.map(r=>d.headers.map(h=>r[h]??""))];
function fromMatrix(rows){return parseCSV(rows.map(r=>r.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\n"));}
function workbookLib(){if(!window.XLSX)throw Error("Excel library unavailable; use CSV or RC4 local tool");return window.XLSX;}
async function loadWorkbook(f,id){
 const X=workbookLib(),wb=X.read(await f.arrayBuffer(),{type:"array",cellDates:false,cellStyles:true});
 const wanted=$("sheet").value.trim();
 const sn=id==="stock"&&wb.SheetNames.includes("stock")?"stock":wanted&&wb.SheetNames.includes(wanted)?wanted:((id==="jp"||id==="prev")&&wb.SheetNames.includes("Japan"))?"Japan":wb.SheetNames.length===1?wb.SheetNames[0]:null;
 if(!sn)throw Error("請指定工作表："+wb.SheetNames.join(", "));
 const ws=wb.Sheets[sn];const origin=X.utils.decode_range(ws["!ref"]||"A1").s;
 const rows=X.utils.sheet_to_json(ws,{header:1,raw:false,defval:"",blankrows:true});
 const hi=rows.findIndex(r=>{const h=r.map(key);return id==="logs"?["日時","種別","数量","変動前在庫","変動後在庫"].every(k=>h.includes(key(k)))||["Time","Type","Quantity","StockBefore","StockAfter"].every(k=>h.includes(key(k))):aliases.name.some(k=>h.includes(key(k)))&&[...aliases.account,...aliases.drawing].some(k=>h.includes(key(k)));});
 if(hi<0)throw Error("找不到標題列");
 const h=rows[hi].map((v,i)=>String(v||"").trim()||"__blank_"+i);
 const imr701=["在庫口座","品目名称","現在数","実地数","差"].every(v=>h.some(x=>key(x)===key(v)));
 if(imr701){
  const notes=h.map((v,i)=>key(v)===key("備考")?i:-1).filter(i=>i>=0),actual=h.findIndex(v=>key(v)===key("実地数"));
  if(notes.length!==2||notes[0]>=actual||notes[1]<=actual)throw Error("IMR701 備考欄位位置異常");
  h[notes[0]]="備考（原文）";
 }
 const width=h.length,body=[],sourceRows=[];
 for(let i=hi+1;i<rows.length;i++){let r=rows[i].slice(0,width);while(r.length<width)r.push("");if(!r.some(v=>String(v).trim()))continue;body.push(r);sourceRows.push(i+origin.r);}
 const d=fromMatrix([h,...body]);d.sourceRows=sourceRows;
 if(["jp","prev"].includes(id)){
  const review=key("核對狀態");
  const isDraft=wb.SheetNames.includes("OCR review")||wb.SheetNames.includes("Raw OCR");
  if(isDraft&&(sn!=="Japan"||!d.headers.includes(review)))throw Error("PDF 草稿必須選擇 Japan 工作表，並保留核對狀態欄");
  if(d.headers.includes(review)){
   if(!d.rows.length)throw Error("PDF 草稿無有效資料，請人工補列");
   const pending=d.rows.filter(x=>norm(x[review])!=="確認済"||!field(x,"name").trim()||(!field(x,"account").trim()&&!field(x,"drawing").trim())||(id==="prev"&&num(field(x,"qty"))===null));
   if(pending.length)throw Error("尚有 "+pending.length+" 筆未核對或必要欄位缺漏，請在 Excel 修正並標記確認済");
   if(isDraft&&!$("reviewScope").checked)throw Error("請確認已比對原 PDF 全部頁面並補齊漏列");
  }
 }
 if(id==="jp")original={wb,sn,h,sourceRows,colOffset:origin.c,imr701};
 return d;
}
read=async function(id){
 const f=$(id).files[0];
 if(f)return /\.xlsx$/i.test(f.name)?loadWorkbook(f,id):nativeRead(id);
 if(id==="jp"&&$("transcription").value.trim())return parseCSV($("transcription").value);
 if(live[id])return live[id];
 throw Error("請選擇 "+id);
};
async function get(params){if(!["log_search","search_inventory"].includes(params.action))throw Error("唯讀 API 限制");const res=await fetch(base+"?"+new URLSearchParams({...params,_t:Date.now()}),{method:"GET",cache:"no-store",signal:AbortSignal.timeout(30000)});if(!res.ok)throw Error("HTTP "+res.status);const d=await res.json();if(d.status!=="ok")throw Error(d.message||"API failure");return d;}
$("liveLogs").onclick=async()=>{try{
 invalidate(); const epoch=sourceEpoch; delete live.logs; const a=$("from").value,b=$("to").value;if(!a||!b)throw Error("先設定基準時間");
 const d=await get({action:"log_search",q:"",type:"",from:a.slice(0,10),to:b.slice(0,10)});
 if(epoch!==sourceEpoch)throw Error("來源已變更，請重新取得履歴");
 if(!Array.isArray(d.logs))throw Error("API 未提供 logs");
 live.logs=fromMatrix([["日時","種別","部品","Drawing No.","Serial No.","数量","変動前在庫","変動後在庫","理由","担当者"],...d.logs.map(r=>[r.timeText,r.type,r.productName,r.code,r.serialNo,r.qty,r.stockBefore,r.stockAfter,r.reason,r.operator])]);
 $("logs").value="";$("complete").checked=false;$("liveStatus").textContent="已取得 "+d.logs.length+" 筆；請核對 API 是否有截斷及期間完整性。";
 }catch(e){delete live.logs;$("liveStatus").textContent=e.message;}};
$("liveStock").onclick=async()=>{try{
 invalidate(); const epoch=sourceEpoch; delete live.stock; const j=parts(await read("jp"));if(!j.length)throw Error("日本清冊空白");
 let rows=[],missing=[],seen=new Set();
 for(const p of j){const q=p.account||p.drawing;if(!q){missing.push("空白識別");continue;}
 const queries=[...new Set([p.account,p.drawing].filter(Boolean))];const replies=await Promise.all(queries.map(q=>get({action:"search_inventory",q})));if(replies.some(d=>!Array.isArray(d.items)))throw Error("API 未提供 items");
 const found=replies.flatMap(d=>d.items).filter(x=>(p.account&&key(x.model)===key(p.account))||(p.drawing&&norm(x.drawingNo)===norm(p.drawing)));
 if(!found.length)missing.push(q);
 for(const x of found){const sid=String(x.serialNo||x.no||"");const k=JSON.stringify([sid,x.drawingNo,x.model,x.tana]);if(seen.has(k))continue;seen.add(k);rows.push([x.model,x.drawingNo,sid,x.nameJP,x.stock,x.tana]);}
 }
 if(epoch!==sourceEpoch)throw Error("來源已變更，請重新查詢");
 original=null;live.stock=fromMatrix([["Model","Drawing No.","Serial No.","PartsName JP","Stock","Tana"],...rows]);
 $("stock").value="";$("complete").checked=false;$("liveStatus").textContent="唯讀查詢完成："+rows.length+" 筆；未找到 "+missing.length+" 項。非原子快照，正式勾稽建議匯入同一基準日 Stock 檔。";
 }catch(e){delete live.stock;$("liveStatus").textContent=e.message;}};
$("pdf").onchange=()=>{if(pdfUrl)URL.revokeObjectURL(pdfUrl);const f=$("pdf").files[0];$("pdfview").hidden=!f;if(f){pdfUrl=URL.createObjectURL(f);$("pdfview").src=pdfUrl;}};
$("xlsxReport").onclick=()=>{try{const X=workbookLib(),wb=X.utils.book_new();for(const [n,rs] of [["All Results",results],["Differences",results.filter(r=>r.flags.length)],["Name Difference",results.filter(r=>r.flags.some(f=>f.includes("名稱")||f.includes("表記")))],["Quantity Difference",results.filter(r=>r.delta!==null&&r.delta!==0)],["Physical Pending",results.filter(r=>!r.verified)]])X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(exportRows(rs)),n);X.writeFile(wb,"stocktaking-report.xlsx");}catch(e){alert(e.message);}};
$("xlsxFill").onclick=()=>{try{
 if(!original||!results.length||results.some(r=>!r.verified))throw Error("須匯入日本 XLSX 並完成所有實物確認");
 const X=workbookLib(),{wb,sn,h,sourceRows,colOffset,imr701}=original;
 if(results.some(r=>num(r.actual)===null||!r.operator||!r.confirmedAt))throw Error("確認資料不完整");
 if(sourceRows.length!==results.length)throw Error("原表列數不符");
 const qc=h.findIndex(v=>key(v)===key(imr701?"実地数":"棚卸実数")),nc=h.findIndex(v=>key(v)===key(imr701?"備考":"記事"));
 if(qc<0)throw Error("原表缺少棚卸実数欄");
 const ws=wb.Sheets[sn];const range=X.utils.decode_range(ws["!ref"]||"A1");for(let i=0;i<results.length;i++){const r=results[i];const addr=X.utils.encode_cell({r:sourceRows[i],c:qc+colOffset});if(ws[addr]?.f)throw Error("實數欄含公式，不覆蓋");if(nc>=0&&ws[X.utils.encode_cell({r:sourceRows[i],c:nc+colOffset})]?.f)throw Error("記事欄含公式，不覆蓋");}
 for(let i=0;i<results.length;i++){const r=results[i],a=X.utils.encode_cell({r:sourceRows[i],c:qc+colOffset});ws[a]={...ws[a],t:"n",v:Number(r.actual)};delete ws[a].w;if(nc>=0){const b=X.utils.encode_cell({r:sourceRows[i],c:nc+colOffset});ws[b]={...ws[b],t:"s",v:r.note||r.p.note||""};delete ws[b].w;}}
 for(const row of sourceRows){range.e.r=Math.max(range.e.r,row);range.e.c=Math.max(range.e.c,qc+colOffset,nc<0?0:nc+colOffset);}
 ws["!ref"]=X.utils.encode_range(range);X.writeFile(wb,imr701?"IMR701-confirmed-copy.xlsx":"IMR710-confirmed-copy.xlsx",{cellStyles:true});
 }catch(e){alert(e.message);}};
$("print").onclick=()=>window.print();
for(const id of ["jp","prev","stock","logs","from","to","complete","sheet","transcription","reviewScope"]){$(id).addEventListener("change",()=>{invalidate();if(["jp","sheet","transcription","stock"].includes(id))delete live.stock;if(["from","to","logs"].includes(id)){delete live.logs;$("complete").checked=false;} });}
