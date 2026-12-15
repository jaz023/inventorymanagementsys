const assert=require("node:assert/strict"),{compare}=require("../tool-box-audit.js");
const tools=[{toolId:"A1",sid:"S1",boxId:"BOX",status:"在庫"},{toolId:"A2",sid:"S2",boxId:"BOX",status:"在庫"}];
assert.equal(compare("BOX",tools,["A1","TYPE=TOOL|ToolID=A2|SID=S2|BoxID=BOX"]).complete,true);
const r=compare("box",tools,["a1","A1","A3","TYPE=TOOL|ToolID=A2|SID=BAD|BoxID=BOX"]);
assert.equal(r.scanned,1);assert.deepEqual(r.missing.map(x=>x.toolId),["A2"]);assert.deepEqual(r.duplicates,["A1"]);assert.deepEqual(r.extra,["A3"]);assert.deepEqual(r.mismatch,["A2"]);assert.equal(r.complete,false);
assert.equal(compare("BOX",tools,["A1","TYPE=TOOL|ToolID=A2|SID=S2|BoxID=OTHER"]).complete,false);
assert.equal(compare("BOX",[{...tools[0],status:"貸出中"},tools[1]],["A1","A2"]).complete,false);
assert.equal(compare("BOX",[],[]).complete,false);assert.throws(()=>compare("BOX",[tools[0],tools[0]],[]));assert.throws(()=>compare("BOX",tools,["TYPE=PART|ToolID=A1"]));console.log("Tool box audit acceptance PASS");