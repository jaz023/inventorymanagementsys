// Standalone test-only Apps Script project. Never append to legacy production Code.gs.
const IMS_STAGE_HEADER=["Revision","RequestId","Actor","Date","RequestJSON"];
function imsStageContext_(){
 const p=PropertiesService.getScriptProperties();
 if(p.getProperty("IMS_STAGE_MODE")!=="FIXTURE_ONLY")throw Error("Stage disabled");
 const id=p.getProperty("IMS_STAGE_SHEET_ID"),actor=String(Session.getActiveUser().getEmail()||"").trim().toLowerCase();
 const allowed=String(p.getProperty("IMS_STAGE_ALLOWED_EMAILS")||"").toLowerCase().split(",").map(x=>x.trim());
 if(!id||!actor||!allowed.includes(actor))throw Error("Stage access denied");
 const ss=SpreadsheetApp.openById(id);
 if(ss.getId()!==id||ss.getName()!=="IMS_V2_FIXTURE_ONLY")throw Error("Fixture spreadsheet mismatch");
 const sh=ss.getSheetByName("IMS_STAGE_EVENTS");if(!sh)throw Error("Fixture ledger missing");
 return {actor,sh};
}
function imsStageSeed_(){return {revision:0,tools:[{toolId:"TEST01",boxId:"TESTBOX",sid:"0001",status:"在庫",maintenanceState:"AVAILABLE",calibrationRequired:true},{toolId:"TEST02",boxId:"TESTBOX",sid:"0002",status:"在庫",maintenanceState:"AVAILABLE",calibrationRequired:false}],events:[],inspections:[],calibrations:[],maintenance:[],rentals:[]};}
function imsStageLoad_(sh){
 const rows=sh.getDataRange().getDisplayValues();
 if(JSON.stringify(rows[0])!==JSON.stringify(IMS_STAGE_HEADER))throw Error("Fixture ledger header mismatch");
 let db=imsStageSeed_();
 for(const row of rows.slice(1)){
  if(row.length!==5||row[0]!==String(db.revision+1))throw Error("Ledger revision mismatch");
  const req=JSON.parse(row[4]);
  if(req.requestId!==row[1]||req.operator!==row[2])throw Error("Ledger identity mismatch");
  const r=ToolManagement.execute(db,req,row[3]);if(r.replayed)throw Error("Duplicate ledger row");db=r.db;
 }return db;
}
function imsStageJson_(v){return ContentService.createTextOutput(JSON.stringify(v)).setMimeType(ContentService.MimeType.JSON);}
function imsStageExecute_(e,write){
 let lock,held=false;
 try{
  imsStageContext_();lock=LockService.getScriptLock();lock.waitLock(30000);held=true;
  const {actor,sh}=imsStageContext_(),p=e&&e.parameter||{},db=imsStageLoad_(sh);
  if(!write&&p.action==="ims_stage_snapshot")return {status:"ok",db,actor};
  if(!write||p.action!=="ims_stage_transaction")throw Error("Unsupported action");
  const raw=String(p.request||"");if(!raw||raw.length>20000)throw Error("Request size invalid");
  const req=JSON.parse(raw);req.operator=actor;
  const date=Utilities.formatDate(new Date(),"Asia/Taipei","yyyy-MM-dd"),r=ToolManagement.execute(db,req,date);
  if(!r.replayed&&req.action==="CALIBRATION"&&req.data.required===true&&String(req.data.certificateRef).startsWith("CERT:"))imsCertificateResolve_(req.data.certificateRef,req.data.toolId);
  if(!r.replayed){const range=sh.getRange(sh.getLastRow()+1,1,1,5);range.setNumberFormat("@");range.setValues([[String(r.db.revision),req.requestId,actor,date,JSON.stringify(req)]]);SpreadsheetApp.flush();}
  return {status:"ok",db:r.db,event:r.event,replayed:r.replayed,actor};
 }catch(e){return {status:"error",message:String(e.message||e)};}finally{if(held)lock.releaseLock();}
}
function imsStageSnapshot(){return imsStageExecute_({parameter:{action:"ims_stage_snapshot"}},false);}
function imsStageTransaction(request){return imsStageExecute_({parameter:{action:"ims_stage_transaction",request:JSON.stringify(request)}},true);}
function doGet(e){if(e&&e.parameter&&e.parameter.action)return imsStageJson_(imsStageExecute_(e,false));try{imsStageContext_();return HtmlService.createHtmlOutputFromFile("Index").setTitle("IMS V2 Fixture");}catch(err){return imsStageJson_({status:"error",message:String(err.message||err)});}}
function doPost(e){return imsStageJson_(imsStageExecute_(e,true));}
