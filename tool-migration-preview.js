(function(root){"use strict";
// Pure, read-only reconciliation. Never enables borrowing or writes legacy storage.
const str=v=>typeof v==="string"?v.trim():"",key=v=>str(v).toUpperCase();
const loaned=new Set(["借出","借出中","貸出中"]),available=new Set(["在庫","已歸還","返却済","返却済み"]);
function preview({boxes,rentals,scopeConfirmed=false}={}){
 if(!Array.isArray(boxes)||!Array.isArray(rentals))throw Error("Invalid source");
 const issues=[],tools=[],seen=new Set(),sids=new Set(),seenBoxes=new Set(),rentalIds=new Set(),active=new Map();
 const issue=(code,toolId="")=>issues.push({code,toolId});
 if(scopeConfirmed!==true)issue("SOURCE_SCOPE_UNCONFIRMED");
 for(const r of rentals){if(!r||!key(r.rentalId)||!key(r.toolId)){issue("INVALID_RENTAL");continue;}const rid=key(r.rentalId),id=key(r.toolId);if(rentalIds.has(rid))issue("DUPLICATE_RENTAL_ID",id);rentalIds.add(rid);if(loaned.has(str(r.status))){if(!active.has(id))active.set(id,[]);active.get(id).push(r);}else if(!["已歸還","返却済","返却済み"].includes(str(r.status)))issue("UNKNOWN_RENTAL_STATUS",id);}
 for(const b of boxes){if(!b||!key(b.boxId)||!Array.isArray(b.tools)){issue("INVALID_BOX");continue;}const bid=key(b.boxId);if(seenBoxes.has(bid))issue("DUPLICATE_BOX",bid);seenBoxes.add(bid);if(b.status!=="ok"||b.count!==b.tools.length)issue("BOX_COUNT_MISMATCH",bid);
 for(const t of b.tools){if(!t||!key(t.toolId)){issue("INVALID_TOOL_ID");continue;}const id=key(t.toolId),sid=key(t.sid);if(seen.has(id))issue("DUPLICATE_TOOL_ID",id);seen.add(id);if(sid&&sids.has(sid))issue("DUPLICATE_SID",id);if(sid)sids.add(sid);if(key(t.boxId)!==bid)issue("BOX_ID_MISMATCH",id);if(t.sid!==undefined&&typeof t.sid!=="string")issue("SID_NOT_TEXT",id);
 const open=active.get(id)||[],status=str(t.status);if(!loaned.has(status)&&!available.has(status))issue("UNKNOWN_TOOL_STATUS",id);if(open.length>1)issue("MULTIPLE_ACTIVE_RENTALS",id);if(loaned.has(status)!==(open.length===1))issue("LOAN_STATUS_MISMATCH",id);
 tools.push({toolId:str(t.toolId),sid:str(t.sid),boxId:str(t.boxId),toolName:str(t.toolName),status,activeRentalIds:open.map(r=>str(r.rentalId)),maintenanceState:"UNREVIEWED",calibrationRequired:null,borrowEligible:false});
 }}
 for(const id of active.keys())if(!seen.has(id))issue("ACTIVE_RENTAL_TOOL_MISSING",id);
 return {reconciled:issues.length===0,releaseReady:false,toolCount:tools.length,activeRentalCount:[...active.values()].reduce((n,r)=>n+r.length,0),issues,tools};}
const api={preview};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.ToolMigrationPreview=api;
})(globalThis);