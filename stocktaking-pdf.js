"use strict";
(() => {
 const el=id=>document.getElementById(id);
 let doc=null,bytes=null,pageNo=1,viewport=null,marks=new Map(),epoch=0,busy=false;
 const status=t=>el("pdfStatus").textContent=t;
 const canvas=el("pdfCanvas");
 const identity=r=>JSON.stringify([r.p.account,r.p.drawing,r.p.name]);
 const scope=()=>JSON.stringify(results.map(identity));
 let mappedScope="";
 const reviewReset=()=>{el("pdfAttest").checked=false;};
 function clearMarks(){reviewReset();marks.clear();mappedScope="";showMarks();}
 function showMarks(){el("pdfMarks").textContent=marks.size+" / "+results.length+" 個實數欄位已定位";el("pdfRow").replaceChildren(...results.map((r,i)=>{const o=document.createElement("option");o.value=i;o.textContent=(i+1)+" "+r.p.account+" "+r.p.name+" — "+(r.verified?r.actual:"未確認");return o;}));}
 async function engine(){const p=await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs");p.GlobalWorkerOptions.workerSrc="https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";return p;}
 async function draw(){const page=await doc.getPage(pageNo);viewport=page.getViewport({scale:1.8});canvas.width=viewport.width;canvas.height=viewport.height;await page.render({canvasContext:canvas.getContext("2d"),viewport}).promise;el("pdfPage").textContent=pageNo+" / "+doc.numPages;}
 el("pdf").addEventListener("change",()=>{epoch++;doc=null;bytes=null;viewport=null;clearMarks();canvas.width=0;canvas.height=0;el("pdfExtract").value="";status("PDF 已更換，請重新載入及定位。");});
 el("pdfLoad").onclick=async()=>{if(busy)return;busy=true;const e=++epoch;try{const f=el("pdf").files[0];if(!f)throw Error("請先選擇 PDF");if(f.size>30*1024*1024)throw Error("PDF 超過 30 MB");const a=new Uint8Array(await f.arrayBuffer()),p=await engine();const d=await p.getDocument({data:a.slice(),isEvalSupported:false,enableXfa:false}).promise;if(e!==epoch)return;doc=d;bytes=a;pageNo=1;clearMarks();await draw();status("已載入。可擷取文字或逐頁 OCR；結果必須人工核對。");}catch(x){status(x.message);}finally{busy=false;}};
 async function move(n){if(busy||!doc)return;busy=true;try{pageNo=Math.max(1,Math.min(doc.numPages,pageNo+n));await draw();}catch(e){status(e.message);}finally{busy=false;}}
 el("pdfPrev").onclick=()=>move(-1);el("pdfNext").onclick=()=>move(1);
 el("pdfText").onclick=async()=>{if(busy||!doc)return;busy=true;try{let out=[];for(let i=1;i<=doc.numPages;i++){const t=await (await doc.getPage(i)).getTextContent();out.push("=== Page "+i+" ===\n"+t.items.map(x=>x.str+(x.hasEOL?"\n":" ")).join(""));}el("pdfExtract").value=out.join("\n");status("文字層擷取完成；掃描頁可能無文字。請核對後轉錄 CSV。");}catch(e){status(e.message);}finally{busy=false;}};
 el("pdfOcr").onclick=async()=>{if(busy||!doc)return;busy=true;let worker;try{if(!window.Tesseract)throw Error("OCR 函式庫未載入");status("下載日文辨識模型並執行本機 OCR…");worker=await Tesseract.createWorker("jpn+eng",1,{logger:m=>{if(m.status==="recognizing text")status("OCR "+Math.round(m.progress*100)+"%");}});const r=await worker.recognize(canvas);el("pdfExtract").value+="\n=== OCR Page "+pageNo+" / confidence "+Math.round(r.data.confidence)+"% ===\n"+r.data.text;status("OCR 完成，辨識文字僅供人工核對，不會自動登錄。");}catch(e){status(e.message);}finally{if(worker)await worker.terminate();busy=false;}};
 el("pdfRefresh").onclick=()=>{if(mappedScope!==scope())clearMarks();showMarks();status("選擇部品後，在空白實數欄中心點一下。每筆需人工確認位置。");};
 canvas.onclick=e=>{try{if(busy||!doc||!viewport||!results.length)throw Error("先載入 PDF 並完成帳面比對");if(mappedScope!==scope()){clearMarks();mappedScope=scope();}const i=Number(el("pdfRow").value);if(!results[i])throw Error("請選擇部品");const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*canvas.width/r.width,y=(e.clientY-r.top)*canvas.height/r.height;const [px,py]=viewport.convertToPdfPoint(x,y);for(const [j,m] of marks)if(j!==i&&m.page===pageNo&&Math.hypot(m.x-px,m.y-py)<12)throw Error("定位與其他部品重疊");reviewReset();marks.set(i,{page:pageNo,x:px,y:py,rotation:viewport.rotation,identity:identity(results[i])});showMarks();status("已定位 "+results[i].p.account+"；請確認點位在空白數量欄內。");}catch(e){status(e.message);}};

 function candidates(text){
  const out=[];let page=1;
  for(const raw of String(text).split(/\r?\n/)){
   const header=raw.match(/^=== (?:OCR )?Page (\d+)/i);if(header){page=Number(header[1]);continue;}
   const line=raw.normalize("NFKC").trim();if(!line)continue;
   const m=line.match(/(?:^|\s)([A-Z][A-Z0-9-]{1,9}\d{3,}[A-Z0-9-]*)(?=\s|$)/i);
   if(!m)continue;
   const tail=line.slice(m.index+m[0].length).trim();out.push([page,m[1].toUpperCase(),tail,"","","未確認",raw]);
  }
  return out;
 }
 el("pdfToExcel").onclick=()=>{try{
  const X=workbookLib(),raw=el("pdfExtract").value,rows=candidates(raw);
  const wb=X.utils.book_new();
  X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([["頁","在庫口座","名称","Drawing No.","棚卸実数","核對狀態","OCR 原文"],...rows]),"OCR review");
  X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([["在庫口座","名称","Drawing No.","棚卸実数","記事","核對狀態"],...rows.map(r=>[r[1],r[2],"","","","未確認"])]),"Japan");
  X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([["原始辨識文字"],...raw.split(/\r?\n/).map(x=>[x])]),"Raw OCR");
  X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([["使用方式"],["1. OCR review 僅為候選，可能有漏列、重複、錯字。"],["2. 對照原 PDF 逐筆修正 Japan 工作表，補齊漏列。"],["3. 本次空白表的棚卸実数保持空白；前次表實數須人工確認。"],["4. 不得將 OCR 數量視為本次現場實數。"],["5. 完成核對後，將 Japan 各列核對狀態改為確認済，再匯入。"]]),"Instructions");
  X.writeFile(wb,"IMR710-review-draft.xlsx");status("已輸出 "+rows.length+" 筆候選；請逐列核對、補齊漏列及修正文字，再匯入 Japan 工作表。");
 }catch(e){status(e.message);}};
 el("pdfClear").onclick=clearMarks;
 el("pdfFill").onclick=async()=>{if(busy)return;busy=true;try{
 if(!bytes||!window.PDFLib||!results.length||mappedScope!==scope()||marks.size!==results.length)throw Error("請先完成所有 PDF 實數欄定位");
 if(results.some(r=>!r.verified||num(r.actual)===null||!r.operator||!r.confirmedAt))throw Error("所有實物數量必須已確認");
 if(!el("pdfAttest").checked)throw Error("請確認 PDF 是本次原始空白表，所有定位均已核對");
 const version=sourceEpoch,pdfVersion=epoch,scopeAtExport=scope(),confirmed=JSON.stringify(results.map(r=>[r.actual,r.verified,r.operator,r.confirmedAt]));
 const P=PDFLib,d=await P.PDFDocument.load(bytes.slice()),font=await d.embedFont(P.StandardFonts.Helvetica),pages=d.getPages();
 if(version!==sourceEpoch||pdfVersion!==epoch||scopeAtExport!==scope()||confirmed!==JSON.stringify(results.map(r=>[r.actual,r.verified,r.operator,r.confirmedAt])))throw Error("輸出期間來源或確認結果已變更");
 for(let i=0;i<results.length;i++){const m=marks.get(i),r=results[i];if(!m||m.identity!==identity(r)||m.rotation!==0)throw Error("定位不一致或頁面旋轉；請用未旋轉原表");const p=pages[m.page-1],v=String(r.actual),size=10,w=font.widthOfTextAtSize(v,size);if(!p||m.x-w/2<0||m.x+w/2>p.getWidth()||m.y-4<0||m.y+8>p.getHeight())throw Error("數量超出頁面");p.drawText(v,{x:m.x-w/2,y:m.y-3,size,font,color:P.rgb(0,0,0)});}
 const output=await d.save();if(version!==sourceEpoch||pdfVersion!==epoch||scopeAtExport!==scope()||confirmed!==JSON.stringify(results.map(r=>[r.actual,r.verified,r.operator,r.confirmedAt]))||!el("pdfAttest").checked)throw Error("輸出期間資料已變更");file("IMR710-confirmed-copy.pdf",output,"application/pdf");status("已輸出 PDF 副本。提交日本前必須逐頁目視確認，原檔未修改。");
 }catch(e){status(e.message);}finally{busy=false;}};
})();