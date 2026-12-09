const {chromium}=require("playwright");
const X=require("xlsx"),assert=require("node:assert/strict"),http=require("node:http"),fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const root=process.cwd(),tmp=fs.mkdtempSync(path.join(os.tmpdir(),"stocktaking-"));
const server=http.createServer((req,res)=>{const p=new URL(req.url,"http://localhost").pathname;const f=path.resolve(root,p.slice(1)||"index.html");if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}res.setHeader("Content-Type",f.endsWith(".js")?"application/javascript":f.endsWith(".html")?"text/html; charset=utf-8":"application/octet-stream");res.end(fs.readFileSync(f));});
function book(name,rows,offset="A1"){const w=X.utils.book_new(),s=X.utils.aoa_to_sheet([]);X.utils.sheet_add_aoa(s,rows,{origin:offset});X.utils.book_append_sheet(w,s,"Sheet1");const f=path.join(tmp,name);X.writeFile(w,f);return f;}
(async()=>{let b;try{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const url="http://127.0.0.1:"+server.address().port;
 b=await chromium.launch({headless:true});const p=await b.newPage({acceptDownloads:true});const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.route("**/*",async route=>{const u=route.request().url();if(u.includes("cdn.jsdelivr.net/npm/xlsx@"))return route.fulfill({contentType:"application/javascript",body:fs.readFileSync(require.resolve("xlsx/dist/xlsx.full.min.js"))});if(u.startsWith(url+"/"))return route.continue();return route.abort();});
 const jp=book("japan.xlsx",[["在庫口座","名称","Drawing No.","棚卸実数","記事"],["A1","Part","0001","",""],["A2","Other","0002","",""]],"C3");
 const prev=book("prev.xlsx",[["在庫口座","名称","棚卸実数"],["A1","Part",10],["A2","Other",0]]);
 const stock=book("stock.xlsx",[["Model","PartsName JP","Drawing No.","Serial No.","Stock"],["A1","Part","0001","S1",8],["A2","Other","0002","S2",0]]);
 const logs=book("logs.xlsx",[["日時","種別","Drawing No.","Serial No.","数量","変動前在庫","変動後在庫"],["2026/07/01 10:00","出庫","0001","S1",2,10,8]]);
 await p.goto(url+"/stocktaking.html");assert(await p.evaluate(()=>!!window.XLSX));
 for(const [id,f] of [["jp",jp],["prev",prev],["stock",stock],["logs",logs]])await p.locator("#"+id).setInputFiles(f);
 await p.locator("#from").fill("2026-06-22T00:00");await p.locator("#to").fill("2026-12-09T23:59");await p.locator("#complete").check();
 await p.locator("#run").click();await p.waitForFunction(()=>document.querySelectorAll("#results tr").length===2);
 assert.match(await p.locator("#summary").innerText(),/2 筆/);
 assert.equal(await p.locator("#results tr").first().locator("td").nth(6).innerText(),"8");
 assert.equal(await p.locator("#results tr").first().locator("td").nth(9).innerText(),"帳面一致");
 await p.locator("#operator").fill("TEST");for(const [i,v] of [[0,"8"],[1,"0"]]){await p.locator('[data-i="'+i+'"][data-k="actual"]').fill(v);await p.locator('[data-i="'+i+'"][data-k="actual"]').press("Tab");await p.locator('[data-i="'+i+'"][data-k="verified"]').check();}
 const [d]=await Promise.all([p.waitForEvent("download"),p.locator("#xlsxFill").click()]);const f=path.join(tmp,"filled.xlsx");await d.saveAs(f);const w=X.readFile(f);assert.equal(w.Sheets.Sheet1.F4.v,8);assert.equal(w.Sheets.Sheet1.F5.v,0);assert.equal(w.Sheets.Sheet1.E4.v,"0001");
 const [report]=await Promise.all([p.waitForEvent("download"),p.locator("#xlsxReport").click()]);const rf=path.join(tmp,"report.xlsx");await report.saveAs(rf);assert.equal(X.readFile(rf).SheetNames.length,5);
 await p.locator("#to").fill("2026-12-08T23:59");assert.equal(await p.locator("#results tr").count(),0);

 // Exercise production history export code in an isolated page without invoking production initialization.
 await p.goto(url+"/stocktaking.html");
 const mainSource=fs.readFileSync(path.join(root,"script.js"),"utf8");
 const start=mainSource.indexOf("function historyExportRows_"),end=mainSource.indexOf("function initSignaturePad_",start);
 assert(start>=0&&end>start);
 const sample={timeText:"2026/12/09 10:00",type:"出庫",productName:"Test",code:"00001",serialNo:"00002",qty:1,stockBefore:3,stockAfter:2,reason:"=1+1",operator:"TEST"};
 await p.evaluate(({src,sample})=>{window.lastHistoryRows=[sample];window.fetchStockHistory_=async()=>[sample];window.confirm=()=>true;window.eval(src);},{src:mainSource.slice(start,end),sample});
 for(const all of [false,true]){
 const [dl]=await Promise.all([p.waitForEvent("download"),p.evaluate(all=>window.exportTransactionsXlsx_(all),all)]);
 const out=path.join(tmp,"history-"+all+".xlsx");await dl.saveAs(out);const ws=X.readFile(out).Sheets.Transactions;
 assert.equal(ws.D2.v,"00001");assert.equal(ws.E2.v,"00002");assert.equal(ws.F2.v,1);assert.equal(ws.I2.v,"=1+1");assert.equal(ws.I2.f,undefined);
 }
 const [csv]=await Promise.all([p.waitForEvent("download"),p.evaluate(()=>window.exportHistoryCsv())]);const cf=path.join(tmp,"history.csv");await csv.saveAs(cf);assert.match(fs.readFileSync(cf,"utf8"),/inventory|日時/);assert.match(fs.readFileSync(cf,"utf8"),/"'=1\+1"/);
 console.log("PASS: real transaction XLSX and CSV exports, identifiers, numeric counts, formula injection defense.");

 // Browser API contract checks: mock only; never contact the real GAS endpoint.
 const requests=[];
 await p.route("https://script.google.com/**",async route=>{
  const u=new URL(route.request().url());const action=u.searchParams.get("action");
  requests.push({action,method:route.request().method(),q:u.searchParams.get("q")});
  assert.equal(route.request().method(),"GET");assert(["log_search","search_inventory"].includes(action));
  let body;
  if(action==="log_search")body={status:"ok",logs:[{timeText:"2026/07/01 10:00",type:"出庫",code:"0001",serialNo:"S1",qty:2,stockBefore:10,stockAfter:8}]};
  else {const q=u.searchParams.get("q");const all=[{model:"A1",drawingNo:"0001",serialNo:"S1",nameJP:"Part",stock:8},{model:"A2",drawingNo:"0002",serialNo:"S2",nameJP:"Other",stock:0}];body={status:"ok",items:all.filter(x=>x.model===q||x.drawingNo===q)};}
  await route.fulfill({status:200,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(body)});
 });
 await p.goto(url+"/stocktaking.html");
 for(const [id,f] of [["jp",jp],["prev",prev]])await p.locator("#"+id).setInputFiles(f);
 await p.locator("#from").fill("2026-06-22T00:00");await p.locator("#to").fill("2026-12-09T23:59");
 await p.locator("#liveLogs").click();await p.waitForFunction(()=>document.querySelector("#liveStatus").textContent.includes("已取得 1 筆"));
 await p.locator("#liveStock").click();await p.waitForFunction(()=>document.querySelector("#liveStatus").textContent.includes("唯讀查詢完成"));
 assert.equal(requests.length,5);assert.deepEqual(requests.filter(x=>x.action==="search_inventory").map(x=>x.q).sort(),["0001","0002","A1","A2"]);
 await p.locator("#complete").check();await p.locator("#run").click();await p.waitForFunction(()=>document.querySelectorAll("#results tr").length===2);
 assert.match(await p.locator("#results tr").first().locator("td").nth(9).innerText(),/履歴完整性未確認/);
 const forbidden=await p.evaluate(async()=>{try{await get({action:"stockOut"});return false;}catch(e){return e.message.includes("唯讀");}});
 assert.equal(forbidden,true);assert.equal(requests.length,5);
 await p.locator("#from").fill("2026-06-23T00:00");assert.equal(await p.locator("#results tr").count(),0);
 assert.equal(await p.evaluate(()=>!!live.logs),false);
 await p.unroute("https://script.google.com/**");
 await p.route("https://script.google.com/**",route=>route.fulfill({status:503,body:"unavailable"}));
 await p.locator("#liveLogs").click();await p.waitForFunction(()=>document.querySelector("#liveStatus").textContent.includes("HTTP 503"));
 assert.equal(await p.evaluate(()=>!!live.logs),false);
 console.log("PASS: mock GAS GET-only allowlist, dual identifiers, deduplication, non-atomic snapshot warning, stale data reset and API failure.");

 // Preserve representative workbook features; explicitly not a guarantee for arbitrary templates.
 const complex=path.join(tmp,"complex.xlsx"),cw=X.utils.book_new(),cs=X.utils.aoa_to_sheet([["IMR710"],[],["在庫口座","名称","Drawing No.","棚卸実数","記事"],["A1","Part","0001","",""],["A2","Other","0002","",""]]);
 cs["!merges"]=[{s:{r:0,c:0},e:{r:0,c:4}}];cs["!cols"]=[{wch:20},{wch:30},{wch:16},{wch:12},{wch:22}];cs["G1"]={t:"n",v:2,f:"1+1"};cs["!ref"]="A1:G5";
 X.utils.book_append_sheet(cw,cs,"Japan");X.utils.book_append_sheet(cw,X.utils.aoa_to_sheet([["Keep",123]]),"Reference");X.writeFile(cw,complex,{cellStyles:true});
 await p.goto(url+"/stocktaking.html");await p.locator("#sheet").fill("Japan");
 for(const [id,f] of [["jp",complex],["prev",prev],["stock",stock],["logs",logs]])await p.locator("#"+id).setInputFiles(f);
 await p.locator("#from").fill("2026-06-22T00:00");await p.locator("#to").fill("2026-12-09T23:59");await p.locator("#complete").check();await p.locator("#run").click();await p.waitForFunction(()=>document.querySelectorAll("#results tr").length===2);
 await p.locator("#operator").fill("TEST");for(const [i,v] of [[0,"8"],[1,"0"]]){await p.locator('[data-i="'+i+'"][data-k="actual"]').fill(v);await p.locator('[data-i="'+i+'"][data-k="actual"]').press("Tab");await p.locator('[data-i="'+i+'"][data-k="verified"]').check();}
 const [cx]=await Promise.all([p.waitForEvent("download"),p.locator("#xlsxFill").click()]);const cp=path.join(tmp,"complex-filled.xlsx");await cx.saveAs(cp);const cr=X.readFile(cp,{cellStyles:true});
 assert.deepEqual(cr.SheetNames,["Japan","Reference"]);assert.equal(cr.Sheets.Reference.B1.v,123);assert.equal(cr.Sheets.Japan.G1.f,"1+1");assert.equal(cr.Sheets.Japan.D4.v,8);assert.equal(cr.Sheets.Japan.D5.v,0);assert.deepEqual(cr.Sheets.Japan["!merges"],cs["!merges"]);assert(cr.Sheets.Japan["!cols"]?.[0]?.width>0);
 console.log("PASS: representative merged cells, extra sheet, formula, column widths and original count fields.");

 // Actual PDF browser rendering and export using a generated non-confidential fixture.
 const P=require("pdf-lib"),pd=await P.PDFDocument.create(),pp=pd.addPage([400,300]),pf=await pd.embedFont(P.StandardFonts.Helvetica);
 pp.drawText("IMR710 TEST A1 A2",{x:25,y:260,size:14,font:pf});
 pp.drawRectangle({x:280,y:180,width:45,height:22,borderWidth:1,borderColor:P.rgb(0,0,0)});
 pp.drawRectangle({x:280,y:140,width:45,height:22,borderWidth:1,borderColor:P.rgb(0,0,0)});
 const pdf=path.join(tmp,"sample.pdf");fs.writeFileSync(pdf,await pd.save());
 const pdfRoot=path.dirname(require.resolve("pdfjs-dist/package.json"));
 await p.route("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/**",route=>{const name=new URL(route.request().url()).pathname.split("/").pop();if(!["pdf.min.mjs","pdf.worker.min.mjs"].includes(name))return route.abort();return route.fulfill({contentType:"text/javascript",headers:{"Access-Control-Allow-Origin":"*"},body:fs.readFileSync(path.join(pdfRoot,"build",name))});});
 await p.route("https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/**",route=>route.fulfill({contentType:"application/javascript",body:fs.readFileSync(require.resolve("pdf-lib/dist/pdf-lib.min.js"))}));
 await p.goto(url+"/stocktaking.html");
 for(const [id,f] of [["jp",jp],["prev",prev],["stock",stock],["logs",logs]])await p.locator("#"+id).setInputFiles(f);
 await p.locator("#from").fill("2026-06-22T00:00");await p.locator("#to").fill("2026-12-09T23:59");await p.locator("#complete").check();await p.locator("#run").click();await p.waitForFunction(()=>document.querySelectorAll("#results tr").length===2);
 await p.locator("#operator").fill("TEST");for(const [i,v] of [[0,"8"],[1,"0"]]){await p.locator('[data-i="'+i+'"][data-k="actual"]').fill(v);await p.locator('[data-i="'+i+'"][data-k="actual"]').press("Tab");await p.locator('[data-i="'+i+'"][data-k="verified"]').check();}
 await p.locator("#pdf").setInputFiles(pdf);await p.locator("#pdfLoad").click();await p.waitForFunction(()=>document.querySelector("#pdfStatus").textContent.includes("已載入"),{},{timeout:60000});
 await p.locator("#pdfText").click();await p.waitForFunction(()=>document.querySelector("#pdfExtract").value.includes("IMR710 TEST A1 A2"));
 await p.locator("#pdfRefresh").click();
 const box=await p.locator("#pdfCanvas").boundingBox();
 for(const [i,y] of [[0,109],[1,149]]){await p.locator("#pdfRow").selectOption(String(i));await p.locator("#pdfCanvas").click({position:{x:box.width*302.5/400,y:box.height*y/300}});}
 await p.locator("#pdfAttest").check();
 const [pdfdl]=await Promise.all([p.waitForEvent("download"),p.locator("#pdfFill").click()]);const pfout=path.join(tmp,"filled.pdf");await pdfdl.saveAs(pfout);
 const pdfOut=await P.PDFDocument.load(fs.readFileSync(pfout));assert.equal(pdfOut.getPageCount(),1);
 const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");const decoded=await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(pfout)),isEvalSupported:false}).promise;const txt=(await (await decoded.getPage(1)).getTextContent()).items.map(x=>x.str);assert(txt.includes("8"));assert(txt.includes("0"));assert(txt.join(" ").includes("IMR710 TEST A1 A2"));await decoded.destroy();
 console.log("PASS: actual PDF rendering, text extraction, manual coordinate overlay and output verification.");
 await p.locator("#pdfExtract").evaluate(e=>{e.value="=== Page 1 ===\nS1P01405 Test Part\nS1P01406 Second Part";});
 const [draft]=await Promise.all([p.waitForEvent("download"),p.locator("#pdfToExcel").click()]);const df=path.join(tmp,"draft.xlsx");await draft.saveAs(df);const dw=X.readFile(df);
 assert.deepEqual(dw.SheetNames,["OCR review","Japan","Raw OCR","Instructions"]);assert.equal(dw.Sheets.Japan.A2.v,"S1P01405");assert.equal(dw.Sheets.Japan.F2.v,"未確認");
 await p.locator("#jp").setInputFiles(df);await p.locator("#run").click();await p.waitForFunction(()=>document.querySelector("#status").textContent.includes("未核對"));assert.equal(await p.locator("#results tr").count(),0);
 dw.Sheets.Japan.F2={t:"s",v:"確認済"};dw.Sheets.Japan.F3={t:"s",v:"確認済"};const reviewed=path.join(tmp,"reviewed.xlsx");X.writeFile(dw,reviewed);
 await p.locator("#jp").setInputFiles(reviewed);await p.locator("#run").click();await p.waitForFunction(()=>document.querySelector("#status").textContent.includes("全部頁面"));
 await p.locator("#reviewScope").check();await p.locator("#run").click();await p.waitForFunction(()=>document.querySelectorAll("#results tr").length===2);
 console.log("PASS: OCR Excel draft export, unreviewed rows blocked, full-scope attestation required and reviewed draft import.");


 // Actual Japanese + English OCR against synthetic raster, local installed language models.
 const T=require("tesseract.js");
 function langPath(lang){const root=path.dirname(require.resolve("@tesseract.js-data/"+lang+"/package.json"));const dirs=[root,path.join(root,"4.0.0_best_int"),path.join(root,"4.0.0")];for(const d of dirs){if(fs.existsSync(path.join(d,lang+".traineddata.gz")))return d;}throw Error("Missing traineddata: "+lang);}
 const ld=path.join(tmp,"lang");fs.mkdirSync(ld);for(const lang of ["jpn","eng"])fs.copyFileSync(path.join(langPath(lang),lang+".traineddata.gz"),path.join(ld,lang+".traineddata.gz"));
 const raster=await p.evaluate(()=>{const c=document.createElement("canvas");c.width=1400;c.height=300;const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle="black";ctx.font="bold 80px sans-serif";ctx.fillText("IMR710 12345",60,120);ctx.font="64px sans-serif";ctx.fillText("在庫口座  棚卸実数",60,230);return c.toDataURL("image/png").split(",")[1];});
 const worker=await T.createWorker("jpn+eng",1,{langPath:ld,cacheMethod:"none"});try{const rec=await worker.recognize(Buffer.from(raster,"base64"));assert(rec.data.text.replace(/\s/g,"").includes("12345"));assert(Number.isFinite(rec.data.confidence));console.log("PASS: real raster OCR with Japanese and English language models, numeric recognition and confidence.");}finally{await worker.terminate();}

 // Existing Inventory UI regression with all external requests intercepted.
 const legacy=await b.newPage();const legacyErrors=[],calls=[];legacy.on("pageerror",e=>legacyErrors.push(e.message));legacy.on("dialog",d=>d.accept());
 await legacy.route("**/*",async route=>{
 const req=route.request(),u=new URL(req.url());
 if(u.origin===url)return route.continue();
 if(u.hostname==="cdn.jsdelivr.net"&&u.pathname.includes("/xlsx@"))return route.fulfill({contentType:"application/javascript",body:fs.readFileSync(require.resolve("xlsx/dist/xlsx.full.min.js"))});
 if(u.hostname!=="script.google.com")return route.abort();
 const data=req.method()==="POST"?new URLSearchParams(req.postData()||""):u.searchParams;
 const action=data.get("action");calls.push({action,method:req.method(),quantity:data.get("quantity"),code:data.get("code"),serial:data.get("serialNo")});
 let body={status:"ok"};
 if(action==="stats")body={itemCount:2,totalStock:8};
 if(action==="logs"||action==="log_search")body={status:"ok",logs:[]};
 if(action==="search_inventory")body={status:"ok",items:[{drawingNo:"0001",nameJP:"TEST PART",model:"A1",serialNo:"S1",stock:8,tana:"A"}]};
 if(action==="tool_item")body={status:"ok",tool:{toolId:"T1",toolName:"TEST TOOL",status:"在庫"}};
 if(action==="stockIn"||action==="stockOut")body={status:"ok",stock:8};
 await route.fulfill({status:200,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(body)});
 });
 await legacy.goto(url+"/index.html?demo=1");await legacy.waitForFunction(()=>document.getElementById("totalStock").textContent==="8");
 const qr=await legacy.evaluate(()=>normalizeQrFields(parseQrText("NO=1|DRW=0001|SID=S1|JP=TEST PART|MDL=A1")));assert.equal(qr.drawing,"0001");assert.equal(qr.sid,"S1");
 await legacy.evaluate(async()=>{document.getElementById("inventorySearchInput").value="0001";await searchInventoryItems();});assert.match(await legacy.locator("#inventorySearchBody").innerText(),/TEST PART/);
 await legacy.evaluate(async()=>{document.getElementById("toolSearchInput").value="T1";await searchTools();});assert.match(await legacy.locator("#toolSearchResult").innerText(),/TEST TOOL/);
 await legacy.evaluate(async()=>{currentIn={code:"0001",drawing:"0001",sid:"S1",nameJP:"TEST PART",serialManaged:"NO"};document.getElementById("operatorIn").value="Jason";document.getElementById("stockInQty").value="2";await addStock();});
 await legacy.evaluate(async()=>{currentOut={code:"0001",drawing:"0001",sid:"S1",nameJP:"TEST PART",serialManaged:"NO"};document.getElementById("operatorOut").value="Jason";document.getElementById("stockOutQty").value="1";await submitStockOut();});
 const transactions=calls.filter(c=>c.method==="POST");assert.deepEqual(transactions.map(c=>[c.action,c.quantity,c.code,c.serial]),[["stockIn","2","0001","S1"],["stockOut","1","0001","S1"]]);
 await legacy.evaluate(async()=>{currentOut={code:"0001",sid:"S1",serialManaged:"NO"};document.getElementById("stockOutQty").value="0";await submitStockOut();});assert.equal(calls.filter(c=>c.method==="POST").length,2);

 // Exercise signature capture and rental state transitions in demo mode.
 await legacy.evaluate(()=>{setActivePage("tool-page");currentRentalTool={toolId:"T1",toolName:"TEST TOOL",status:"在庫"};document.getElementById("toolBorrower").value="TEST";document.getElementById("rentalOperator").value="Jason";document.getElementById("expectedReturnDate").value="2026-12-31";updateRentalMode_("在庫");});
 await legacy.evaluate(async()=>{await borrowToolAction();});assert.equal(await legacy.evaluate(()=>!!currentRentalReceipt),false);
 async function sign(id){const c=legacy.locator("#"+id);await c.evaluate(e=>{e.style.display="block";for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){if(getComputedStyle(p).display==="none")p.style.display="block";}});await c.scrollIntoViewIfNeeded();const b=await c.boundingBox();assert(b&&b.width>20&&b.height>20);await legacy.mouse.move(b.x+10,b.y+10);await legacy.mouse.down();await legacy.mouse.move(b.x+45,b.y+25,{steps:4});await legacy.mouse.up();assert(await legacy.evaluate(id=>signaturePads[id].hasInk(),id));}
 await sign("borrowerSignature");await legacy.evaluate(async()=>{await borrowToolAction();});assert.equal(await legacy.evaluate(()=>currentRentalReceipt.status),"借出中");
 await legacy.evaluate(async()=>{await returnToolAction();});assert.equal(await legacy.evaluate(()=>currentRentalTool.status),"借出");
 await sign("operatorSignature");await legacy.evaluate(async()=>{await returnToolAction();});assert.equal(await legacy.evaluate(()=>currentRentalTool.status),"在庫");assert.equal(await legacy.evaluate(()=>signaturePads.operatorSignature.hasInk()),false);assert.equal(calls.filter(c=>c.method==="POST").length,2);
 console.log("PASS: signature required, canvas signature capture, demo tool borrowing and returning, signature reset, no additional production requests.");
 assert.deepEqual(legacyErrors,[]);await legacy.close();
 console.log("PASS: legacy homepage, QR parsing, inventory search, tool search, intercepted stock-in/out requests and invalid quantity rejection.");
 assert.deepEqual(errors,[]);console.log("PASS: real XLSX import, reconciliation, count confirmation, offset original-sheet export, report and stale-source reset.");
 }finally{if(b)await b.close();server.close();fs.rmSync(tmp,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
