const assert=require("node:assert/strict");const c=require("../tool-rental-overview.js");
assert.equal(c.today(new Date("2026-12-14T16:00:00Z")),"2026-12-15");
assert.equal(c.dateKey("2026/12/15 12:00"),"2026-12-15");assert.equal(c.dateKey("2026-02-30"),null);
const row=(i,status,due,extra={})=>({rentalId:"R"+i,toolId:"T"+i,status,expectedReturnDate:due,...extra});
const rows=[row(1,"借出中","2026-12-14"),row(2,"貸出中","2026-12-15"),row(3,"借出","2026-12-16"),row(4,"已歸還","2026-12-14"),row(5,"貸出中",""),row(6,"不明","2026-12-15"),row(7,"貸出中","2026-12-14",{actualReturnDate:"2026-12-15"})];
const s=c.summarize(rows,"2026-12-15");assert.equal(s.active.length,4);assert.equal(s.overdue.length,1);assert.equal(s.dueToday.length,1);assert.equal(s.review.length,3);
assert.throws(()=>c.summarize([rows[0],rows[0]],"2026-12-15"));assert.throws(()=>c.summarize([rows[0],row(8,"借出","2026-12-16",{toolId:"t1"})],"2026-12-15"));assert.throws(()=>c.summarize(null,"2026-12-15"));console.log("Rental overview acceptance PASS");