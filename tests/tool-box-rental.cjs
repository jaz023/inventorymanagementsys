const assert=require("node:assert/strict"),{preflight}=require("../tool-box-rental.js");
const tools=[{toolId:"T1",boxId:"B1",status:"在庫",maintenanceState:"AVAILABLE",calibrationRequired:false},{toolId:"T2",boxId:"B1",status:"在庫",maintenanceState:"AVAILABLE",calibrationRequired:true,calibrationEligible:true}];
const base={action:"BORROW",boxId:"B1",tools,confirmedIds:["T1","T2"]};
const check=(patch={})=>preflight({...base,...patch});
assert.equal(check().ok,true);assert.deepEqual(check().toolIds,["T1","T2"]);
assert.equal(check({confirmedIds:["T1"]}).ok,false);
assert.equal(check({confirmedIds:["T1","T2","T3"]}).ok,false);
assert.throws(()=>check({confirmedIds:["T1","t1"]}));
assert.throws(()=>check({tools:[tools[0],tools[0]]}));
assert.throws(()=>check({tools:[tools[0],{...tools[1],boxId:"B2"}]}));
assert.throws(()=>check({tools:[]}));
for(const patch of [{status:"貸出中"},{maintenanceState:"HOLD"},{maintenanceState:"REPAIR"},{maintenanceState:"RETIRED"},{maintenanceState:undefined},{calibrationEligible:false},{calibrationRequired:undefined}]){
const r=check({tools:[tools[0],{...tools[1],...patch}]});assert.equal(r.ok,false);assert.ok(r.issues.some(x=>x.toolId==="T2"));
}
const loan=tools.map(t=>({...t,status:"貸出中",groupId:"G1"}));
assert.equal(check({action:"RETURN",tools:loan,groupId:"G1"}).ok,true);
assert.equal(check({action:"RETURN",tools:loan,groupId:"G2"}).ok,false);
assert.equal(check({action:"RETURN",tools:loan}).ok,false);
assert.equal(check({action:"RETURN",tools:[loan[0],{...loan[1],status:"在庫"}],groupId:"G1"}).ok,false);
assert.equal(check({action:"RETURN",tools:loan,groupId:"G1",confirmedIds:["T1"]}).ok,false);
assert.equal(check({action:"RETURN",tools:loan.map(t=>({...t,maintenanceState:"HOLD",calibrationEligible:false})),groupId:"G1"}).ok,true);
const m=require("../tool-maintenance.js");const fault=m.replay("T2",[{requestId:"FAULT-1",toolId:"T2",operator:"TEST",note:"fault during loan",borrowed:true,action:"REPORT"}]);assert.equal(fault.state,"HOLD");assert.equal(check({action:"RETURN",tools:[loan[0],{...loan[1],maintenanceState:fault.state}],groupId:"G1"}).ok,true);assert.equal(check({tools:[tools[0],{...tools[1],maintenanceState:fault.state}]}).ok,false);console.log("Tool box group rental preflight acceptance PASS");