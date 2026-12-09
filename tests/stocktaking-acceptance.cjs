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
 assert.deepEqual(errors,[]);console.log("PASS: real XLSX import, reconciliation, count confirmation, offset original-sheet export, report and stale-source reset.");
 }finally{if(b)await b.close();server.close();fs.rmSync(tmp,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
