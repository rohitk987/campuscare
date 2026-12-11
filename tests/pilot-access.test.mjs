import test, {beforeEach, after} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {isPilotEmail, PILOT_ORG_ID} from '../lib/pilot.ts';
import {readRoster,ROSTER_CHUNK_ROWS} from '../lib/roster.ts';
import {decodeMailParts,assertMailContent} from './helpers/mail.mjs';

// Run the production API handlers and migrations with real cookie authentication,
// transactional SQLite D1 adapter, and synthetic email delivery. Nothing is sent.
let database, visitor=null, cookie='', emails=[], deliveryStatus=200,failSentUpdate=false;
const storedPhotos=new Map();
const SEND_SCOPE='https://www.googleapis.com/auth/gmail.send';
let gmailTokenStatus=200,gmailScope='openid email '+SEND_SCOPE,gmailSender='',gmailIdentityStatus=200,gmailVerified=true,gmailFailureReason='',gmailMessageId='synthetic-gmail-id',providerCalls=[];
const actualNow=Date.now, actualFetch=globalThis.fetch;
let now=actualNow();
const ADMIN='24ug1bybs030@bmsit.in';
const state={env:{},getHeaders:async()=>new Headers({cookie,...(visitor?{'oai-authenticated-user-id':visitor.userId,'oai-authenticated-user-email':visitor.email}:{} )})};
function prepared(sql,values=[]){
 const execute=()=>{if(failSentUpdate&&sql.startsWith("UPDATE otp_challenges SET delivery='sent'")){failSentUpdate=false;throw new Error('synthetic database failure');}return {meta:{changes:Number(database.prepare(sql).run(...values).changes)}};};
 return {bind:(...next)=>prepared(sql,next),first:async()=>database.prepare(sql).get(...values)??null,all:async()=>({results:database.prepare(sql).all(...values)}),run:async()=>execute(),execute};
}
state.env.DB={prepare:prepared,batch:async statements=>{
 database.exec('BEGIN');try{const results=statements.map(statement=>statement.execute());database.exec('COMMIT');return results;}catch(error){database.exec('ROLLBACK');throw error;}
}};
state.env.BUCKET={
 put:async(key,bytes)=>storedPhotos.set(key,new Uint8Array(bytes)),
 get:async key=>storedPhotos.has(key)?{body:storedPhotos.get(key)}:null,
 delete:async key=>storedPhotos.delete(key),
};
globalThis.__campuscarePilotTest=state;
globalThis.fetch=async(url,options)=>{
 providerCalls.push(url);
 if(url==='https://oauth2.googleapis.com/token'){
  assert.equal(options.redirect,'manual');assert.equal(options.body.get('grant_type'),'refresh_token');
  assert.equal(options.body.get('refresh_token'),'synthetic-refresh-token');
  return Response.json(gmailTokenStatus===200?{access_token:'synthetic-access-token',token_type:'Bearer',scope:gmailScope}:{error:'invalid_grant'}, {status:gmailTokenStatus});
 }
 if(url==='https://openidconnect.googleapis.com/v1/userinfo'){
  assert.equal(options.headers.Authorization,'Bearer synthetic-access-token');
  return Response.json({email:gmailSender,email_verified:gmailVerified},{status:gmailIdentityStatus});
 }
 if(url==='https://gmail.googleapis.com/gmail/v1/users/me/messages/send'){
  assert.equal(options.headers.Authorization,'Bearer synthetic-access-token');assert.equal(options.redirect,'manual');
  const raw=JSON.parse(options.body).raw;assert.match(raw,/^[A-Za-z0-9_-]+$/);
  const mime=Buffer.from(raw,'base64url').toString('utf8');
  const message=decodeMailParts(mime);
  const email=mime.match(/^To: <([^>]+)>\r?$/m)[1],code=message.text.match(/code is ([0-9]{6})/)[1];
  assertMailContent(message,code);
  assert.ok(mime.includes(`From: CampusCare <${state.env.GMAIL_SENDER_EMAIL}>\r\n`));
  assert.ok(mime.includes('Content-Type: text/plain; charset=UTF-8\r\n'));
  emails.push({email,code});
  return Response.json(deliveryStatus===200?{id:gmailMessageId}:{error:{message:'private-provider-body',errors:[{reason:gmailFailureReason}]}},{status:deliveryStatus});
 }
 assert.equal(url,'https://api.resend.com/emails');
 const message=JSON.parse(options.body);
 assertMailContent(message,message.text.match(/code is ([0-9]{6})/)[1]);
 emails.push({email:message.to[0],code:message.text.match(/code is ([0-9]{6})/)[1]});
 assert.match(options.headers['Idempotency-Key'],/^campuscare-otp\//);
 return Response.json(deliveryStatus===200?{id:'synthetic-email'}:{error:'synthetic failure'},{status:deliveryStatus});
};
Date.now=()=>now;
async function bundleRoute(entry){
 const bundle=await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'esm',plugins:[{
  name:'test-platform-boundaries',setup(plugin){
   plugin.onResolve({filter:/^(cloudflare:workers|next\/headers)$/},args=>({path:args.path,namespace:'test-platform'}));
   plugin.onLoad({filter:/.*/,namespace:'test-platform'},args=>({contents:args.path==='cloudflare:workers'?'export const env=globalThis.__campuscarePilotTest.env;':'export const headers=globalThis.__campuscarePilotTest.getHeaders;'}));
  },
 }]});
 return import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
}
const campus=await bundleRoute('app/api/campuscare/route.ts');
const access=await bundleRoute('app/api/access/route.ts');
const journal=JSON.parse(await readFile(new URL('../drizzle/meta/_journal.json',import.meta.url),'utf8'));
const migrations=await Promise.all(journal.entries.map(({tag})=>readFile(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8')));
const user=(email,id=email)=>({userId:id,email,displayName:'Test member',fullName:'Test member'});
const get=query=>campus.GET(new Request('https://campus.test/api/campuscare?'+query));
const accessGet=(op='status')=>access.GET(new Request('https://campus.test/api/access?op='+op));
const request=(action,values={})=>new Request('https://campus.test/api/access',{method:'POST',headers:{'Content-Type':'application/json','X-Campuscare-Request':'1','Origin':'https://campus.test'},body:JSON.stringify({action,...values})});
const post=(action,values={})=>campus.POST(request(action,values));
const accessPost=(action,values={})=>access.POST(request(action,['send_code','verify_code'].includes(action)?{email:visitor?.email,...values}:values));
async function photo(org){const data=new FormData();data.set('orgId',org);return campus.POST(new Request('https://campus.test/api/campuscare?op=photo',{method:'POST',headers:{'X-Campuscare-Request':'1'},body:data}));}
const row=(sql,...values)=>database.prepare(sql).get(...values);
function approve(email,changes={}){
 database.prepare('INSERT INTO student_records(id,org_id,email,name,usn,cohort_id,status,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(email,PILOT_ORG_ID,email.toLowerCase(),'Test student',changes.usn||email,'current-batch',changes.status||'active',now);
}
async function send(){const response=await accessPost('send_code');assert.equal(response.status,200);const challenge=await response.json();assert.equal('code' in challenge,false);return {...challenge,code:emails.at(-1).code};}
async function verify(challenge){return accessPost('verify_code',{challengeId:challenge.challengeId,code:challenge.code});}
async function signIn(email,id=email){
 // Model an existing pilot member to prove historical IDs and ownership survive.
 database.prepare('INSERT INTO members(id,org_id,user_id,email,name,role) VALUES(?,?,?,?,?,?) ON CONFLICT(org_id,email) DO UPDATE SET user_id=COALESCE(members.user_id,excluded.user_id)').run('existing-'+email,PILOT_ORG_ID,id,email,'Test member',email===ADMIN?'admin':'reporter');
 visitor=user(email,id);cookie='';const challenge=await send();const response=await verify(challenge);assert.equal(response.status,200);cookie=response.headers.get('set-cookie').split(';')[0];assert.equal((await post('initialise',{role:'admin'})).status,200);return cookie;
}
beforeEach(()=>{
 database?.close();database=new DatabaseSync(':memory:');for(const migration of migrations)database.exec(migration);
 now=actualNow();visitor=null;cookie='';emails=[];storedPhotos.clear();deliveryStatus=200;failSentUpdate=false;gmailTokenStatus=200;gmailScope='openid email '+SEND_SCOPE;gmailSender=ADMIN;gmailIdentityStatus=200;gmailVerified=true;gmailFailureReason='';gmailMessageId='synthetic-gmail-id';providerCalls=[];
 delete state.env.GMAIL_CLIENT_ID;delete state.env.GMAIL_CLIENT_SECRET;delete state.env.GMAIL_REFRESH_TOKEN;delete state.env.GMAIL_SENDER_EMAIL;
 state.env.OTP_MAIL_PROVIDER='resend';
 Object.assign(state.env,{BMSIT_ADMIN_EMAIL:ADMIN,RESEND_API_KEY:'synthetic-test-key',OTP_FROM_EMAIL:'CampusCare Test <otp@example.test>',OTP_HMAC_SECRET:'synthetic-test-secret-only-at-least-32-characters'});
 database.prepare('INSERT INTO organisations(id,name,type,creator,created_at) VALUES(?,?,?,?,?)').run(PILOT_ORG_ID,'BMSIT','College','test-fixture',now);
 database.prepare('INSERT INTO cohorts(id,org_id,name,admission_year,starts_at,ends_at,active) VALUES(?,?,?,?,?,?,?)').run('current-batch',PILOT_ORG_ID,'Synthetic current batch',2024,now-1000,now+86400000,1);
});
after(()=>{database.close();Date.now=actualNow;globalThis.fetch=actualFetch;delete globalThis.__campuscarePilotTest;});

test('forged platform identity, user IDs and roles cannot replace a mailbox login',async()=>{
 visitor=user(ADMIN,'forged-platform-admin');
 assert.equal((await get('op=bootstrap')).status,401);
 assert.equal((await post('initialise',{userId:'forged-platform-admin',role:'admin'})).status,401);
 approve('new@bmsit.in');visitor=user('new@bmsit.in','forged-platform-admin');
 const challenge=await send();const verified=await verify(challenge);assert.equal(verified.status,200);
 cookie=verified.headers.get('set-cookie').split(';')[0];visitor=user(ADMIN,'forged-platform-admin');
 assert.equal((await post('initialise',{role:'admin',userId:'forged-platform-admin'})).status,200);
 const boot=await (await get('op=bootstrap')).json();assert.equal(boot.user.email,'new@bmsit.in');assert.equal(boot.organisations[0].role,'reporter');
 assert.equal(row('SELECT user_id FROM otp_sessions').user_id.startsWith('campuscare:'),true);
 assert.notEqual(row('SELECT user_id FROM otp_sessions').user_id,'forged-platform-admin');
});

test('first mailbox login works with no platform identity and retains a stable ID across concurrent enrollment',async()=>{
 approve('new@bmsit.in');visitor=null;
 const response=await accessPost('send_code',{email:'NEW@BMSIT.IN',userId:'attacker',role:'admin'});assert.equal(response.status,200);
 const challenge=await response.json();assert.equal(challenge.email,'new@bmsit.in');
 const verified=await accessPost('verify_code',{email:challenge.email,challengeId:challenge.challengeId,code:emails[0].code,userId:'attacker',role:'admin'});assert.equal(verified.status,200);
 cookie=verified.headers.get('set-cookie').split(';')[0];
 for(const result of await Promise.all(Array.from({length:6},()=>post('initialise',{role:'admin'}))))assert.equal(result.status,200);
 const member=row('SELECT * FROM members WHERE email=?','new@bmsit.in');assert.match(member.user_id,/^campuscare:[a-f0-9]{64}$/);assert.equal(member.role,'reporter');
 assert.equal(row('SELECT COUNT(*) n FROM members WHERE email=?','new@bmsit.in').n,1);
 assert.equal((await (await get('op=bootstrap')).json()).user.id,member.user_id);
 now+=60_001;const again=await accessPost('send_code',{email:challenge.email});assert.equal(again.status,200);assert.equal(row('SELECT user_id FROM otp_challenges').user_id,member.user_id);
});

test('an OTP cannot authenticate a different approved email and roster revocation blocks pending verification',async()=>{
 approve('first@bmsit.in');approve('second@bmsit.in');visitor=user('first@bmsit.in');const challenge=await send();
 assert.equal((await accessPost('verify_code',{...challenge,email:'second@bmsit.in'})).status,400);
 assert.equal(row('SELECT COUNT(*) n FROM otp_sessions').n,0);
 database.prepare("UPDATE student_records SET status='suspended' WHERE email='first@bmsit.in'").run();assert.equal((await verify(challenge)).status,403);
 assert.equal(row('SELECT COUNT(*) n FROM otp_sessions').n,0);
});

test('existing complaint ownership, follows and notifications survive direct email login',async()=>{
 const email='existing@bmsit.in',oldId='historical-platform-id';approve(email);await signIn(email,oldId);syntheticFacility('allowed');
 syntheticComplaint('historical-own',{reporter:oldId});
 database.prepare('INSERT INTO followers(id,org_id,complaint_id,user_id) VALUES(?,?,?,?)').run('old-follow',PILOT_ORG_ID,'historical-own',oldId);
 database.prepare('INSERT INTO notifications(id,org_id,user_id,complaint_id,message,created_at) VALUES(?,?,?,?,?,?)').run('old-update',PILOT_ORG_ID,oldId,'historical-own','Existing update',now);
 visitor=null;const response=await get(`op=workspace&org=${PILOT_ORG_ID}`);assert.equal(response.status,200);
 const workspace=await response.json();assert.equal(workspace.tickets[0].own,true);assert.equal(workspace.tickets[0].can_view_evidence,true);
 assert.deepEqual(workspace.following,['historical-own']);assert.equal(workspace.notifications[0].id,'old-update');assert.equal(workspace.accessIdentity.id,oldId);
});

test('legacy verification cookies and sessions cannot serve as the new primary login credential',async()=>{
 approve('student@bmsit.in');await signIn('student@bmsit.in');const current=cookie;
 cookie=current.replace('__Host-campuscare-session','__Host-campuscare-verified');assert.equal((await get('op=bootstrap')).status,401);
 cookie=current;database.prepare("UPDATE otp_sessions SET challenge_id='legacy-second-factor-challenge'").run();assert.equal((await get('op=bootstrap')).status,401);
 assert.equal((await (await accessGet()).json()).verified,false);
});

test('only exact official domains match, including case normalization',()=>{
 for(const email of ['student@bmsit.in','student@bmsit.ac.in','STUDENT@BMSIT.IN'])assert.equal(isPilotEmail(email),true);
 for(const email of ['student@gmail.com','student@bmsit.in.evil.com','student@sub.bmsit.in','bmsit.in@evil.com','a@@bmsit.in','@bmsit.in','x y@bmsit.in','x@bmsit.in.','x@bmsit．in'])assert.equal(isPilotEmail(email),false,email);
});
test('anonymous and forged outside-domain headers cannot access protected APIs',async()=>{
 assert.equal((await get('op=bootstrap')).status,401);assert.equal((await accessGet()).status,200);assert.equal((await (await accessGet()).json()).verified,false);
 for(const email of ['student@gmail.com','student@bmsit.in.evil.com']){
  visitor=user(email);
  for(const response of [await get('op=bootstrap'),await get(`op=workspace&org=${PILOT_ORG_ID}`),await get(`op=photo&org=${PILOT_ORG_ID}&id=x`),await post('initialise'),await post('create_org'),await photo(PILOT_ORG_ID)])assert.equal(response.status,401);
  assert.equal((await accessPost('send_code')).status,403);
 }
 assert.equal(emails.length,0);assert.equal(row('SELECT COUNT(*) n FROM members').n,0);
});
test('official email alone and self-declared enrollment never grant student access',async()=>{
 visitor=user('unlisted@bmsit.in');
 assert.equal((await accessPost('send_code',{status:'active',cohortId:'current-batch'})).status,403);
 for(const response of [await post('initialise',{role:'admin',active:true}),await accessPost('save_student',{email:visitor.email,name:'Self',usn:'SELF',cohortId:'current-batch',status:'active'})])assert.equal(response.status,401);
 assert.equal(emails.length,0);assert.equal(row('SELECT COUNT(*) n FROM student_records').n,0);
});
test('roster status, disabled batches, future start and inclusive expiry all deny access',async()=>{
 visitor=user('student@bmsit.in');approve(visitor.email);
 for(const status of ['graduated','withdrawn','suspended']){database.prepare('UPDATE student_records SET status=?').run(status);assert.equal((await accessPost('send_code')).status,403);}
 database.prepare("UPDATE student_records SET status='active'").run();
 database.prepare('UPDATE cohorts SET active=0').run();assert.equal((await accessPost('send_code')).status,403);
 database.prepare('UPDATE cohorts SET active=1,starts_at=?').run(now+1);assert.equal((await accessPost('send_code')).status,403);
 database.prepare('UPDATE cohorts SET starts_at=?,ends_at=?').run(now-1,now);assert.equal((await accessPost('send_code')).status,403);assert.equal(emails.length,0);
});
test('eligible students still need OTP before bootstrap, reads and photo uploads',async()=>{
 visitor=user('student@bmsit.in');approve(visitor.email);
 assert.equal((await (await accessGet()).json()).verified,false);
 for(const response of [await get('op=bootstrap'),await post('initialise'),await get(`op=workspace&org=${PILOT_ORG_ID}`),await get(`op=photo&org=${PILOT_ORG_ID}&id=x`),await photo(PILOT_ORG_ID)])assert.equal(response.status,401);
 assert.equal(row('SELECT COUNT(*) n FROM members').n,0);
});
test('both domains enroll only verified approved students as reporters, idempotently',async()=>{
 for(const email of ['student@bmsit.in','student@bmsit.ac.in']){
  approve(email);await signIn(email);
  for(const response of await Promise.all([post('initialise',{role:'admin'}),post('initialise')]))assert.equal(response.status,200);
  const boot=await (await get('op=bootstrap')).json();assert.deepEqual(boot.organisations.map(org=>org.id),[PILOT_ORG_ID]);assert.equal(boot.organisations[0].role,'reporter');
  assert.equal((await get(`op=workspace&org=${PILOT_ORG_ID}`)).status,200);assert.equal((await post('save_site',{orgId:PILOT_ORG_ID})).status,403);
 }
 assert.equal(row("SELECT COUNT(*) n FROM members WHERE role='reporter'").n,2);
});
test('codes and tokens are hashed and anonymous status does not expose the login challenge',async()=>{
 visitor=user('student@bmsit.in');approve(visitor.email);const challenge=await send();assert.equal(emails[0].email,visitor.email);
 const record=row('SELECT * FROM otp_challenges');assert.match(record.code_hash,/^[a-f0-9]{64}$/);assert.notEqual(record.code_hash,challenge.code);
 const status=await (await accessGet()).json();assert.equal(status.challenge,undefined);assert.equal(status.email,undefined);assert.equal('code' in status,false);
 const response=await verify(challenge);assert.equal(response.status,200);const header=response.headers.get('set-cookie');for(const flag of ['__Host-campuscare-session=','HttpOnly','Secure','SameSite=Lax','Path=/'])assert.ok(header.includes(flag));
 cookie=header.split(';')[0];assert.notEqual(row('SELECT token_hash FROM otp_sessions').token_hash,cookie.split('=')[1]);assert.equal((await (await accessGet()).json()).verified,true);
});
test('OTP attempts stop at five, including concurrent incorrect guesses',async()=>{
 visitor=user('student@bmsit.in');approve(visitor.email);const challenge=await send();const wrong=(Number(challenge.code)+1)%1000000;
 const responses=await Promise.all(Array.from({length:12},()=>accessPost('verify_code',{challengeId:challenge.challengeId,code:String(wrong).padStart(6,'0')})));
 for(const response of responses)assert.equal(response.status,400);
 assert.equal(row('SELECT attempts FROM otp_challenges').attempts,5);assert.equal((await verify(challenge)).status,400);assert.equal(row('SELECT COUNT(*) n FROM otp_sessions').n,0);
});
test('parallel correct verifications create one session and replay is denied',async()=>{
 visitor=user('student@bmsit.in');approve(visitor.email);const challenge=await send();const responses=await Promise.all(Array.from({length:8},()=>verify(challenge)));
 assert.equal(responses.filter(response=>response.status===200).length,1);assert.equal(responses.filter(response=>response.status===400).length,7);assert.equal(row('SELECT COUNT(*) n FROM otp_sessions').n,1);assert.equal((await verify(challenge)).status,400);
});
test('expired OTP cannot create a verification session',async()=>{
 visitor=user('student@bmsit.in');approve(visitor.email);const challenge=await send();now=challenge.expiresAt;assert.equal((await verify(challenge)).status,400);assert.equal(row('SELECT COUNT(*) n FROM otp_sessions').n,0);
});
test('resending invalidates the older challenge and limits concurrent sending',async()=>{
 visitor=user('student@bmsit.in');approve(visitor.email);const responses=await Promise.all(Array.from({length:8},()=>accessPost('send_code')));
 const successful=responses.find(response=>response.status===200);assert.ok(successful);assert.equal(emails.length,1);assert.equal(responses.filter(response=>response.status===429).length,7);
 const old={...await successful.json(),code:emails[0].code};now+=60000;const latest=await send();assert.notEqual(latest.challengeId,old.challengeId);assert.equal((await verify(old)).status,400);assert.equal((await verify(latest)).status,200);
});
test('one-minute cooldown and five-code hourly send limit are enforced',async()=>{
 visitor=user('student@bmsit.in');approve(visitor.email);await send();assert.equal((await accessPost('send_code')).status,429);
 for(let index=1;index<5;index++){now+=60000;await send();}
 now+=60000;assert.equal((await accessPost('send_code')).status,429);assert.equal(emails.length,5);
 now+=3600000;assert.equal((await accessPost('send_code')).status,200);assert.equal(row('SELECT send_count FROM otp_challenges').send_count,1);
});
test('missing email configuration fails closed without generating a challenge',async()=>{
 visitor=user('student@bmsit.in');approve(visitor.email);
 for(const key of ['RESEND_API_KEY','OTP_FROM_EMAIL','OTP_HMAC_SECRET']){const value=state.env[key];delete state.env[key];assert.equal((await accessPost('send_code')).status,503);assert.equal((await (await accessGet()).json()).configured,false);state.env[key]=value;}
 assert.equal(row('SELECT COUNT(*) n FROM otp_challenges').n,0);assert.equal(emails.length,0);
});
test('email service failure leaves an unusable challenge and no verification session',async()=>{
 visitor=user('student@bmsit.in');approve(visitor.email);deliveryStatus=503;const response=await accessPost('send_code');assert.equal(response.status,503);
 const record=row('SELECT * FROM otp_challenges');assert.equal(record.delivery,'failed');assert.equal(record.code_hash,'');assert.equal((await verify({challengeId:record.challenge_id,code:emails[0].code})).status,400);assert.equal(row('SELECT COUNT(*) n FROM otp_sessions').n,0);
});
test('verified sessions are bound to email and identity, expire and are revoked on logout',async()=>{
 approve('student@bmsit.in');const saved=await signIn('student@bmsit.in','original');visitor=user(ADMIN,'forged-admin');
 const boot=await (await get('op=bootstrap')).json();assert.equal(boot.user.id,'original');assert.equal(boot.user.email,'student@bmsit.in');assert.equal(boot.organisations[0].role,'reporter');
 visitor=null;assert.equal((await get('op=bootstrap')).status,200);
 now+=8*3600000;assert.equal((await get('op=bootstrap')).status,401);now-=8*3600000;cookie=saved;
 const logout=await accessPost('logout');assert.equal(logout.status,200);assert.ok(logout.headers.get('set-cookie').includes('Max-Age=0'));assert.equal(row('SELECT COUNT(*) n FROM otp_sessions').n,0);assert.equal((await get('op=bootstrap')).status,401);
});
test('graduation, suspension and batch expiry revoke an already verified session on every protected operation',async()=>{
 approve('student@bmsit.in');await signIn('student@bmsit.in');
 for(const status of ['graduated','suspended']){database.prepare('UPDATE student_records SET status=?').run(status);for(const response of [await get('op=bootstrap'),await get(`op=workspace&org=${PILOT_ORG_ID}`),await get(`op=photo&org=${PILOT_ORG_ID}&id=x`),await photo(PILOT_ORG_ID),await post('initialise')])assert.equal(response.status,403);}
 database.prepare("UPDATE student_records SET status='active'").run();database.prepare('UPDATE cohorts SET ends_at=?').run(now);assert.equal((await get('op=bootstrap')).status,403);
});
test('deactivation cannot be bypassed by re-enrollment or by changing account email',async()=>{
 approve('student@bmsit.in');await signIn('student@bmsit.in','original');database.prepare('UPDATE members SET active=0 WHERE user_id=?').run('original');
 for(const email of ['student@bmsit.in','new@bmsit.in']){visitor=user(email,'original');for(const response of [await accessGet(),await accessPost('send_code'),await post('initialise'),await get('op=bootstrap')])assert.equal(response.status,403);}
 assert.equal(row('SELECT active FROM members WHERE user_id=?','original').active,0);
});
test('administrators can change a member role, switch a deactivated member back on, but never change themselves',async()=>{
 await signIn(ADMIN);const self=row('SELECT id FROM members WHERE email=?',ADMIN).id;
 assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name:'Second admin',email:'second@bmsit.in',role:'admin',site_scope:'*'})).status,200);
 const other=row('SELECT id FROM members WHERE email=?','second@bmsit.in').id;
 assert.equal((await post('deactivate_member',{orgId:PILOT_ORG_ID,memberId:other})).status,200);
 assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name:'Second admin',email:'second@bmsit.in',role:'reporter',site_scope:'*'})).status,409);
 assert.equal((await post('update_member',{orgId:PILOT_ORG_ID,memberId:other,role:'reporter',site_scope:'*',active:true})).status,200);
 assert.deepEqual({...row('SELECT role,active FROM members WHERE id=?',other)},{role:'reporter',active:1});
 assert.equal((await post('update_member',{orgId:PILOT_ORG_ID,memberId:other,role:'owner',site_scope:'*',active:true})).status,400);
 assert.equal((await post('update_member',{orgId:PILOT_ORG_ID,memberId:other,role:'verifier',site_scope:'unknown-site',active:true})).status,404);
 assert.equal((await post('update_member',{orgId:PILOT_ORG_ID,memberId:self,role:'reporter',site_scope:'*',active:true})).status,400);
 assert.equal(row('SELECT role FROM members WHERE id=?',self).role,'admin');
 approve('student@bmsit.in');await signIn('student@bmsit.in');
 assert.equal((await post('update_member',{orgId:PILOT_ORG_ID,memberId:other,role:'admin',site_scope:'*',active:true})).status,403);
 assert.equal(row('SELECT role FROM members WHERE id=?',other).role,'reporter');
});
test('only the main administrator appoints, changes or removes administrators, and nobody changes the main administrator',async()=>{
 await signIn(ADMIN);const mainCookie=cookie,mainId=row('SELECT id FROM members WHERE email=?',ADMIN).id;
 for(const [name,email,role] of [['Department admin','dept.admin@bmsit.in','admin'],['Other admin','other.admin@bmsit.in','admin'],['Verifier','verifier@bmsit.in','verifier']])
  assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name,email,role,site_scope:'*'})).status,200);
 const id=email=>row('SELECT id FROM members WHERE email=?',email).id,saved=email=>({...row('SELECT role,active FROM members WHERE email=?',email)});
 const mainView=await (await get(`op=workspace&org=${PILOT_ORG_ID}`)).json();
 assert.equal(mainView.member.main,true);assert.deepEqual(mainView.members.filter(m=>m.main).map(m=>m.email),[ADMIN]);
 await signIn('dept.admin@bmsit.in');
 assert.equal((await (await get(`op=workspace&org=${PILOT_ORG_ID}`)).json()).member.main,false);
 // Roles below administrator: a department administrator manages them.
 assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name:'Technician',email:'tech.two@bmsit.in',role:'technician',site_scope:'*'})).status,200);
 assert.equal((await post('update_member',{orgId:PILOT_ORG_ID,memberId:id('verifier@bmsit.in'),role:'technician',site_scope:'*',active:true})).status,200);
 assert.equal((await post('deactivate_member',{orgId:PILOT_ORG_ID,memberId:id('verifier@bmsit.in')})).status,200);
 // Administrators, and the main administrator above all, are out of their reach.
 const refused=async(response,pattern)=>{assert.equal(response.status,403);assert.match((await response.json()).error,pattern);};
 await refused(await post('invite_member',{orgId:PILOT_ORG_ID,name:'New admin',email:'new.admin@bmsit.in',role:'admin',site_scope:'*'}),/Only the main administrator/);
 await refused(await post('update_member',{orgId:PILOT_ORG_ID,memberId:id('tech.two@bmsit.in'),role:'admin',site_scope:'*',active:true}),/Only the main administrator/);
 await refused(await post('update_member',{orgId:PILOT_ORG_ID,memberId:id('other.admin@bmsit.in'),role:'reporter',site_scope:'*',active:true}),/Only the main administrator/);
 await refused(await post('deactivate_member',{orgId:PILOT_ORG_ID,memberId:id('other.admin@bmsit.in')}),/Only the main administrator/);
 await refused(await post('update_member',{orgId:PILOT_ORG_ID,memberId:mainId,role:'reporter',site_scope:'*',active:true}),/main administrator’s access/);
 await refused(await post('deactivate_member',{orgId:PILOT_ORG_ID,memberId:mainId}),/main administrator’s access/);
 assert.deepEqual([saved('other.admin@bmsit.in'),saved(ADMIN),saved('tech.two@bmsit.in'),saved('verifier@bmsit.in')],[{role:'admin',active:1},{role:'admin',active:1},{role:'technician',active:1},{role:'technician',active:0}]);
 assert.equal(row('SELECT COUNT(*) n FROM members WHERE email=?','new.admin@bmsit.in').n,0);
 // The main administrator can change other administrators, but not their own membership.
 cookie=mainCookie;visitor=user(ADMIN);
 assert.equal((await post('update_member',{orgId:PILOT_ORG_ID,memberId:id('other.admin@bmsit.in'),role:'verifier',site_scope:'*',active:true})).status,200);
 assert.equal((await post('deactivate_member',{orgId:PILOT_ORG_ID,memberId:id('dept.admin@bmsit.in')})).status,200);
 assert.equal((await post('update_member',{orgId:PILOT_ORG_ID,memberId:id('dept.admin@bmsit.in'),role:'admin',site_scope:'*',active:true})).status,200);
 assert.equal((await post('update_member',{orgId:PILOT_ORG_ID,memberId:mainId,role:'reporter',site_scope:'*',active:true})).status,400);
 assert.deepEqual([saved('other.admin@bmsit.in'),saved('dept.admin@bmsit.in'),saved(ADMIN)],[{role:'verifier',active:1},{role:'admin',active:1},{role:'admin',active:1}]);
});
test('another administrator can’t change the main administrator’s student record or end their batch, so their access stays theirs',async()=>{
 approve(ADMIN,{usn:'1BY24BS030'});
 await signIn(ADMIN);const mainCookie=cookie;
 assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name:'Department admin',email:'dept.admin@bmsit.in',role:'admin',site_scope:'*'})).status,200);
 await signIn('dept.admin@bmsit.in');
 const record={name:'Changed name',email:ADMIN,usn:'1BY24BS030',cohortId:'current-batch',status:'withdrawn'};
 for(const email of [ADMIN,ADMIN.toUpperCase()]){const refused=await accessPost('save_student',{...record,email});assert.equal(refused.status,403);assert.match((await refused.json()).error,/Only the main admin can change the main admin’s student record/);}
 assert.equal((await accessPost('save_student',{...record,email:'student@bmsit.in',usn:'1BY24BS031',status:'active'})).status,200,'other students stay theirs to manage');
 // An import that would change the main administrator's record reports that line and imports nothing; an unchanged row is fine.
 const changing=rosterRows('first@bmsit.in,First Student,1BY24BS040,,',`${ADMIN},Test student,1BY24BS030,,withdrawn`);
 const checked=await (await accessPost('import_students',{rows:changing,cohortId:'current-batch'})).json();
 assert.deepEqual(checked.problems,[{line:3,message:'Only the main admin can change the main admin’s student record. Remove this row, or ask the main admin to import it.'}]);
 assert.equal((await accessPost('import_students',{rows:changing,cohortId:'current-batch',commit:true})).status,400);
 const unchanged=rosterRows('first@bmsit.in,First Student,1BY24BS040,,',`${ADMIN},Test student,1BY24BS030,,`);
 const imported=await (await accessPost('import_students',{rows:unchanged,cohortId:'current-batch',commit:true})).json();
 assert.equal(imported.imported,true);assert.deepEqual(imported.summary,{rows:2,create:1,update:0,unchanged:1,reactivate:0});
 // Switching off or ending the main administrator's batch would end their access; changes that keep it are fine.
 const batch={id:'current-batch',name:'Synthetic current batch',admissionYear:2024,startsAt:now-1000,endsAt:now+86400000,active:true};
 for(const change of [{active:false},{endsAt:now},{startsAt:now+1000,endsAt:now+2000}]){const refused=await accessPost('save_cohort',{...batch,...change});assert.equal(refused.status,403);assert.match((await refused.json()).error,/would end the main admin’s access/);}
 assert.equal(row('SELECT active FROM cohorts WHERE id=?','current-batch').active,1);
 assert.equal((await accessPost('save_cohort',{...batch,endsAt:now+2*86400000})).status,200);
 assert.equal((await accessPost('save_cohort',{name:'2025–2029',admissionYear:2025,startsAt:now-1000,endsAt:now+1000,active:true})).status,200);
 const other=row('SELECT id FROM cohorts WHERE name=?','2025–2029').id;
 assert.equal((await accessPost('save_cohort',{id:other,name:'2025–2029',admissionYear:2025,startsAt:now-1000,endsAt:now+1000,active:false})).status,200,'other batches can be switched off');
 assert.deepEqual({...row('SELECT name,status FROM student_records WHERE email=?',ADMIN)},{name:'Test student',status:'active'});
 // The main administrator still signs in, and can change their own record.
 cookie=mainCookie;visitor=user(ADMIN);
 assert.equal((await get(`op=workspace&org=${PILOT_ORG_ID}`)).status,200);
 assert.equal((await accessPost('save_student',{...record,name:'Main admin',status:'active'})).status,200);
 assert.equal(row('SELECT name FROM student_records WHERE email=?',ADMIN).name,'Main admin');
});
test('adding a building or a room returns its id, so a room can be added and its QR code printed straight away',async()=>{
 await signIn(ADMIN);
 assert.equal((await post('save_site',{orgId:PILOT_ORG_ID,name:'Campus',latitude:13.1335,longitude:77.5672,radius:300,enabled:true})).status,200);
 const siteId=row('SELECT id FROM sites WHERE org_id=?',PILOT_ORG_ID).id;
 const saved=await post('save_building',{orgId:PILOT_ORG_ID,siteId,name:'BSN Block',latitude:13.1336,longitude:77.5671,radius:50});assert.equal(saved.status,200);
 const buildingId=row('SELECT id FROM buildings WHERE org_id=?',PILOT_ORG_ID).id;assert.equal((await saved.json()).id,buildingId);
 const renamed=await post('save_building',{orgId:PILOT_ORG_ID,siteId,id:buildingId,name:'BSN Block',latitude:13.13397,longitude:77.56806,radius:50});
 assert.equal((await renamed.json()).id,buildingId,'an edit returns the same id');assert.equal(row('SELECT COUNT(*) n FROM buildings').n,1);
 const added=await post('add_location',{orgId:PILOT_ORG_ID,buildingId,floor:'3rd floor',name:'301',private:false});assert.equal(added.status,200);
 const body=await added.json();assert.deepEqual({...row('SELECT building_id,floor,name FROM locations WHERE id=?',body.id)},{building_id:buildingId,floor:'3rd floor',name:'301'});
});
test('a reporter who is not on the student list signs in only when an administrator allows it',async()=>{
 await signIn(ADMIN);const adminCookie=cookie;
 assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name:'Listed only',email:'listed@bmsit.in',role:'reporter',site_scope:'*'})).status,200);
 assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name:'Direct reporter',email:'direct@bmsit.in',role:'reporter',site_scope:'*',direct_sign_in:true})).status,200);
 assert.deepEqual(['listed@bmsit.in','direct@bmsit.in'].map(email=>row('SELECT direct_sign_in FROM members WHERE email=?',email).direct_sign_in),[0,1]);
 const people=(await (await get(`op=workspace&org=${PILOT_ORG_ID}`)).json()).members;
 assert.equal(people.find(person=>person.email==='direct@bmsit.in').direct_sign_in,1);
 // Without that choice, a reporter who is not on the student list is still kept out, and no code is sent.
 visitor=user('listed@bmsit.in');cookie='';const refused=await accessPost('send_code');assert.equal(refused.status,403);
 assert.match((await refused.json()).error,/approved current-student list/);assert.equal(emails.some(sent=>sent.email==='listed@bmsit.in'),false);
 await signIn('direct@bmsit.in');const reporterCookie=cookie;
 assert.equal((await (await get('op=bootstrap')).json()).organisations[0].role,'reporter');
 // Switching it off in Change access also ends a session that is already open.
 cookie=adminCookie;const id=row('SELECT id FROM members WHERE email=?','direct@bmsit.in').id;
 assert.equal((await post('update_member',{orgId:PILOT_ORG_ID,memberId:id,role:'reporter',site_scope:'*',active:true,direct_sign_in:false})).status,200);
 cookie=reporterCookie;assert.equal((await get('op=bootstrap')).status,403);
});
test('Change access keeps the direct sign-in choice unless it is changed, and a staff role clears it',async()=>{
 await signIn(ADMIN);
 assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name:'Former admin',email:'former@bmsit.in',role:'admin',site_scope:'*',direct_sign_in:true})).status,200);
 const id=row('SELECT id FROM members WHERE email=?','former@bmsit.in').id,saved=()=>({...row('SELECT role,direct_sign_in FROM members WHERE id=?',id)});
 const change=(role,extra={})=>post('update_member',{orgId:PILOT_ORG_ID,memberId:id,role,site_scope:'*',active:true,...extra});
 assert.deepEqual(saved(),{role:'admin',direct_sign_in:0});
 // Leaving the choice out, as the mobile app does, keeps whatever was saved before.
 assert.equal((await change('reporter')).status,200);assert.deepEqual(saved(),{role:'reporter',direct_sign_in:0});
 assert.equal((await change('reporter',{direct_sign_in:true})).status,200);assert.deepEqual(saved(),{role:'reporter',direct_sign_in:1});
 assert.equal((await change('reporter')).status,200);assert.equal(saved().direct_sign_in,1);
 assert.equal((await change('technician')).status,200);assert.deepEqual(saved(),{role:'technician',direct_sign_in:0});
 assert.equal((await change('reporter')).status,200);assert.deepEqual(saved(),{role:'reporter',direct_sign_in:0});
 assert.equal((await change('reporter',{direct_sign_in:'yes'})).status,400);assert.equal(saved().direct_sign_in,0);
});
test('an inactive student record still keeps out a reporter the administrator let in directly',async()=>{
 await signIn(ADMIN);
 assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name:'Graduate',email:'graduate@bmsit.in',role:'reporter',site_scope:'*',direct_sign_in:true})).status,200);
 approve('graduate@bmsit.in',{status:'graduated'});
 visitor=user('graduate@bmsit.in');cookie='';const refused=await accessPost('send_code');assert.equal(refused.status,403);
 assert.match((await refused.json()).error,/Student access has ended/);assert.equal(emails.some(sent=>sent.email==='graduate@bmsit.in'),false);
});
test('only administrators can check where an email stands on the student list',async()=>{
 const check=email=>access.GET(new Request('https://campus.test/api/access?op=student_status&email='+encodeURIComponent(email)));
 assert.equal((await check('student@bmsit.in')).status,401);
 approve('student@bmsit.in');await signIn('student@bmsit.in');assert.equal((await check('student@bmsit.in')).status,403);
 await signIn(ADMIN);
 const status=async email=>(await (await check(email)).json()).status;
 assert.equal(await status('student@bmsit.in'),'active');assert.equal(await status(' STUDENT@BMSIT.IN '),'active');
 assert.equal(await status('unlisted@bmsit.in'),'none');
 database.prepare('UPDATE cohorts SET active=0').run();assert.equal(await status('student@bmsit.in'),'inactive');
 for(const email of ['outside@gmail.com','not-an-email',''])assert.equal((await check(email)).status,400);
});
test('only designated administrator can claim setup access, and must first verify OTP',async()=>{
 visitor=user(ADMIN);assert.equal((await accessPost('save_cohort',{name:'Self-approved'})).status,401);assert.equal((await post('initialise')).status,401);await signIn(ADMIN,'admin-id');assert.equal(row('SELECT role FROM members WHERE user_id=?','admin-id').role,'admin');
 assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name:'Outside',email:'outside@gmail.com',role:'admin',site_scope:'*'})).status,400);
 assert.equal((await post('save_settings',{orgId:PILOT_ORG_ID,name:'Other college',color:'#305bea',max_accuracy:50,response_hours:24,emergency_contact:'Call facilities',identifier_label:'USN'})).status,400);
});
test('approved staff need OTP and an inactive student record overrides their staff role',async()=>{
 await signIn(ADMIN);assert.equal((await post('invite_member',{orgId:PILOT_ORG_ID,name:'Test technician',email:'tech@bmsit.ac.in',role:'technician',site_scope:'*'})).status,200);
 visitor=user('tech@bmsit.ac.in');cookie='';assert.equal((await get('op=bootstrap')).status,401);await signIn(visitor.email);assert.equal((await get(`op=workspace&org=${PILOT_ORG_ID}`)).status,200);
 approve(visitor.email,{status:'graduated'});assert.equal((await accessGet()).status,403);assert.equal((await get('op=bootstrap')).status,403);
});
test('only administrators can maintain the roster; invalid parent and duplicate USNs are rejected',async()=>{
 approve('student@bmsit.in');await signIn('student@bmsit.in');assert.equal((await accessGet('students')).status,403);assert.equal((await accessPost('save_cohort',{name:'Attempt'})).status,403);
 await signIn(ADMIN);assert.equal((await accessGet('students')).status,200);
 assert.equal((await accessPost('save_cohort',{name:'2024–2028',admissionYear:2024,startsAt:now-1000,endsAt:now+1000,active:true})).status,200);
 assert.equal((await accessPost('save_cohort',{name:'Invalid',admissionYear:2024,startsAt:now,endsAt:now-1,active:true})).status,400);
 const record={name:'Approved test student',email:'approved@bmsit.in',usn:'TEST-USN',cohortId:'current-batch',status:'active'};
 assert.equal((await accessPost('save_student',{...record,cohortId:'another-tenant'})).status,400);assert.equal((await accessPost('save_student',{...record,email:'outside@gmail.com'})).status,400);assert.equal((await accessPost('save_student',record)).status,200);
 assert.equal((await accessPost('save_student',{...record,email:'second@bmsit.in'})).status,409);assert.equal((await accessPost('save_student',{...record,status:'graduated'})).status,200);assert.equal(row('SELECT status FROM student_records WHERE email=?',record.email).status,'graduated');
});
test('legacy organisations, new organisations and demos remain inaccessible with a valid OTP',async()=>{
 approve('student@bmsit.in');await signIn('student@bmsit.in');database.prepare('INSERT INTO organisations(id,name,type,creator,created_at) VALUES(?,?,?,?,?)').run('legacy','Legacy','Office',visitor.userId,0);database.prepare('INSERT INTO members(id,org_id,user_id,email,name,role) VALUES(?,?,?,?,?,?)').run('legacy-admin','legacy',visitor.userId,visitor.email,'Test member','admin');
 assert.deepEqual((await (await get('op=bootstrap')).json()).organisations.map(org=>org.id),[PILOT_ORG_ID]);
 for(const op of ['workspace','detail','photo'])assert.equal((await get(`op=${op}&org=legacy&id=x`)).status,403);assert.equal((await photo('legacy')).status,403);assert.equal((await post('read_notifications',{orgId:'legacy'})).status,403);assert.equal((await post('create_org',{name:'Other',type:'College'})).status,403);assert.equal((await post('initialise',{demo:true})).status,403);
});
test('invalid JSON and cross-origin access writes are rejected',async()=>{
 visitor=user(ADMIN);
 assert.equal((await access.POST(new Request('https://campus.test/api/access',{method:'POST',headers:{'X-Campuscare-Request':'1'},body:'null'}))).status,400);
 assert.equal((await access.POST(new Request('https://campus.test/api/access',{method:'POST',headers:{'X-Campuscare-Request':'1'},body:'broken-json'}))).status,400);
 assert.equal((await access.POST(new Request('https://campus.test/api/access',{method:'POST',headers:{'Content-Type':'application/json','X-Campuscare-Request':'1','Origin':'https://evil.test'},body:JSON.stringify({action:'send_code'})}))).status,403);assert.equal(emails.length,0);
});
test('administrators can find and suspend students beyond the first 2000 records',async()=>{
 await signIn(ADMIN);database.exec('BEGIN');
 const insert=database.prepare('INSERT INTO student_records(id,org_id,email,name,usn,cohort_id,status,updated_at) VALUES(?,?,?,?,?,?,?,?)');
 for(let index=0;index<2105;index++){const number=String(index).padStart(4,'0');insert.run('roster-'+number,PILOT_ORG_ID,'roster'+number+'@bmsit.in','Student '+number,'ROSTER-'+number,'current-batch','active',now);}
 database.exec('COMMIT');
 const first=await (await accessGet('students')).json();assert.equal(first.students.length,100);assert.equal(first.pagination.total,2105);assert.equal(first.pagination.totalPages,22);
 const last=await (await accessGet('students&page=22')).json();assert.equal(last.students.length,5);assert.equal(last.students.at(-1).email,'roster2104@bmsit.in');
 const found=await (await accessGet('students&search=ROSTER-2104')).json();assert.equal(found.pagination.total,1);const student=found.students[0];assert.equal(student.email,'roster2104@bmsit.in');
 assert.equal((await accessPost('save_student',{email:student.email,name:student.name,usn:student.usn,cohortId:student.cohort_id,status:'suspended'})).status,200);
 visitor=user(student.email);cookie='';assert.equal((await accessPost('send_code')).status,403);
});
test('student search treats wildcard and SQL syntax as literal input',async()=>{
 await signIn(ADMIN);approve('percent@bmsit.in');approve('ordinary@bmsit.in');database.prepare('UPDATE student_records SET name=? WHERE email=?').run('Student 100%_ready','percent@bmsit.in');
 const results=await (await accessGet('students&search='+encodeURIComponent('%_'))).json();assert.equal(results.pagination.total,1);assert.equal(results.students[0].email,'percent@bmsit.in');
 const injection=await (await accessGet('students&search='+encodeURIComponent("' OR 1=1 --"))).json();assert.equal(injection.pagination.total,0);
});
test('student pagination rejects invalid inputs and clamps pages after records change',async()=>{
 await signIn(ADMIN);approve('student@bmsit.in');
 for(const page of ['0','-1','1.5','bad','100001'])assert.equal((await accessGet('students&page='+page)).status,400);
 assert.equal((await accessGet('students&search='+'x'.repeat(201))).status,400);
 const results=await (await accessGet('students&page=999')).json();assert.equal(results.pagination.page,1);assert.equal(results.students.length,1);
});
const rosterRows=(...lines)=>readRoster(['email,name,usn,batch,status',...lines].join('\n')).rows;
const studentRows=()=>database.prepare('SELECT email,name,usn,cohort_id,status FROM student_records ORDER BY email').all().map(record=>({...record}));
test('administrators check a roster chunk without writing, then import it and those students can sign in',async()=>{
 await signIn(ADMIN);
 const rows=rosterRows(' First@BMSIT.in ,First  Student,1by24cs001,,','second@bmsit.ac.in,Second Student,1BY24CS002,Synthetic current batch,','third@bmsit.in,Third Student,1BY24CS003,synthetic  CURRENT batch,Active');
 const preview=await accessPost('import_students',{rows,cohortId:'current-batch'});assert.equal(preview.status,200);
 const checked=await preview.json();assert.deepEqual(checked.summary,{rows:3,create:3,update:0,unchanged:0,reactivate:0});assert.equal(checked.imported,false);assert.deepEqual(checked.problems,[]);
 assert.equal(row('SELECT COUNT(*) n FROM student_records').n,0);
 const imported=await accessPost('import_students',{rows,cohortId:'current-batch',commit:true});assert.equal(imported.status,200);assert.equal((await imported.json()).imported,true);
 assert.deepEqual(studentRows(),[
  {email:'first@bmsit.in',name:'First Student',usn:'1BY24CS001',cohort_id:'current-batch',status:'active'},
  {email:'second@bmsit.ac.in',name:'Second Student',usn:'1BY24CS002',cohort_id:'current-batch',status:'active'},
  {email:'third@bmsit.in',name:'Third Student',usn:'1BY24CS003',cohort_id:'current-batch',status:'active'},
 ]);
 const again=await (await accessPost('import_students',{rows,cohortId:'current-batch',commit:true})).json();assert.deepEqual(again.summary,{rows:3,create:0,update:0,unchanged:3,reactivate:0});
 visitor=user('second@bmsit.ac.in');cookie='';assert.equal((await accessPost('send_code')).status,200);
});
test('a roster chunk with any problem imports nothing and reports each problem by line',async()=>{
 await signIn(ADMIN);approve('taken@bmsit.in',{usn:'1BY24CS099'});
 const rows=rosterRows('good@bmsit.in,Good Student,1BY24CS010,,','outside@gmail.com,Outside,1BY24CS011,,','clash@bmsit.in,Clash,1by24cs099,,','late@bmsit.in,Late,1BY24CS012,2030-2034,','odd@bmsit.in,Odd,1BY24CS013,,enrolled');
 const checked=await (await accessPost('import_students',{rows,cohortId:'current-batch'})).json();
 assert.deepEqual(checked.problems.map(problem=>problem.line),[3,4,5,6]);assert.equal(checked.problemCount,4);assert.equal(checked.problems[1].message,'USN 1BY24CS099 already belongs to taken@bmsit.in.');
 const refused=await accessPost('import_students',{rows,cohortId:'current-batch',commit:true});assert.equal(refused.status,400);assert.match((await refused.json()).error,/Nothing was imported/);
 assert.deepEqual(studentRows().map(record=>record.email),['taken@bmsit.in']);
 const oversized=Array.from({length:ROSTER_CHUNK_ROWS+1},(_,index)=>[index+2,`s${index}@bmsit.in`,'S','1S'+index,'','']);
 for(const values of [{},{rows:[]},{rows:'email,name,usn'},{rows:[[0,'a@bmsit.in','A','1A','','']]},{rows:[[2,'a@bmsit.in','A','1A','']]},{rows:oversized},{rows:rosterRows('a@bmsit.in,A,1A,,'),cohortId:'another-tenant'}])assert.equal((await accessPost('import_students',values)).status,400);
 assert.equal(row('SELECT COUNT(*) n FROM student_records').n,1);
});
test('roster imports keep a suspended student suspended unless the file sets the status',async()=>{
 await signIn(ADMIN);approve('held@bmsit.in',{usn:'1BY24CS020',status:'suspended'});
 const plain=await (await accessPost('import_students',{rows:readRoster('email,name,usn\nheld@bmsit.in,Held Student,1BY24CS020').rows,cohortId:'current-batch',commit:true})).json();
 assert.deepEqual(plain.summary,{rows:1,create:0,update:1,unchanged:0,reactivate:0});assert.deepEqual(studentRows()[0],{email:'held@bmsit.in',name:'Held Student',usn:'1BY24CS020',cohort_id:'current-batch',status:'suspended'});
 visitor=user('held@bmsit.in');assert.equal((await accessPost('send_code')).status,403);
 const reactivated=await (await accessPost('import_students',{rows:readRoster('email,name,usn,status\nheld@bmsit.in,Held Student,1BY24CS020,active').rows,cohortId:'current-batch',commit:true})).json();
 assert.equal(reactivated.summary.reactivate,1);assert.equal((await accessPost('send_code')).status,200);
});
test('only administrators can import, and a full chunk takes a handful of database statements',async()=>{
 const rows=Array.from({length:ROSTER_CHUNK_ROWS},(_,index)=>{const number=String(index).padStart(4,'0');return [index+2,`roster${number}@bmsit.in`,`Roster Student ${number}`,`1BY24CS${number}`,'',''];});
 visitor=user(ADMIN);assert.equal((await accessPost('import_students',{rows,cohortId:'current-batch',commit:true})).status,401);
 approve('student@bmsit.in');await signIn('student@bmsit.in');assert.equal((await accessPost('import_students',{rows,cohortId:'current-batch',commit:true})).status,403);
 await signIn(ADMIN);
 const forged=await access.POST(new Request('https://campus.test/api/access',{method:'POST',headers:{'Content-Type':'application/json','X-Campuscare-Request':'1','Origin':'https://evil.test'},body:JSON.stringify({action:'import_students',rows,cohortId:'current-batch',commit:true})}));assert.equal(forged.status,403);
 assert.equal(row("SELECT COUNT(*) n FROM student_records WHERE email LIKE 'roster%'").n,0);
 // D1 limits the queries one Worker request may make; the import itself needs three.
 const prepare=state.env.DB.prepare;let statements=0;state.env.DB.prepare=sql=>{statements++;return prepare(sql);};
 try{const response=await accessPost('import_students',{rows,cohortId:'current-batch',commit:true});assert.equal(response.status,200);assert.equal((await response.json()).summary.create,ROSTER_CHUNK_ROWS);}
 finally{state.env.DB.prepare=prepare;}
 assert.ok(statements<20,`the import used ${statements} statements`);
 assert.equal(row("SELECT COUNT(*) n FROM student_records WHERE email LIKE 'roster%'").n,ROSTER_CHUNK_ROWS);
 assert.equal(row('SELECT COUNT(DISTINCT id) n FROM student_records').n,row('SELECT COUNT(*) n FROM student_records').n);
});
test('global eligibility rejection is distinct from an ordinary workflow permission error',async()=>{
 approve('student@bmsit.in');await signIn('student@bmsit.in');const forbidden=await post('save_site',{orgId:PILOT_ORG_ID});assert.equal(forbidden.status,403);assert.equal((await forbidden.json()).code,undefined);
 database.prepare("UPDATE student_records SET status='graduated'").run();const denied=await get('op=bootstrap');assert.equal(denied.status,403);assert.equal((await denied.json()).code,'ACCESS_DENIED');
 database.prepare("UPDATE student_records SET status='active'").run();cookie='';const expired=await get('op=bootstrap');assert.equal(expired.status,401);
});

function configureGmail(){Object.assign(state.env,{OTP_MAIL_PROVIDER:'gmail',GMAIL_CLIENT_ID:'synthetic-client.apps.googleusercontent.com',GMAIL_CLIENT_SECRET:'synthetic-client-secret',GMAIL_REFRESH_TOKEN:'synthetic-refresh-token',GMAIL_SENDER_EMAIL:ADMIN});}
test('Gmail sends to the eligible email entered on the public login form and completes verification',async()=>{
 configureGmail();visitor=user('student@bmsit.ac.in');approve(visitor.email);
 assert.equal((await accessPost('send_code',{email:'attacker@gmail.com'})).status,403);
 const response=await accessPost('send_code',{email:visitor.email,userId:'attacker',role:'admin'});assert.equal(response.status,200);
 const challenge=await response.json();assert.equal('code' in challenge,false);assert.equal(emails[0].email,visitor.email);
 assert.deepEqual(providerCalls,['https://oauth2.googleapis.com/token','https://openidconnect.googleapis.com/v1/userinfo','https://gmail.googleapis.com/gmail/v1/users/me/messages/send']);
 challenge.code=emails[0].code;assert.equal((await verify(challenge)).status,200);
});
test('revoked Gmail authorization invalidates the pending code without exposing provider errors',async()=>{
 configureGmail();visitor=user(ADMIN);gmailTokenStatus=400;
 const response=await accessPost('send_code');assert.equal(response.status,503);assert.doesNotMatch(await response.text(),/invalid_grant|synthetic-client-secret|synthetic-refresh-token/);
 const challenge=row('SELECT * FROM otp_challenges');assert.equal(challenge.delivery,'failed');assert.equal(challenge.code_hash,'');assert.equal(challenge.expires_at,0);assert.equal(emails.length,0);
});
test('Gmail refuses missing send permission or a different authorized sender',async()=>{
 configureGmail();visitor=user(ADMIN);gmailScope='openid email';assert.equal((await accessPost('send_code')).status,503);assert.equal(emails.length,0);
 now+=60_001;gmailScope=SEND_SCOPE;gmailSender='different@gmail.com';assert.equal((await accessPost('send_code')).status,503);assert.equal(emails.length,0);
 assert.equal(providerCalls.includes('https://gmail.googleapis.com/gmail/v1/users/me/messages/send'),false);
});
test('Gmail rejection or malformed acceptance never leaves a usable verification code',async()=>{
 configureGmail();visitor=user(ADMIN);deliveryStatus=429;assert.equal((await accessPost('send_code')).status,503);assert.equal(row('SELECT delivery FROM otp_challenges').delivery,'failed');
 now+=60_001;deliveryStatus=200;gmailMessageId='';assert.equal((await accessPost('send_code')).status,503);assert.equal(row('SELECT code_hash FROM otp_challenges').code_hash,'');
});
test('Gmail identity service failure or unverified sender prevents sending and invalidates the challenge',async()=>{
 configureGmail();visitor=user(ADMIN);gmailIdentityStatus=401;
 assert.equal((await accessPost('send_code')).status,503);assert.equal(row('SELECT code_hash FROM otp_challenges').code_hash,'');
 now+=60_001;gmailIdentityStatus=200;gmailVerified=false;
 assert.equal((await accessPost('send_code')).status,503);assert.equal(row('SELECT code_hash FROM otp_challenges').code_hash,'');
 assert.equal(providerCalls.includes('https://gmail.googleapis.com/gmail/v1/users/me/messages/send'),false);
});
test('incomplete Gmail configuration and invalid sender headers cannot fall back to another provider',async()=>{
 configureGmail();visitor=user(ADMIN);delete state.env.GMAIL_REFRESH_TOKEN;assert.equal((await accessPost('send_code')).status,503);
 state.env.GMAIL_REFRESH_TOKEN='synthetic-refresh-token';state.env.GMAIL_SENDER_EMAIL=ADMIN+'\r\nBcc: attacker@gmail.com';assert.equal((await accessPost('send_code')).status,503);
 state.env.OTP_MAIL_PROVIDER='unknown';assert.equal((await accessPost('send_code')).status,503);assert.equal(providerCalls.length,0);
});
test('email diagnostics expose only a fixed stage, HTTP status and allowlisted error category',async()=>{
 configureGmail();visitor=user(ADMIN);deliveryStatus=429;gmailFailureReason='rateLimitExceeded';
 const logs=[],original=console.error;console.error=(...values)=>logs.push(values);
 try{
  const response=await accessPost('send_code');assert.equal(response.status,503);
  assert.deepEqual(logs[0],['CampusCare email delivery failed',{stage:'send',status:429,reason:'rateLimitExceeded'}]);
  now+=60_001;gmailFailureReason='unexpected-secret-reason';await accessPost('send_code');
  assert.equal(logs[1][1].reason,'unclassified');
  assert.doesNotMatch(JSON.stringify(logs),/private-provider-body|unexpected-secret|synthetic-client-secret|synthetic-refresh-token/);
  assert.doesNotMatch(await response.text(),/rateLimitExceeded|private-provider|synthetic/);
 }finally{console.error=original;}
});
test('provider acceptance followed by a database failure invalidates the code and identifies the database stage',async()=>{
 configureGmail();visitor=user(ADMIN);failSentUpdate=true;
 const logs=[],original=console.error;console.error=(...values)=>logs.push(values);
 try{
  assert.equal((await accessPost('send_code')).status,503);assert.equal(emails.length,1);
  const failed=row('SELECT * FROM otp_challenges');assert.equal(failed.delivery,'failed');assert.equal(failed.code_hash,'');assert.equal(failed.expires_at,0);
  assert.deepEqual(logs[0],['CampusCare email delivery failed',{stage:'delivery_db',status:0,reason:'update_failed'}]);
  assert.equal((await verify({challengeId:failed.challenge_id,code:emails[0].code})).status,400);
 }finally{console.error=original;}
});

function syntheticFacility(siteId){
 database.prepare('INSERT INTO sites(id,org_id,name) VALUES(?,?,?)').run(siteId,PILOT_ORG_ID,'Synthetic site '+siteId);
 database.prepare('INSERT INTO buildings(id,org_id,site_id,name) VALUES(?,?,?,?)').run('building-'+siteId,PILOT_ORG_ID,siteId,'Synthetic building');
 database.prepare('INSERT INTO locations(id,org_id,building_id,floor,name) VALUES(?,?,?,?,?)').run('room-'+siteId,PILOT_ORG_ID,'building-'+siteId,'Ground','Synthetic room');
}
function syntheticComplaint(id,{site='allowed',reporter='another-student',visibility='private',createdAt=now,assignee=null}={}){
 database.prepare(`INSERT INTO complaints(id,org_id,site_id,location_id,reporter_id,reporter_name,ticket_no,title,description,item,category,visibility,created_at,updated_at,assignee_id)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,PILOT_ORG_ID,site,'room-'+site,reporter,'Private reporter','CC-'+id,'Synthetic fault '+id,'Private description '+id,'Synthetic fixture','Electrical',visibility,createdAt,createdAt,assignee);
}
test('older own and shared complaints remain trackable beyond 500 inaccessible recent reports',async()=>{
 const email='current@bmsit.in';approve(email);await signIn(email);syntheticFacility('allowed');syntheticFacility('outside');
 database.prepare('UPDATE members SET site_scope=? WHERE user_id=?').run('allowed',email);
 syntheticComplaint('old-own',{reporter:email,createdAt:now-1000});
 syntheticComplaint('old-shared',{visibility:'shared',createdAt:now-1000});
 syntheticComplaint('old-private',{createdAt:now-1000});
 syntheticComplaint('outside-own',{site:'outside',reporter:email});
 syntheticComplaint('outside-shared',{site:'outside',visibility:'shared'});
 for(let index=0;index<600;index++)syntheticComplaint('hidden-'+index);
 const response=await get(`op=workspace&org=${PILOT_ORG_ID}`);assert.equal(response.status,200);
 const workspace=await response.json();assert.deepEqual(workspace.tickets.map(ticket=>ticket.id),['old-shared','old-own']);
 const own=workspace.tickets.find(ticket=>ticket.own),shared=workspace.tickets.find(ticket=>!ticket.own);
 assert.equal(own.can_view_evidence,true);assert.equal(own.description,'Private description old-own');
 assert.equal(shared.can_view_evidence,false);assert.equal(shared.reporter_id,undefined);assert.equal(shared.reporter_name,'Community member');assert.doesNotMatch(shared.description,/Private description/);
});
test('staff workspace includes every accessible complaint across multiple batches with equal timestamps',async()=>{
 await signIn(ADMIN);syntheticFacility('allowed');
 for(let index=0;index<605;index++)syntheticComplaint(String(index).padStart(4,'0'),{createdAt:index<301?now-1000:now});
 const expected=Array.from({length:605},(_,index)=>String(604-index).padStart(4,'0'));
 for(const role of ['admin','verifier']){
  database.prepare('UPDATE members SET role=? WHERE user_id=?').run(role,ADMIN);
  const response=await get(`op=workspace&org=${PILOT_ORG_ID}`);assert.equal(response.status,200);
  const workspace=await response.json();assert.deepEqual(workspace.tickets.map(ticket=>ticket.id),expected);
  assert.equal(new Set(workspace.tickets.map(ticket=>ticket.id)).size,605);
  assert.equal(workspace.tickets.every(ticket=>ticket.can_view_evidence),true);
 }
});
test('technician history preserves own and assigned private issues while enforcing site and visibility scope',async()=>{
 const email='tech@bmsit.ac.in';approve(email);await signIn(email);syntheticFacility('allowed');syntheticFacility('outside');
 const technician=row('SELECT id FROM members WHERE user_id=?',email);
 database.prepare('UPDATE members SET role=?,site_scope=? WHERE id=?').run('technician','allowed',technician.id);
 syntheticComplaint('old-assigned',{assignee:technician.id,createdAt:now-1000});
 syntheticComplaint('old-own',{reporter:email,createdAt:now-1000});
 syntheticComplaint('old-shared',{visibility:'shared',createdAt:now-1000});
 syntheticComplaint('outside-assigned',{site:'outside',assignee:technician.id});
 for(let index=0;index<600;index++)syntheticComplaint('unassigned-'+index);
 const response=await get(`op=workspace&org=${PILOT_ORG_ID}`);assert.equal(response.status,200);
 const workspace=await response.json();assert.deepEqual(workspace.tickets.map(ticket=>ticket.id),['old-shared','old-own','old-assigned']);
 assert.equal(workspace.tickets.find(ticket=>ticket.id==='old-assigned').can_view_evidence,true);
 assert.equal(workspace.tickets.find(ticket=>ticket.id==='old-shared').can_view_evidence,false);
});

// Fictional coordinates and a generated 8x8 JPEG exercise the real reporting
// handlers. These fixtures do not establish GPS authenticity or campus mapping.
const reportJpeg=Buffer.from('/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABv/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AIAB6Ev/2Q==','base64');
const reportPosition=(changes={})=>({latitude:13,longitude:77,accuracy:8,timestamp:now,...changes});
function mappedFacility(){
 syntheticFacility('mapped');
 database.prepare('UPDATE sites SET latitude=13,longitude=77,radius=100,enabled=1 WHERE id=?').run('mapped');
 database.prepare('UPDATE buildings SET latitude=13,longitude=77,radius=25 WHERE id=?').run('building-mapped');
 database.prepare('INSERT INTO buildings(id,org_id,site_id,name,latitude,longitude,radius) VALUES(?,?,?,?,?,?,?)').run('distant-building',PILOT_ORG_ID,'mapped','Other building',13.0006,77,10);
 database.prepare('INSERT INTO locations(id,org_id,building_id,floor,name) VALUES(?,?,?,?,?)').run('distant-room',PILOT_ORG_ID,'distant-building','First','Other room');
 database.prepare('INSERT INTO locations(id,org_id,building_id,floor,name) VALUES(?,?,?,?,?)').run('upper-room',PILOT_ORG_ID,'building-mapped','First','Upper room');
}
async function startReport(changes={}){
 const response=await post('start_report',{orgId:PILOT_ORG_ID,siteId:'mapped',position:reportPosition(),...changes});
 assert.equal(response.status,200,await response.clone().text());return response.json();
}
async function captureReport(sessionId,{locationId='room-mapped',position=reportPosition(),bytes=reportJpeg,photoHash}={}){
 const data=new FormData();for(const [key,value] of Object.entries({orgId:PILOT_ORG_ID,sessionId,locationId,position:JSON.stringify(position)}))data.set(key,value);
 if(photoHash!==undefined)data.set('photoHash',photoHash);
 data.set('photo',new Blob([bytes],{type:'image/jpeg'}),'capture.jpg');
 return campus.POST(new Request('https://campus.test/api/campuscare?op=photo',{method:'POST',headers:{'X-Campuscare-Request':'1','Origin':'https://campus.test'},body:data}));
}
const submitReport=(sessionId,changes={})=>post('submit',{orgId:PILOT_ORG_ID,sessionId,locationId:'room-mapped',title:'Projector image is flickering',description:'The projector flickers during use and needs inspection.',item:'Projector',category:'Classroom technology',visibility:'shared',...changes});
async function reportAsStudent(){const email='reporter@bmsit.in';approve(email);await signIn(email);mappedFacility();return email;}

test('remote tracking works while disabled, outside, inaccurate and stale locations cannot start a report',async()=>{
 await reportAsStudent();assert.equal((await get(`op=workspace&org=${PILOT_ORG_ID}`)).status,200);
 for(const position of [reportPosition({latitude:14}),reportPosition({accuracy:60}),reportPosition({timestamp:now-30_001}),reportPosition({timestamp:now+10_001})]){
  assert.equal((await post('start_report',{orgId:PILOT_ORG_ID,siteId:'mapped',position})).status,422);
 }
 database.prepare('UPDATE sites SET enabled=0 WHERE id=?').run('mapped');
 assert.equal((await post('start_report',{orgId:PILOT_ORG_ID,siteId:'mapped',position:reportPosition()})).status,422);
 assert.equal(row('SELECT COUNT(*) n FROM report_sessions').n,0);
});
test('capture requires a fresh reading in the selected building and a JPEG before submission',async()=>{
 await reportAsStudent();const {sessionId}=await startReport();
 assert.equal((await submitReport(sessionId)).status,422);
 for(const options of [{position:reportPosition({latitude:14})},{position:reportPosition({timestamp:now-30_001})},{locationId:'distant-room'}])assert.equal((await captureReport(sessionId,options)).status,422);
 assert.equal((await captureReport(sessionId,{bytes:Buffer.alloc(200)})).status,400);
 assert.equal(storedPhotos.size,0);
 assert.equal((await captureReport(sessionId)).status,200);
 assert.equal((await submitReport(sessionId,{locationId:'upper-room'})).status,400);
 now+=120_001;assert.equal((await submitReport(sessionId)).status,422);
 assert.equal(row('SELECT COUNT(*) n FROM complaints').n,0);
});
test('reporting sessions are bound to the verified account, site scope and expiry',async()=>{
 const owner=await reportAsStudent(),ownerCookie=cookie,{sessionId}=await startReport();
 approve('other@bmsit.in');await signIn('other@bmsit.in');
 assert.equal((await captureReport(sessionId)).status,409);assert.equal((await submitReport(sessionId)).status,409);
 cookie=ownerCookie;visitor=user(owner);
 database.prepare('UPDATE members SET site_scope=? WHERE email=?').run('another-site',owner);
 assert.equal((await captureReport(sessionId)).status,403);
 database.prepare('UPDATE members SET site_scope=? WHERE email=?').run('*',owner);
 now+=15*60_000+1;assert.equal((await captureReport(sessionId)).status,409);assert.equal((await submitReport(sessionId)).status,409);
 assert.equal(storedPhotos.size,0);
});
test('a fresh private-area report retains geotags and audit history, with idempotent submission',async()=>{
 await reportAsStudent();database.prepare('UPDATE locations SET private=1 WHERE id=?').run('room-mapped');
 const {sessionId,candidates}=await startReport();assert.deepEqual(candidates.map(building=>building.id),['building-mapped']);
 assert.equal((await captureReport(sessionId)).status,200);
 const response=await submitReport(sessionId);assert.equal(response.status,200);const {id}=await response.json();
 assert.equal((await (await submitReport(sessionId)).json()).id,id);
 const ticket=row('SELECT * FROM complaints WHERE id=?',id);assert.equal(ticket.visibility,'private');assert.equal(ticket.verification,'pending');
 assert.equal(row('SELECT COUNT(*) n FROM complaints').n,1);assert.equal(row('SELECT COUNT(*) n FROM events').n,1);
 assert.equal(row('SELECT consumed FROM report_sessions WHERE id=?',sessionId).consumed,1);
 assert.equal((await captureReport(sessionId)).status,409);
 const detail=await (await get(`op=detail&org=${PILOT_ORG_ID}&id=${id}`)).json();
 assert.equal(detail.evidence.latitude,13);assert.equal(detail.evidence.longitude,77);assert.equal(detail.evidence.accuracy,8);
 assert.equal(detail.evidence.captured_at,now);assert.equal(detail.evidence.available,true);assert.equal('image_key' in detail.evidence,false);
});
test('photo access stays private even when a complaint summary is shared',async()=>{
 const owner=await reportAsStudent(),ownerCookie=cookie,{sessionId}=await startReport();
 assert.equal((await captureReport(sessionId)).status,200);const {id}=await (await submitReport(sessionId)).json();
 const query=`op=photo&org=${PILOT_ORG_ID}&id=${id}`;
 const ownPhoto=await get(query);assert.equal(ownPhoto.status,200);assert.deepEqual(Buffer.from(await ownPhoto.arrayBuffer()),reportJpeg);
 approve('viewer@bmsit.in');await signIn('viewer@bmsit.in');assert.equal((await get(query)).status,403);
 const shared=await (await get(`op=detail&org=${PILOT_ORG_ID}&id=${id}`)).json();assert.equal(shared.evidence,null);assert.deepEqual(shared.events,[]);assert.equal(shared.ticket.can_view_evidence,false);
 cookie=ownerCookie;visitor=user(owner);assert.equal((await get(query)).status,200);
});
test('mapped boundary changes invalidate captured evidence before submission',async()=>{
 await reportAsStudent();const {sessionId}=await startReport();assert.equal((await captureReport(sessionId)).status,200);
 database.prepare('UPDATE sites SET enabled=0 WHERE id=?').run('mapped');assert.equal((await submitReport(sessionId)).status,422);
 database.prepare('UPDATE sites SET enabled=1 WHERE id=?').run('mapped');
 database.prepare('UPDATE buildings SET latitude=14 WHERE id=?').run('building-mapped');assert.equal((await submitReport(sessionId)).status,422);
 assert.equal(row('SELECT COUNT(*) n FROM complaints').n,0);
});
test('verified reporter, admin and assigned technician complete repair and reviewed reopening with version checks',async()=>{
 const reporter=await reportAsStudent(),reporterCookie=cookie,{sessionId}=await startReport();
 assert.equal((await captureReport(sessionId)).status,200);const {id}=await (await submitReport(sessionId)).json();
 const act=(event,changes={})=>post('ticket_action',{orgId:PILOT_ORG_ID,ticketId:id,event,note:'Synthetic inspection update',version:row('SELECT version FROM complaints WHERE id=?',id).version,...changes});
 assert.equal((await act('verify')).status,403);assert.equal((await act('resolve')).status,403);
 await signIn(ADMIN);const adminCookie=cookie;assert.equal((await act('resolve')).status,403);assert.equal((await act('verify')).status,200);
 const staleVersion=row('SELECT version FROM complaints WHERE id=?',id).version-1;
 assert.equal((await act('comment',{version:staleVersion})).status,409);
 approve('worker@bmsit.in');await signIn('worker@bmsit.in');const workerCookie=cookie,worker=row('SELECT id FROM members WHERE email=?','worker@bmsit.in');
 database.prepare('UPDATE members SET role=? WHERE id=?').run('technician',worker.id);
 assert.equal((await act('start')).status,403);
 cookie=adminCookie;assert.equal((await act('assign',{assigneeId:worker.id})).status,200);
 cookie=workerCookie;for(const event of ['start','hold','start','resolve'])assert.equal((await act(event)).status,200);
 const listedRepair=async()=> (await (await get(`op=workspace&org=${PILOT_ORG_ID}`)).json()).tickets.find(t=>t.id===id);
 const resolver=row("SELECT actor FROM events WHERE complaint_id=? AND action='resolve'",id).actor;
 database.prepare('UPDATE members SET name=? WHERE id=?').run('New display name',worker.id);
 assert.equal((await listedRepair()).resolved_by,resolver);
 cookie=reporterCookie;visitor=user(reporter);assert.equal((await listedRepair()).resolved_by,null);assert.equal((await act('close')).status,200);assert.equal((await act('request_reopen')).status,200);
 assert.equal(row('SELECT status FROM complaints WHERE id=?',id).status,'closed');assert.equal((await act('approve_reopen')).status,403);
 cookie=adminCookie;assert.equal((await listedRepair()).resolved_by,resolver);assert.equal((await act('approve_reopen')).status,200);
 assert.equal((await listedRepair()).resolved_by,null);
 const ticket=row('SELECT * FROM complaints WHERE id=?',id);assert.equal(ticket.status,'assigned');assert.equal(ticket.reopen,'none');assert.equal(ticket.resolved_at,null);
 assert.equal(row('SELECT COUNT(*) n FROM complaints').n,1);assert.equal(row('SELECT COUNT(*) n FROM events WHERE complaint_id=?',id).n,10);
 assert.equal(row('SELECT COUNT(*) n FROM notifications WHERE user_id=?',reporter).n,9);
});

test('photo fingerprints are stored only when they are a well-formed 64-bit dHash',async()=>{
 await reportAsStudent();
 const first=await startReport();assert.equal((await captureReport(first.sessionId,{photoHash:'00ff00ff00ff00ff'})).status,200);
 assert.equal(row('SELECT photo_hash FROM report_sessions WHERE id=?',first.sessionId).photo_hash,'00ff00ff00ff00ff');
 const second=await startReport();assert.equal((await captureReport(second.sessionId,{photoHash:"00ff' OR 1=1 --"})).status,200);
 assert.equal(row('SELECT photo_hash FROM report_sessions WHERE id=?',second.sessionId).photo_hash,null);
});
test('insights and per-complaint analysis are limited to verifiers and administrators',async()=>{
 await reportAsStudent();const {sessionId}=await startReport();
 assert.equal((await captureReport(sessionId,{photoHash:'00ff00ff00ff00ff'})).status,200);assert.equal((await submitReport(sessionId)).status,200);
 const id=row('SELECT id FROM complaints').id;
 assert.equal((await get(`op=insights&org=${PILOT_ORG_ID}`)).status,403);
 const own=await (await get(`op=detail&org=${PILOT_ORG_ID}&id=${id}`)).json();assert.equal(own.analysis,null);
 const listed=(await (await get(`op=workspace&org=${PILOT_ORG_ID}`)).json()).tickets.find(t=>t.id===id);
 assert.equal(typeof listed.priority_score,'number');assert.ok(['Critical','High','Medium','Low'].includes(listed.priority_band));
 assert.equal('factors' in listed,false);assert.equal('photoHash' in listed,false);
 await signIn(ADMIN);
 const insights=await (await get(`op=insights&org=${PILOT_ORG_ID}`)).json();
 assert.ok(insights.tickets.some(t=>t.id===id));assert.ok(Array.isArray(insights.hotspots));assert.ok(Array.isArray(insights.assignments.suggestions));
 const detail=await (await get(`op=detail&org=${PILOT_ORG_ID}&id=${id}`)).json();
 assert.equal(detail.analysis.photoHash,'00ff00ff00ff00ff');assert.equal(typeof detail.analysis.priority.score,'number');assert.ok(detail.analysis.priority.factors.length>0);
});

test('administrators add and rename empty floors and edit facilities without changing their QR ID',async()=>{
 await signIn(ADMIN);
 mappedFacility();
 const orgId=PILOT_ORG_ID,buildingId='building-mapped';
 assert.equal((await post('save_building',{orgId,siteId:'mapped',name:'Lab Block',latitude:null,longitude:null,radius:35})).status,200);
 assert.equal((await post('save_floor',{orgId,buildingId,name:'Sixth floor'})).status,200);
 let workspace=await (await get(`op=workspace&org=${orgId}`)).json();
 const floor=workspace.floors.find(f=>f.name==='6th floor');
 assert.ok(floor);
 assert.equal(workspace.locations.some(l=>l.floor===floor.name),false);
 assert.equal((await post('save_floor',{orgId,buildingId,name:'sixth floor'})).status,409);

 const facility={orgId,buildingId,floorId:floor.id,name:'West water purifier',kind:'water_purifier',private:false};
 assert.equal((await post('save_location',facility)).status,200);
 const id=row('SELECT id FROM locations WHERE name=?',facility.name).id;
 assert.equal((await post('save_floor',{orgId,buildingId,id:floor.id,name:'Terrace'})).status,200);
 assert.equal((await post('save_location',{...facility,id,name:'East water purifier'})).status,200);
 workspace=await (await get(`op=workspace&org=${orgId}`)).json();
 assert.deepEqual(workspace.locations.find(l=>l.id===id),{
  id,org_id:orgId,building_id:buildingId,floor:'Terrace',name:'East water purifier',private:0,kind:'water_purifier',faculty_only:0,
 });
 assert.equal((await post('add_location',{orgId,buildingId,floor:'Ground',name:'Front lift 1',private:false})).status,200);
 assert.ok(row('SELECT id FROM floors WHERE building_id=? AND name=?',buildingId,'Ground floor'));
});

test('faculty-only facilities enforce approved membership on listings, capture, submit and complaint access',async()=>{
 await signIn(ADMIN);
 const adminCookie=cookie;
 mappedFacility();
 const orgId=PILOT_ORG_ID,buildingId='building-mapped',facultyEmail='faculty@bmsit.in';
 assert.equal((await post('save_floor',{orgId,buildingId,name:'Ground floor'})).status,200);
 const floorId=row('SELECT id FROM floors WHERE building_id=?',buildingId).id;
 assert.equal((await post('save_location',{orgId,buildingId,floorId,id:'room-mapped',name:'Faculty room',kind:'faculty_room',private:false,faculty_only:true})).status,200);
 assert.equal((await post('invite_member',{orgId,name:'Test faculty',email:facultyEmail,role:'reporter',site_scope:'*',faculty:true})).status,200);

 const student='student-only@bmsit.in';
 approve(student);
 const studentCookie=await signIn(student);
 let workspace=await (await get(`op=workspace&org=${orgId}`)).json();
 assert.equal(workspace.locations.some(l=>l.id==='room-mapped'),false);
 const studentSession=(await startReport()).sessionId;
 assert.equal((await captureReport(studentSession)).status,404);

 const facultyCookie=await signIn(facultyEmail);
 workspace=await (await get(`op=workspace&org=${orgId}`)).json();
 assert.equal(workspace.locations.some(l=>l.id==='room-mapped'),true);
 const facultySession=(await startReport()).sessionId;
 assert.equal((await captureReport(facultySession)).status,200);
 const submitted=await submitReport(facultySession);
 assert.equal(submitted.status,200);
 const {id}=await submitted.json();
 assert.equal(row('SELECT visibility FROM complaints WHERE id=?',id).visibility,'private');
 const detail=`op=detail&org=${orgId}&id=${id}`;
 cookie=studentCookie;
 assert.equal((await get(detail)).status,404);
 assert.equal((await get(`op=photo&org=${orgId}&id=${id}`)).status,404);
 cookie=adminCookie;
 assert.equal((await get(detail)).status,200);
 cookie=facultyCookie;
 const pending=(await startReport()).sessionId;
 assert.equal((await captureReport(pending)).status,200);
 approve(facultyEmail); // Keep ordinary reporter access after faculty approval is revoked.
 const memberId=row('SELECT id FROM members WHERE email=?',facultyEmail).id;
 cookie=adminCookie;
 assert.equal((await post('update_member',{orgId,memberId,role:'reporter',site_scope:'*',active:true,faculty:false})).status,200);
 cookie=facultyCookie;
 assert.equal((await submitReport(pending)).status,404);
 assert.equal((await get(detail)).status,404);
});

test('room creation rejects concurrent duplicates and keeps existing QR IDs',async()=>{
 await signIn(ADMIN);
 mappedFacility();
 const orgId=PILOT_ORG_ID,buildingId='building-mapped';
 const inputs={orgId,buildingId,floor:'Ground floor',private:false};
 const results=await Promise.all([
  post('add_location',{...inputs,name:'Front lift 1'}),
  post('add_location',{...inputs,floor:'GROUND FLOOR',name:' FRONT  LIFT 1 '}),
 ]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const {id}=await results.find(r=>r.ok).json();
 assert.equal(row("SELECT count(*) n FROM locations WHERE building_id=? AND name LIKE 'front lift 1'",buildingId).n,1);
 const newFloor=await post('save_floor',{orgId,buildingId,name:'6th floor'});
 const {id:floorId}=await newFloor.json();
 const second=await post('save_location',{...inputs,floorId,name:'Front lift 1',kind:'lift'});
 assert.equal(second.status,200);
 const edit=await post('save_location',{...inputs,id,floorId,name:'Front lift 1',kind:'lift'});
 assert.equal(edit.status,409);
 assert.equal(row('SELECT floor FROM locations WHERE id=?',id).floor,'Ground floor');
});

test('the facility migration registers existing floors without replacing rooms or QR IDs',()=>{
 const legacy=new DatabaseSync(':memory:');
 try{
  for(const migration of migrations.slice(0,4))legacy.exec(migration);
  legacy.prepare('INSERT INTO organisations(id,name,type,creator,created_at) VALUES(?,?,?,?,?)').run(PILOT_ORG_ID,'BMSIT','College','fixture',now);
  legacy.prepare('INSERT INTO sites(id,org_id,name) VALUES(?,?,?)').run('campus',PILOT_ORG_ID,'Campus');
  legacy.prepare('INSERT INTO buildings(id,org_id,site_id,name) VALUES(?,?,?,?)').run('bsn',PILOT_ORG_ID,'campus','BSN');
  const room=legacy.prepare('INSERT INTO locations(id,org_id,building_id,floor,name) VALUES(?,?,?,?,?)');
  room.run('room-g01',PILOT_ORG_ID,'bsn','Ground floor','G01');
  room.run('room-g02',PILOT_ORG_ID,'bsn','Ground floor','G02');
  room.run('room-101',PILOT_ORG_ID,'bsn','First floor','101');
  room.run('room-102',PILOT_ORG_ID,'bsn','1st floor','102');
  room.run('legacy-classrooms',PILOT_ORG_ID,'bsn','First floor','Classrooms and labs');
  room.run('legacy-corridor',PILOT_ORG_ID,'bsn','First floor','Corridor and stairs');
  room.run('legacy-washrooms',PILOT_ORG_ID,'bsn','First floor','Washrooms');
  room.run('real-washrooms',PILOT_ORG_ID,'bsn','Ground floor','Washrooms');
  room.run('room-601',PILOT_ORG_ID,'bsn','6th floor','601');
  for(const migration of migrations.slice(4))legacy.exec(migration);
  assert.deepEqual(legacy.prepare('SELECT name FROM floors ORDER BY name').all().map(row=>row.name),['1st floor','6th floor','Ground floor']);
  assert.deepEqual(legacy.prepare('SELECT id FROM locations WHERE archived=0 ORDER BY id').all().map(row=>row.id),['real-washrooms','room-101','room-102','room-601','room-g01','room-g02']);
  assert.deepEqual(legacy.prepare('SELECT id FROM locations WHERE archived=1 ORDER BY id').all().map(row=>row.id),['legacy-classrooms','legacy-corridor','legacy-washrooms']);
  assert.equal(legacy.prepare("SELECT floor FROM locations WHERE id='room-101'").get().floor,'1st floor');
  assert.equal(legacy.prepare("SELECT footprint_key FROM buildings WHERE id='bsn'").get().footprint_key,'bsn');
 }finally{
  legacy.close();
 }
});

test('a room QR requires a fresh fix inside the building without a campus boundary or floor check',async()=>{
 await reportAsStudent();
 const startQr=position=>post('start_report',{orgId:PILOT_ORG_ID,qrLocationId:'upper-room',position});
 // About 36 m from the centre, outside the 25 m building but inside the 100 m campus.
 const elsewhere=reportPosition({latitude:13.00032,accuracy:25});
 const rejected=await startQr(elsewhere);
 assert.equal(rejected.status,422);
 assert.match((await rejected.json()).error,/outside .*Go inside the building/);
 assert.equal((await startQr(reportPosition({timestamp:now-30_001}))).status,422);
 assert.equal((await startQr(reportPosition({accuracy:60}))).status,422);
 assert.equal(row('SELECT COUNT(*) n FROM report_sessions').n,0);

 // The point is inside the building, even though the accuracy circle extends beyond it.
 // QR reporting uses the building independently of the mapped site circle.
 const inside=reportPosition({latitude:13.00018,accuracy:25});
 database.prepare('UPDATE sites SET radius=15 WHERE id=?').run('mapped');
 const opened=await startQr(inside);
 assert.equal(opened.status,200);
 const {sessionId}=await opened.json();
 assert.equal(row('SELECT qr_location_id FROM report_sessions WHERE id=?',sessionId).qr_location_id,'upper-room');
 assert.equal((await captureReport(sessionId,{locationId:'room-mapped',position:inside})).status,400);
 assert.equal((await captureReport(sessionId,{locationId:'upper-room',position:elsewhere})).status,422);
 assert.equal(storedPhotos.size,0);
 assert.equal((await captureReport(sessionId,{locationId:'upper-room',position:inside})).status,200);
 assert.equal((await submitReport(sessionId)).status,400);

 const submitted=await submitReport(sessionId,{locationId:'upper-room'});
 assert.equal(submitted.status,200);
 const {id}=await submitted.json();
 assert.equal(row('SELECT location_id FROM complaints WHERE id=?',id).location_id,'upper-room');
});

test('manual selection cannot use an overlapping accuracy circle to report from outside a building',async()=>{
 await reportAsStudent();
 const {sessionId}=await startReport();
 const outside=reportPosition({latitude:13.00032,accuracy:25});
 assert.equal((await captureReport(sessionId,{position:outside})).status,422);
 assert.equal(storedPhotos.size,0);
});

test('a QR report still needs building mapping, reporting enabled, and access to the room',async()=>{
 await reportAsStudent();
 const startQr=()=>post('start_report',{orgId:PILOT_ORG_ID,qrLocationId:'room-mapped',position:reportPosition()});
 database.prepare('UPDATE buildings SET latitude=NULL,longitude=NULL WHERE id=?').run('building-mapped');
 assert.equal((await startQr()).status,422);
 database.prepare('UPDATE buildings SET latitude=13,longitude=77 WHERE id=?').run('building-mapped');
 database.prepare('UPDATE sites SET enabled=0 WHERE id=?').run('mapped');
 assert.equal((await startQr()).status,422);
 database.prepare('UPDATE sites SET enabled=1 WHERE id=?').run('mapped');
 database.prepare('UPDATE locations SET faculty_only=1 WHERE id=?').run('room-mapped');
 assert.equal((await startQr()).status,404);
 database.prepare('UPDATE locations SET faculty_only=0 WHERE id=?').run('room-mapped');
 const opened=await startQr();
 assert.equal(opened.status,200);
 const {sessionId}=await opened.json();
 assert.equal((await captureReport(sessionId)).status,200);
 database.prepare('UPDATE buildings SET latitude=14 WHERE id=?').run('building-mapped');
 assert.equal((await submitReport(sessionId)).status,422);
});

test('named BMSIT preset creates a mapped block and QR reports use the saved outline',async()=>{
 await signIn(ADMIN);
 mappedFacility();
 const orgId=PILOT_ORG_ID,siteId='mapped';
 const created=await post('save_building',{orgId,siteId,name:'BSN Block',latitude:null,longitude:null,radius:35});
 assert.equal(created.status,200);
 const {id:buildingId}=await created.json();
 assert.equal(row('SELECT footprint_key FROM buildings WHERE id=?',buildingId).footprint_key,'bsn');
 const ground=row('SELECT id FROM floors WHERE building_id=? AND name=?',buildingId,'Ground floor');
 assert.ok(ground);
 const room=await post('save_location',{orgId,buildingId,floorId:ground.id,name:'CR303',private:false,kind:'classroom'});
 assert.equal(room.status,200);
 const {id:locationId}=await room.json();
 const student='map-test@bmsit.in';
 approve(student);
 await signIn(student);
 const start=position=>post('start_report',{orgId,qrLocationId:locationId,position:reportPosition(position)});
 // West of the BSN outline yet close enough to fit its old 50 m circle.
 const outside={latitude:13.13399,longitude:77.56773,accuracy:25};
 assert.equal((await start(outside)).status,422);
 const inside={latitude:13.13399,longitude:77.56804,accuracy:25};
 const opened=await start(inside);
 assert.equal(opened.status,200);
 const {sessionId}=await opened.json();
 assert.equal((await captureReport(sessionId,{locationId,position:reportPosition(outside)})).status,422);
 assert.equal((await captureReport(sessionId,{locationId,position:reportPosition(inside)})).status,200);
 assert.equal((await submitReport(sessionId,{locationId})).status,200);
});

test('hostel outlines require a letter assignment and cannot be shared by two blocks',async()=>{
 await signIn(ADMIN);
 mappedFacility();
 const setup={orgId:PILOT_ORG_ID,siteId:'mapped',latitude:null,longitude:null,radius:35};
 const a=await post('save_building',{...setup,name:'Boys’ Hostel A Block'});
 assert.equal(a.status,200);
 const {id}=await a.json();
 assert.equal(row('SELECT footprint_key FROM buildings WHERE id=?',id).footprint_key,null);
 assert.equal((await post('save_building',{...setup,id,name:'Boys’ Hostel A Block',footprintKey:'hostel-north'})).status,200);
 const b=await post('save_building',{...setup,name:'Boys’ Hostel B Block',footprintKey:'hostel-north'});
 assert.equal(b.status,409);
 const c=await post('save_building',{...setup,name:'Boys’ Hostel C Block',footprintKey:'hostel-west'});
 assert.equal(c.status,200);
 const {id:cId}=await c.json();
 assert.equal(row('SELECT count(*) n FROM floors WHERE building_id=?',cId).n,5);
 assert.equal((await post('save_building',{...setup,name:'Unrelated building',footprintKey:'hostel-southeast'})).status,400);
});

test('a faculty washroom is private and does not allow student QR reporting',async()=>{
 await signIn(ADMIN);
 mappedFacility();
 const orgId=PILOT_ORG_ID,buildingId='building-mapped';
 const created=await post('save_location',{orgId,buildingId,floor:'Ground floor',name:'Faculty washroom',kind:'faculty_washroom',private:false});
 assert.equal(created.status,200);
 const {id}=await created.json();
 assert.deepEqual({...row('SELECT faculty_only,private FROM locations WHERE id=?',id)},{faculty_only:1,private:1});
 const student='washroom-test@bmsit.in';
 approve(student);
 await signIn(student);
 assert.equal((await post('start_report',{orgId,qrLocationId:id,position:reportPosition()})).status,404);
});

test('retired facilities stay in complaint history but cannot be used for new reports',async()=>{
 await reportAsStudent();
 const opened=await startReport();
 assert.equal((await captureReport(opened.sessionId)).status,200);
 const submitted=await submitReport(opened.sessionId);
 assert.equal(submitted.status,200);
 const {id}=await submitted.json();
 const pending=await startReport();
 assert.equal((await captureReport(pending.sessionId)).status,200);
 database.prepare("UPDATE locations SET archived=1 WHERE id='room-mapped'").run();
 const workspace=await (await get(`op=workspace&org=${PILOT_ORG_ID}`)).json();
 assert.equal(workspace.locations.some(location=>location.id==='room-mapped'),false);
 assert.equal(workspace.tickets.some(ticket=>ticket.id===id),true);
 assert.equal((await post('start_report',{orgId:PILOT_ORG_ID,qrLocationId:'room-mapped',position:reportPosition()})).status,410);
 assert.equal((await submitReport(pending.sessionId)).status,410);
});

test('only the main administrator can remove a request from the workspace and its evidence routes',async()=>{
 const email=await reportAsStudent();
 const reporterCookie=cookie;
 const opened=await startReport();
 assert.equal((await captureReport(opened.sessionId)).status,200);
 const submitted=await submitReport(opened.sessionId);
 assert.equal(submitted.status,200);
 const {id}=await submitted.json();
 const orgId=PILOT_ORG_ID;
 const request={orgId,ticketId:id,version:1};
 assert.equal((await post('delete_ticket',request)).status,403);
 await signIn(ADMIN);
 const adminCookie=cookie;
 assert.equal((await post('invite_member',{orgId,name:'Other admin',email:'other.admin@bmsit.in',role:'admin',site_scope:'*'})).status,200);
 await signIn('other.admin@bmsit.in');
 assert.equal((await post('delete_ticket',request)).status,403);
 cookie=adminCookie;visitor=user(ADMIN);
 assert.equal((await post('delete_ticket',{...request,version:2})).status,409);
 assert.equal((await post('delete_ticket',request)).status,200);
 assert.equal(row("SELECT COUNT(*) n FROM events WHERE complaint_id=? AND action='delete'",id).n,1);
 assert.ok(row('SELECT deleted_at FROM complaints WHERE id=?',id).deleted_at);
 const workspace=await (await get(`op=workspace&org=${orgId}`)).json();
 assert.equal(workspace.tickets.some(ticket=>ticket.id===id),false);
 assert.equal((await get(`op=detail&org=${orgId}&id=${id}`)).status,404);
 assert.equal((await get(`op=photo&org=${orgId}&id=${id}`)).status,404);
 cookie=reporterCookie;visitor=user(email);
 assert.equal((await get(`op=detail&org=${orgId}&id=${id}`)).status,404);
});

test('Silver Jubilee is added to Main campus with five visible floors and its own reporting outline',async()=>{
 const orgId=PILOT_ORG_ID;
 await signIn(ADMIN);
 database.prepare("INSERT INTO sites(id,org_id,name,latitude,longitude,radius,enabled) VALUES ('main',?,'Main campus',13.13454,77.56772,260,1)").run(orgId);
 database.prepare("INSERT INTO sites(id,org_id,name) VALUES ('other',?,'Other site')").run(orgId);
 database.exec(migrations.at(-1));
 database.exec(migrations.at(-1));
 assert.equal(row("SELECT count(*) AS n FROM buildings WHERE footprint_key='sjb'").n,1);
 const building=row("SELECT * FROM buildings WHERE footprint_key='sjb'");
 assert.equal(building.site_id,'main');
 assert.equal(building.name,'Silver Jubilee Block');
 const ground=row("SELECT id FROM floors WHERE building_id=? AND name='Ground floor'",building.id);
 const added=await post('save_location',{orgId,buildingId:building.id,floorId:ground.id,name:'Jubilee water purifier',kind:'water_purifier',private:false});
 assert.equal(added.status,200);
 const {id:qrLocationId}=await added.json();
 const student='jubilee@bmsit.in';
 approve(student);await signIn(student);
 const workspace=await (await get(`op=workspace&org=${orgId}`)).json();
 assert.ok(workspace.buildings.some(entry=>entry.id===building.id));
 assert.deepEqual(workspace.floors.filter(floor=>floor.building_id===building.id).map(floor=>floor.name).sort(),
  ['1st floor','2nd floor','3rd floor','4th floor','Ground floor']);
 const startAt=(latitude,longitude)=>post('start_report',{orgId,qrLocationId,position:reportPosition({latitude,longitude})});
 assert.equal((await startAt(13.13338,77.56708)).status,200);
 assert.equal((await startAt(13.1334,77.56733)).status,422);
});

test('an existing Silver Jubilee alias keeps its building, floor, and facility IDs',()=>{
 const orgId=PILOT_ORG_ID;
 database.prepare("INSERT INTO sites(id,org_id,name) VALUES ('main',?,'Main campus')").run(orgId);
 database.prepare("INSERT INTO buildings(id,org_id,site_id,name) VALUES ('existing-sjb',?,'main','SJB Block')").run(orgId);
 database.exec("INSERT INTO floors (id,building_id,name) VALUES ('existing-floor','existing-sjb','Ground floor'),('terrace','existing-sjb','Terrace')");
 database.prepare("INSERT INTO locations (id,org_id,building_id,floor,name) VALUES ('existing-facility',?,'existing-sjb','Ground floor','Entrance lift')").run(orgId);
 database.exec(migrations.at(-1));
 assert.equal(row("SELECT id FROM buildings WHERE name='Silver Jubilee Block'").id,'existing-sjb');
 assert.equal(row("SELECT COUNT(*) n FROM buildings WHERE site_id='main'").n,1);
 assert.equal(row("SELECT COUNT(*) n FROM floors WHERE building_id='existing-sjb'").n,6);
 assert.equal(row("SELECT id FROM floors WHERE building_id='existing-sjb' AND name='Ground floor'").id,'existing-floor');
 assert.equal(row("SELECT building_id FROM locations WHERE id='existing-facility'").building_id,'existing-sjb');
});
