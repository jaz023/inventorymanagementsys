const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync(require("node:path").join(__dirname,"../script.js"),"utf8");
const elements=new Map(),sent=[];
const element=id=>{if(!elements.has(id))elements.set(id,{value:"",textContent:"",style:{},checked:false});return elements.get(id)};
const context=vm.createContext({document:{getElementById:element,addEventListener(){}},location:{search:"?demo=1",protocol:"https:"},URLSearchParams,console:{log(){},error(){}},alert:m=>{throw Error(m)}});
vm.runInContext(source,context);
vm.runInContext(`fetchInventoryItem=async()=>null;refreshInConfirmState=()=>{};showMessage=()=>{};togglePartSerialBlock_=()=>{};disableNewItemConfirm=()=>{};refreshHomeStats=async()=>{};renderHomeLogs=async()=>{};`,context);
context.postCapture=async(url,p)=>{assert.equal(typeof url,"string");assert.equal(p.action,"stockIn");assert.equal(p.type,"入庫(新規)");sent.push(p);return {status:"ok"}};
vm.runInContext("postForm_=postCapture",context);
(async()=>{
 element("operatorIn").value="TEST";
 for(const [key,value] of [["MDL","000123"],["MODEL","001234"],["Model","AB-0123"],["model","000456"],["在庫口座","000789"],["Account","000001"]]){
 await context.onScanInSuccess("DRW=TEST123456|JP=TEST|SID=TEST001|"+key+"="+value);
 assert.equal(element("newItemModel").value,value,key);
 await context.addNewItem();assert.equal(sent.at(-1).model,value,key+" payload");
 }
 await context.onScanInSuccess("DRW=TEST123456|JP=TEST|SID=TEST001|MDL=000999");
 await context.onScanInSuccess("DRW=TEST223456|JP=TEST|SID=TEST002");
 assert.equal(element("newItemModel").value,"");
 console.log("Model scan and payload acceptance PASS");
})().catch(e=>{console.error(e);process.exitCode=1});
