import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPosition,buildingCandidates,withinScope,transition,statusLabel} from '../lib/domain.ts';
const now=Date.now(),p={latitude:13,longitude:77,accuracy:8,timestamp:now},site={latitude:13,longitude:77,radius:100,enabled:1};
test('fresh reading well inside boundary passes',()=>assert.equal(checkPosition(p,site,50,now).result,'passed'));
test('outside, boundary overlap, poor accuracy and stale readings fail distinctly',()=>{assert.throws(()=>checkPosition({...p,latitude:14},site,50,now),/outside/);assert.throws(()=>checkPosition({...p,accuracy:20},{...site,radius:10},50,now),/overlaps/);assert.throws(()=>checkPosition({...p,accuracy:90},site,50,now),/accuracy/);assert.throws(()=>checkPosition({...p,timestamp:now-31000},site,50,now),/expired/)});
test('disabled site cannot accept a report',()=>assert.throws(()=>checkPosition(p,{...site,enabled:0}),/configure/));
test('invalid coordinates and future timestamps fail',()=>{assert.throws(()=>checkPosition({...p,latitude:NaN},site),/Invalid/);assert.throws(()=>checkPosition({...p,timestamp:now+60000},site,50,now),/expired/)});
test('nearby buildings are returned as candidates, not a claimed floor',()=>{const c=buildingCandidates({...p,accuracy:20},[{id:'a',...site,radius:10},{id:'b',...site,latitude:13.00015,radius:10}]);assert.equal(c.length,2);assert.ok(c.every(x=>!x.confident));});
test('site permissions are exact rather than substring matches',()=>{assert.equal(withinScope({role:'reporter',site_scope:'site-12'},'site-1'),false);assert.equal(withinScope({role:'reporter',site_scope:'site-1,site-2'},'site-1'),true)});
const reporter={id:'r',role:'reporter'},admin={id:'a',role:'admin'},verifier={id:'v',role:'verifier'},technician={id:'t',role:'technician'};
const pending={verification:'pending',status:'not_started',reopen:'none',assignee_id:null};
test('reporter cannot verify or assign',()=>{assert.throws(()=>transition(pending,'verify',reporter,true,{}));assert.throws(()=>transition({...pending,verification:'verified',status:'awaiting_assignment'},'assign',reporter,true,{assigneeId:'t'}));});
test('unverified issues cannot be assigned, started or resolved',()=>{for(const action of ['assign','start','resolve'])assert.throws(()=>transition(pending,action,admin,false,{assigneeId:'t'}))});
test('verification and assignment have explicit transitions',()=>{const verified={...pending,...transition(pending,'verify',verifier,false,{})};assert.equal(verified.verification,'verified');assert.equal(verified.status,'awaiting_assignment');assert.equal(transition(verified,'assign',admin,false,{assigneeId:'t'}).status,'assigned')});
test('technician can only act on their assigned job',()=>{const assigned={...pending,verification:'verified',status:'assigned',assignee_id:'t'};assert.equal(transition(assigned,'start',technician,false,{}).status,'in_progress');assert.throws(()=>transition({...assigned,assignee_id:'other'},'start',technician,false,{}))});
test('reopening request never directly resumes repair',()=>{const resolved={...pending,verification:'verified',status:'resolved',assignee_id:'t'};const patch=transition(resolved,'request_reopen',reporter,true,{});assert.equal(patch.reopen,'pending');assert.equal(patch.status,undefined);assert.throws(()=>transition({...resolved,...patch},'approve_reopen',reporter,true,{}));assert.equal(transition({...resolved,...patch},'approve_reopen',verifier,false,{}).status,'assigned')});
test('only reporter or admin can close after resolution',()=>{assert.throws(()=>transition(pending,'close',admin,true,{}));assert.throws(()=>transition({...pending,status:'resolved'},'close',technician,false,{}));assert.equal(transition({...pending,status:'resolved'},'close',reporter,true,{}).status,'closed')});
test('not confirmed may be clarified without an abuse strike',()=>assert.equal(transition({...pending,verification:'not_confirmed'},'clarify',reporter,true,{}).verification,'pending'));
test('status labels distinguish pending reopening and completed work',()=>{assert.equal(statusLabel({...pending,status:'resolved',verification:'verified'}),'Resolved');assert.equal(statusLabel({...pending,status:'resolved',reopen:'pending'}),'Reopening requested')});

test('Academic Block footprint excludes the interior courtyards',async()=>{
 const {mapOutline,insideFootprint,outlineCentre}=await import('../lib/footprints.ts');
 const acad=mapOutline('academic');
 assert.equal(acad.rings.length,3);
 for(const hole of acad.rings.slice(1)){
  const {latitude,longitude}=outlineCentre({...acad,rings:[hole]});
  assert.equal(insideFootprint(latitude,longitude,acad),false);
 }
 const [latitude,longitude]=acad.rings[0][0];
 assert.equal(insideFootprint(latitude,longitude,acad),true);
});
