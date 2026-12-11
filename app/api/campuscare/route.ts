import {z} from 'zod';
import {all,one,stmt,db,bucket,uid,identity,membership,initialisePilot,admin,adminHierarchy,isMainAdmin,siteAccess,ticketAccess,mutateRequest,safeError,HttpError,insert} from '@/lib/server';
import {categories,checkPosition,checkBuildingPosition,buildingCandidates,withinScope,transition} from '@/lib/domain';
import {PILOT_ORG_ID,PILOT_ORG_NAME,PILOT_DOMAINS,PILOT_ACCESS_MESSAGE,isPilotEmail,normaliseEmail} from '@/lib/pilot';
import {campusBuildingNamed,mappedBoundary} from '@/lib/campus';
import {HOSTEL_OUTLINE_KEYS} from '@/lib/footprints';
import {facilityKinds,isFacultyFacility,normalizeFloorName} from '@/lib/facilities';
import {visibleComplaints} from '@/lib/complaints';
import {isPhotoHash} from '@/lib/algorithms';
import {analyseWorkspace,ticketInsight,workspaceInsights} from '@/lib/insights';
import type {CampusUser} from '@/lib/account';
import type {Building,Complaint,DetailEvent,Floor,Location,Member,Notification,Organisation,Site} from '@/lib/models';
import type {Position} from '@/lib/domain';
type ReportLocation=Location&{archived:number;site_id:string;building:string;footprint_key:string|null;latitude:number|null;longitude:number|null;radius:number};
type ReportSessionRow={id:string;site_id:string;consumed:number;expires_at:number;image_key:string|null;location_id:string|null;qr_location_id:string|null;latitude:number|null;longitude:number|null;accuracy:number|null;captured_at:number|null;received_at:number|null};
type EvidenceRow={latitude:number|null;longitude:number|null;accuracy:number|null;captured_at:number|null;received_at:number|null;image_key?:string|null;available?:boolean};
export const dynamic='force-dynamic';
const text=z.string().trim().min(1).max(200),id=text,position=z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),accuracy:z.number().positive(),timestamp:z.number()});
const json=(value:unknown)=>Response.json(value,{headers:{'Cache-Control':'no-store'}});
function parse<S extends z.ZodTypeAny>(schema:S,value:unknown):z.output<S>{const result=schema.safeParse(value);if(!result.success)throw new HttpError(400,result.error.issues.map(issue=>issue.path.join('.')+': '+issue.message).join('; '));return result.data;}
async function siteFor(orgId:string,siteId:string,member:Member){siteAccess(member,siteId);const site=await one<Site>('SELECT * FROM sites WHERE id=? AND org_id=?',siteId,orgId);if(!site)throw new HttpError(404,'Site not found.');return site;}
async function locationFor(orgId:string,locationId:string,siteId?:string){
 const location=await one<ReportLocation>('SELECT l.*,b.site_id,b.latitude,b.longitude,b.radius,b.footprint_key,b.name building FROM locations l JOIN buildings b ON b.id=l.building_id AND b.org_id=l.org_id WHERE l.id=? AND l.org_id=?',locationId,orgId);
 if(!location||siteId&&location.site_id!==siteId)throw new HttpError(400,'Select a valid room or area within this site.');
 if(location.archived)throw new HttpError(410,'This facility has been retired. Scan the QR code for its replacement or select an active facility.');
 return location;
}
async function reportAccuracy(orgId:string){
 const org=await one<Pick<Organisation,'max_accuracy'>>('SELECT max_accuracy FROM organisations WHERE id=?',orgId);
 if(!org)throw new HttpError(404,'Organisation not found.');
 return org.max_accuracy;
}
async function checkSite(orgId:string,member:Member,siteId:string,p:Position){
 const site=await siteFor(orgId,siteId,member),maxAccuracy=await reportAccuracy(orgId);
 try{checkPosition(p,site,maxAccuracy);}catch(e){throw new HttpError(422,(e as Error).message);}
 const buildings=await all<Building>('SELECT * FROM buildings WHERE org_id=? AND site_id=?',orgId,siteId);
 return buildingCandidates(p,buildings);
}
function requireLocationAccess(location:ReportLocation,member:Member){
 if(location.faculty_only&&!member.faculty)throw new HttpError(404,'Location unavailable.');
}
function requireQrRoom(session:ReportSessionRow,locationId:string){
 if(session.qr_location_id&&session.qr_location_id!==locationId)throw new HttpError(400,'This report is linked to the room on the scanned QR code.');
}
function checkReportBuilding(p:Position,site:Site,location:ReportLocation,maxAccuracy:number,fromQr:boolean,now=Date.now()){
 if(!site.enabled)throw new HttpError(422,'Reporting is disabled at this site.');
 try{
  if(!fromQr)checkPosition(p,site,maxAccuracy,now);
  checkBuildingPosition(p,location,location.building,maxAccuracy,now);
 }catch(e){throw new HttpError(422,(e as Error).message);}
}
/** The sites, buildings and complaints this member may see, authorised before reading. */
async function scoped(orgId:string,member:Member,user:CampusUser){
 const sites=(await all<Site>('SELECT * FROM sites WHERE org_id=?',orgId)).filter(s=>withinScope(member,s.id));const siteIds=new Set(sites.map(s=>s.id));
 const buildings=(await all<Building>('SELECT * FROM buildings WHERE org_id=?',orgId)).filter(b=>siteIds.has(b.site_id));
 const rows=await visibleComplaints(orgId,{userId:user.userId,role:member.role,memberId:member.id,faculty:member.faculty,siteIds:[...siteIds]});
 const org=await one<Pick<Organisation,'response_hours'>>('SELECT response_hours FROM organisations WHERE id=?',orgId);
 return {sites,buildings,rows,org:org||{response_hours:24}};
}
const reviewer=(m:Member)=>['admin','verifier'].includes(m.role);
function redact(t:Complaint,user:CampusUser,m:Member){const full=t.reporter_id===user.userId||['admin','verifier'].includes(m.role)||(m.role==='technician'&&t.assignee_id===m.id);return {...t,reporter_name:full?t.reporter_name:'Community member',reporter_id:full?t.reporter_id:undefined,description:full?t.description:'Shared facility issue. Detailed evidence is available to the reporter and authorised staff.',can_view_evidence:full,own:t.reporter_id===user.userId};}
export async function GET(request:Request){try{
 const url=new URL(request.url),op=url.searchParams.get('op')||'bootstrap';const user=await identity();
 if(op==='bootstrap'){
  const known=await one<{active:number;user_id:string|null}>('SELECT active,user_id FROM members WHERE org_id=? AND email=?',PILOT_ORG_ID,user.email.trim().toLowerCase());
  if(known&&(!known.active||known.user_id&&known.user_id!==user.userId))throw new HttpError(403,'Your BMSIT membership is unavailable or has been deactivated. Contact the BMSIT administrator.');
  const organisations=await all('SELECT o.*,m.id member_id,m.role,m.site_scope FROM organisations o JOIN members m ON m.org_id=o.id WHERE o.id=? AND m.user_id=? AND m.email=? AND m.active=1',PILOT_ORG_ID,user.userId,user.email.trim().toLowerCase());
  return json({user:{id:user.userId,name:user.fullName||user.displayName,email:user.email},organisations,pilot:{organisationId:PILOT_ORG_ID,domains:PILOT_DOMAINS}});
 }
 const orgId=url.searchParams.get('org')||'',{member}=await membership(orgId);
 if(op==='workspace'){
  const {sites,buildings,rows,org}=await scoped(orgId,member,user);const buildingIds=new Set(buildings.map(b=>b.id));
  const activeLocations=(await all<Location>('SELECT id,org_id,building_id,floor,name,private,kind,faculty_only FROM locations WHERE org_id=? AND archived=0',orgId)).filter(l=>buildingIds.has(l.building_id));
  const locations=activeLocations.filter(l=>member.role==='admin'||member.faculty||!l.faculty_only);
  const floorKey=(buildingId:string,name:string)=>JSON.stringify([buildingId,name]);
  const occupiedFloors=new Set(activeLocations.map(l=>floorKey(l.building_id,l.floor)));
  const visibleFloors=new Set(locations.map(l=>floorKey(l.building_id,l.floor)));
  const floors=(await all<Floor>('SELECT f.* FROM floors f JOIN buildings b ON b.id=f.building_id WHERE b.org_id=?',orgId))
   .filter(f=>{const key=floorKey(f.building_id,f.name);return buildingIds.has(f.building_id)&&(visibleFloors.has(key)||!occupiedFloors.has(key));});
  const visibleTicketIds=new Set(rows.map(t=>t.id));
  // Scores use the full record; only the score, its band and photo availability leave the server here.
  const analysis=await analyseWorkspace(orgId,org,rows,buildings,[]);
  const tickets=rows.map(t=>{const r=redact(t,user,member),a=analysis.tickets[t.id];return {...r,priority_score:a.priority.score,priority_band:a.priority.band,has_photo:!!r.can_view_evidence&&a.hasPhoto};});
  const members=member.role==='admin'?(await all<Member>('SELECT id,org_id,name,email,role,site_scope,active,user_id,direct_sign_in,faculty FROM members WHERE org_id=? ORDER BY name',orgId)).map(m=>({...m,main:isMainAdmin(m)})):[];
  const notifications=await all<Notification>('SELECT * FROM notifications WHERE org_id=? AND user_id=? ORDER BY created_at DESC LIMIT 30',orgId,user.userId);
  const following=(await all<{complaint_id:string}>('SELECT complaint_id FROM followers WHERE org_id=? AND user_id=?',orgId,user.userId)).map(f=>f.complaint_id);
  return json({sites,buildings,floors,locations,tickets,members,member:{...member,main:isMainAdmin(member)},notifications:notifications.filter(n=>visibleTicketIds.has(n.complaint_id)),following:following.filter(id=>visibleTicketIds.has(id)),categories,accessIdentity:{id:user.userId,email:normaliseEmail(user.email)}});
 }
 if(op==='detail'){
  const {t,full,own}=await ticketAccess(orgId,url.searchParams.get('id')||'');const events=full?await all<DetailEvent>('SELECT * FROM events WHERE org_id=? AND complaint_id=? ORDER BY created_at',orgId,t.id):[];
  const evidence=full&&t.session_id?await one<EvidenceRow>('SELECT latitude,longitude,accuracy,captured_at,received_at,image_key FROM report_sessions WHERE id=? AND org_id=?',t.session_id,orgId):null;
  if(evidence){evidence.available=!!evidence.image_key;delete evidence.image_key;}
  let analysis=null;
  if(reviewer(member)){const s=await scoped(orgId,member,user);const members=await all<Member>('SELECT id,org_id,name,email,role,site_scope,active,user_id FROM members WHERE org_id=?',orgId);analysis=ticketInsight(await analyseWorkspace(orgId,s.org,s.rows,s.buildings,members),t.id);}
  return json({ticket:redact(t,user,member),events:events.map(e=>t.demo&&e.action==='sample'?{...e,actor:'CampusCare demo'}:e),evidence,own,analysis});
 }
 if(op==='insights'){
  if(!reviewer(member))throw new HttpError(403,'Insights are available to verifiers and administrators.');
  const s=await scoped(orgId,member,user);const members=await all<Member>('SELECT id,org_id,name,email,role,site_scope,active,user_id FROM members WHERE org_id=?',orgId);
  return json(workspaceInsights(await analyseWorkspace(orgId,s.org,s.rows,s.buildings,members),s.rows));
 }
 if(op==='photo'){
  const {t,full}=await ticketAccess(orgId,url.searchParams.get('id')||'');if(!full)throw new HttpError(403,'You cannot access this evidence.');const s=await one<{image_key:string|null}>('SELECT image_key FROM report_sessions WHERE id=? AND org_id=?',t.session_id||'',orgId);if(!s?.image_key)throw new HttpError(404,'No photo is attached.');const object=await bucket().get(s.image_key);if(!object)throw new HttpError(404,'Photo unavailable.');return new Response(object.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"}});
 }
 throw new HttpError(404,'Unknown request.');
 }catch(e){return safeError(e);}}
export async function POST(request:Request){try{
 mutateRequest(request);const user=await identity();const url=new URL(request.url);
 if(url.searchParams.get('op')==='photo'){
  const length=Number(request.headers.get('content-length')||0);if(length>6*1024*1024)throw new HttpError(413,'Photo must be smaller than 5 MB.');
  const form=await request.formData();const orgId=String(form.get('orgId')||''),sessionId=String(form.get('sessionId')||''),locationId=String(form.get('locationId')||'');const {member}=await membership(orgId);
  const s=await one<ReportSessionRow>('SELECT * FROM report_sessions WHERE id=? AND org_id=? AND user_id=?',sessionId,orgId,user.userId);if(!s||s.consumed||s.expires_at<Date.now())throw new HttpError(409,'Your reporting session expired. Start a new report.');
  const site=await siteFor(orgId,s.site_id,member);
  requireQrRoom(s,locationId);
  const l=await locationFor(orgId,locationId,s.site_id);
  requireLocationAccess(l,member);
  let raw;try{raw=JSON.parse(String(form.get('position')));}catch{throw new HttpError(400,'Invalid location data.');}
  const p=parse(position,raw);
  checkReportBuilding(p,site,l,await reportAccuracy(orgId),!!s.qr_location_id);
  const file=form.get('photo');if(!(file instanceof File)||file.size<100||file.size>5*1024*1024)throw new HttpError(400,'Capture a JPEG photo smaller than 5 MB.');const bytes=new Uint8Array(await file.arrayBuffer());if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)throw new HttpError(400,'The captured photo is not a valid JPEG.');
  // The browser's 64-bit dHash is advisory evidence for duplicate and reuse checks; anything malformed is dropped.
  const photoHash=String(form.get('photoHash')||''),hash=isPhotoHash(photoHash)?photoHash:null;
  const key=`${orgId}/${sessionId}/${uid()}.jpg`,now=Date.now();await bucket().put(key,bytes,{httpMetadata:{contentType:'image/jpeg'}});
  const result=await stmt('UPDATE report_sessions SET image_key=?,location_id=?,latitude=?,longitude=?,accuracy=?,captured_at=?,received_at=?,photo_hash=? WHERE id=? AND org_id=? AND user_id=? AND consumed=0 AND expires_at>? AND EXISTS (SELECT 1 FROM locations l JOIN members m ON m.org_id=l.org_id WHERE l.id=? AND l.archived=0 AND m.id=? AND m.active=1 AND (l.faculty_only=0 OR m.faculty=1))',key,locationId,p.latitude,p.longitude,p.accuracy,p.timestamp,now,hash,sessionId,orgId,user.userId,now,locationId,member.id).run();if(!result.meta.changes){await bucket().delete(key);throw new HttpError(409,'Capture session is no longer available.');}if(s.image_key)await bucket().delete(s.image_key);
  return json({saved:true,receivedAt:now,accuracy:p.accuracy});
 }
 let body:unknown;try{body=await request.json();}catch{throw new HttpError(400,'Invalid request data.');}const data=parse(z.object({action:z.string().min(1).max(100)}).passthrough(),body),action=data.action;
 if(action==='initialise'){
  if(data.demo)throw new HttpError(403,'Demo workspaces are disabled during the BMSIT pilot.');
  await initialisePilot(user);return json({ok:true});
 }
 if(action==='create_org'){
  throw new HttpError(403,'New organisations are disabled. CampusCare is running the BMSIT pilot only.');
 }
 const orgId=parse(id,data.orgId),{member}=await membership(orgId);
 if(action==='save_settings'){
  admin(member);const d=parse(z.object({name:text,color:z.string().regex(/^#[0-9a-fA-F]{6}$/),max_accuracy:z.number().min(5).max(100),response_hours:z.number().min(1).max(720),emergency_contact:text,identifier_label:text}),data);
  if(d.name!==PILOT_ORG_NAME)throw new HttpError(400,'The pilot organisation name is fixed to BMSIT.');
  await stmt('UPDATE organisations SET name=?,color=?,max_accuracy=?,response_hours=?,emergency_contact=?,identifier_label=? WHERE id=?',d.name,d.color,d.max_accuracy,d.response_hours,d.emergency_contact,d.identifier_label,orgId).run();return json({ok:true});
 }
 if(action==='save_site'){
  admin(member);const d=parse(z.object({id:z.string().optional(),name:text,latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),radius:z.number().min(10).max(5000),enabled:z.boolean()}),data);
  if(d.id){const s=await siteFor(orgId,d.id,member);await stmt('UPDATE sites SET name=?,latitude=?,longitude=?,radius=?,enabled=? WHERE id=? AND org_id=?',d.name,d.latitude,d.longitude,d.radius,d.enabled?1:0,s.id,orgId).run();}else await insert('sites',{id:uid(),org_id:orgId,name:d.name,latitude:d.latitude,longitude:d.longitude,radius:d.radius,enabled:d.enabled?1:0}).run();return json({ok:true});
 }
 if(action==='save_building'){
  admin(member);
  const floorName=z.string().trim().min(1).max(200);
  const d=parse(z.object({
   id:id.optional(),siteId:id,name:text,latitude:z.number().min(-90).max(90).nullable(),longitude:z.number().min(-180).max(180).nullable(),
   radius:z.number().min(5).max(1000),initialFloors:z.array(floorName).max(50).optional(),footprintKey:id.nullable().optional(),
  }),data);
  await siteFor(orgId,d.siteId,member);
  const buildingId=d.id||uid();
  const existing=d.id?await one<Building>('SELECT * FROM buildings WHERE id=? AND org_id=? AND site_id=?',buildingId,orgId,d.siteId):null;
  if(d.id&&!existing)throw new HttpError(404,'Building not found.');
  const preset=campusBuildingNamed(d.name);
  if(d.footprintKey&&preset?.outlineKey&&d.footprintKey!==preset.outlineKey)throw new HttpError(400,'Use the mapped boundary for this building.');
  const footprintKey=preset?.outlineKey??(d.footprintKey===undefined?existing?.footprint_key??null:d.footprintKey);
  if(footprintKey&&footprintKey!==existing?.footprint_key&&footprintKey!==preset?.outlineKey&&
   !(preset?.hostel&&HOSTEL_OUTLINE_KEYS.some(key=>key===footprintKey))){
   throw new HttpError(400,'Choose a mapped outline for this building.');
  }
  const boundary=footprintKey?mappedBoundary(footprintKey):d;
  if((boundary.latitude===null)!==(boundary.longitude===null))throw new HttpError(400,'Enter both building coordinates.');
  const mapAvailable='NOT EXISTS (SELECT 1 FROM buildings WHERE org_id=? AND footprint_key=? AND id<>?)';
  if(existing){
   const updated=await stmt(`UPDATE buildings SET name=?,latitude=?,longitude=?,radius=?,footprint_key=?
    WHERE id=? AND org_id=? AND site_id=? AND ${mapAvailable}`,d.name,boundary.latitude,boundary.longitude,boundary.radius,footprintKey,
    buildingId,orgId,d.siteId,orgId,footprintKey,buildingId).run();
   if(!updated.meta.changes)throw new HttpError(409,'That map outline is already assigned to another building.');
  }else{
   const floors=[...new Map((d.initialFloors??preset?.floors??[]).map(normalizeFloorName).map(name=>[name.toLowerCase(),name])).values()];
   const [created]=await db().batch([
    stmt(`INSERT INTO buildings (id,org_id,site_id,name,latitude,longitude,radius,footprint_key)
     SELECT ?,?,?,?,?,?,?,? WHERE ${mapAvailable}
     AND NOT EXISTS (SELECT 1 FROM buildings WHERE org_id=? AND site_id=? AND name=? COLLATE NOCASE)`,
     buildingId,orgId,d.siteId,d.name,boundary.latitude,boundary.longitude,boundary.radius,footprintKey,
     orgId,footprintKey,buildingId,orgId,d.siteId,d.name),
    ...floors.map(name=>stmt('INSERT INTO floors (id,building_id,name) SELECT ?,id,? FROM buildings WHERE id=?',uid(),name,buildingId)),
   ]);
   if(!created.meta.changes)throw new HttpError(409,'This building name or map outline is already in use.');
  }
  return json({ok:true,id:buildingId});
 }
 if(action==='save_floor'){
  admin(member);
  const d=parse(z.object({id:id.optional(),buildingId:id,name:z.string().trim().min(1).max(200)}),data);
  const building=await one<{id:string}>('SELECT id FROM buildings WHERE org_id=? AND id=?',orgId,d.buildingId);
  if(!building)throw new HttpError(404,'Building not found.');
  const floorId=d.id||uid(),name=normalizeFloorName(d.name);
  if(!d.id){
   const created=await stmt(`INSERT INTO floors (id,building_id,name) SELECT ?,?,?
    WHERE NOT EXISTS (SELECT 1 FROM floors WHERE building_id=? AND name=? COLLATE NOCASE)`,
    floorId,building.id,name,building.id,name).run();
   if(!created.meta.changes)throw new HttpError(409,'This building already has a floor with that name.');
  }else{
   const floor=await one<Floor>('SELECT * FROM floors WHERE id=? AND building_id=?',floorId,building.id);
   if(!floor)throw new HttpError(404,'Floor not found.');
   // Both writes use the same guard in the batch, so a concurrent rename cannot split a floor from its facilities.
   const nameAvailable='NOT EXISTS (SELECT 1 FROM floors WHERE building_id=? AND name=? COLLATE NOCASE AND id<>?)';
   const unique=[building.id,name,floorId];
   const [,updated]=await db().batch([
    stmt(`UPDATE locations SET floor=? WHERE org_id=? AND building_id=? AND floor=(SELECT name FROM floors WHERE id=?) AND ${nameAvailable}`,name,orgId,building.id,floorId,...unique),
    stmt(`UPDATE floors SET name=? WHERE id=? AND building_id=? AND ${nameAvailable}`,name,floorId,building.id,...unique),
   ]);
   if(!updated.meta.changes)throw new HttpError(409,'This building already has a floor with that name.');
  }
  return json({ok:true,id:floorId});
 }
 if(action==='add_location'||action==='save_location'){
  admin(member);
  const d=parse(z.object({id:id.optional(),buildingId:id,floorId:id.optional(),floor:text.optional(),name:z.string().trim().min(1).max(200),private:z.boolean(),kind:z.enum(facilityKinds).optional(),faculty_only:z.boolean().optional()}),data);
  const building=await one<{id:string}>('SELECT id FROM buildings WHERE org_id=? AND id=?',orgId,d.buildingId);
  if(!building)throw new HttpError(404,'Building not found.');
  const name=d.name.replace(/\s+/g,' ');
  // The room survey and older mobile clients can send a floor name. Register the name if needed.
  const floorName=d.floor?normalizeFloorName(d.floor):undefined;
  if(!d.floorId&&!d.id&&floorName){
   await stmt(`INSERT INTO floors (id,building_id,name) SELECT ?,?,?
    WHERE NOT EXISTS (SELECT 1 FROM floors WHERE building_id=? AND name=? COLLATE NOCASE)`,
    uid(),building.id,floorName,building.id,floorName).run();
  }
  const floor=d.floorId
   ?await one<Floor>('SELECT * FROM floors WHERE id=? AND building_id=?',d.floorId,building.id)
   :await one<Floor>('SELECT * FROM floors WHERE name=? COLLATE NOCASE AND building_id=? ORDER BY name=? DESC,id LIMIT 1',floorName??'',building.id,floorName??'');
  if(!floor)throw new HttpError(400,'Select a floor in this building.');
  const locationId=d.id||uid();
  const duplicate=`SELECT 1 FROM locations other WHERE other.org_id=? AND other.building_id=f.building_id
   AND other.archived=0 AND other.floor=f.name COLLATE NOCASE AND trim(other.name)=? COLLATE NOCASE`;
  if(d.id){
   const existing=await one<Location>('SELECT * FROM locations WHERE id=? AND org_id=? AND building_id=? AND archived=0',locationId,orgId,building.id);
   if(!existing)throw new HttpError(404,'Facility not found.');
   const facultyOnly=Number(isFacultyFacility(d.kind??existing.kind)||(d.faculty_only??!!existing.faculty_only));
   const [updated]=await db().batch([
    stmt(`UPDATE locations AS current SET floor=f.name,name=?,private=?,kind=?,faculty_only=?
     FROM floors f WHERE f.id=? AND current.id=? AND current.org_id=? AND current.building_id=f.building_id
     AND ((current.floor=f.name AND trim(current.name)=? COLLATE NOCASE) OR NOT EXISTS (${duplicate} AND other.id<>current.id))`,
     name,Number(d.private||facultyOnly),d.kind??existing.kind??'other',facultyOnly,floor.id,locationId,orgId,name,orgId,name),
    stmt("UPDATE complaints SET visibility='private' WHERE org_id=? AND location_id=? AND EXISTS (SELECT 1 FROM locations WHERE id=? AND (private=1 OR faculty_only=1))",orgId,locationId,locationId),
   ]);
   if(!updated.meta.changes)throw new HttpError(409,'This floor already has a facility with that name.');
  }else{
   const facultyOnly=Number(isFacultyFacility(d.kind)||d.faculty_only===true);
   const created=await stmt(`INSERT INTO locations (id,org_id,building_id,floor,name,private,kind,faculty_only)
    SELECT ?,?,f.building_id,f.name,?,?,?,? FROM floors f WHERE f.id=? AND NOT EXISTS (${duplicate})`,
    locationId,orgId,name,Number(d.private||facultyOnly),d.kind??'other',facultyOnly,floor.id,orgId,name).run();
   if(!created.meta.changes)throw new HttpError(409,'This floor already has a facility with that name.');
  }
  return json({ok:true,id:locationId});
 }
 if(action==='invite_member'){
  admin(member);const d=parse(z.object({name:text,email:z.string().email().max(200),role:z.enum(['admin','verifier','technician','reporter']),site_scope:text,direct_sign_in:z.boolean().optional(),faculty:z.boolean().optional()}),data);adminHierarchy(member,null,d.role);if(d.site_scope!=='*')for(const siteId of d.site_scope.split(','))await siteFor(orgId,siteId,member);
  if(!isPilotEmail(d.email))throw new HttpError(400,PILOT_ACCESS_MESSAGE);
  // direct_sign_in lets a reporter who is not on the student list sign in; it means nothing for staff roles.
  if(await one('SELECT id FROM members WHERE org_id=? AND email=?',orgId,d.email.toLowerCase()))throw new HttpError(409,'This email is already in the workspace.');await insert('members',{id:uid(),org_id:orgId,email:d.email.toLowerCase(),name:d.name,role:d.role,site_scope:d.site_scope,direct_sign_in:d.role==='reporter'&&d.direct_sign_in?1:0,faculty:d.faculty?1:0}).run();return json({ok:true});
 }
 if(action==='deactivate_member'){
  admin(member);const memberId=parse(id,data.memberId),m=await one<Member>('SELECT * FROM members WHERE org_id=? AND id=?',orgId,memberId);if(!m||m.id===member.id)throw new HttpError(400,'You cannot deactivate your own membership.');adminHierarchy(member,m);await stmt('UPDATE members SET active=0 WHERE id=? AND org_id=?',m.id,orgId).run();return json({ok:true});
 }
 if(action==='update_member'){
  // Administrators can change another member's role and site access, or switch a deactivated member back on.
  // Your own membership is excluded so an administrator can never lock themselves out.
  admin(member);const d=parse(z.object({memberId:id,role:z.enum(['admin','verifier','technician','reporter']),site_scope:text,active:z.boolean(),direct_sign_in:z.boolean().optional(),faculty:z.boolean().optional()}),data);
  const m=await one<Member>('SELECT * FROM members WHERE org_id=? AND id=?',orgId,d.memberId);if(!m)throw new HttpError(404,'Member not found.');
  if(m.id===member.id)throw new HttpError(400,'You cannot change your own role or access. Ask another administrator.');
  // Administrators are appointed, changed and removed only by the main administrator, whose own access never changes.
  adminHierarchy(member,m,d.role);
  if(d.site_scope!=='*')for(const siteId of d.site_scope.split(','))await siteFor(orgId,siteId,member);
  // Leaving direct_sign_in out (as the mobile app does) keeps the current choice. Moving to a staff role clears it,
  // so a later move back to reporter has to be decided again.
  const directSignIn=d.role!=='reporter'?0:d.direct_sign_in===undefined?(m.direct_sign_in?1:0):d.direct_sign_in?1:0;
  await stmt('UPDATE members SET role=?,site_scope=?,active=?,direct_sign_in=?,faculty=? WHERE id=? AND org_id=?',d.role,d.site_scope,d.active?1:0,directSignIn,d.faculty===undefined?(m.faculty??0):Number(d.faculty),m.id,orgId).run();return json({ok:true});
 }
 if(action==='start_report'){
  const d=parse(z.union([
   z.object({qrLocationId:id,siteId:z.undefined(),position}),
   z.object({siteId:id,qrLocationId:z.undefined(),position}),
  ]),data);
  let siteId:string;
  let candidates:ReturnType<typeof buildingCandidates<Building>>=[];
  if(d.qrLocationId!==undefined){
   const location=await locationFor(orgId,d.qrLocationId);
   const site=await siteFor(orgId,location.site_id,member);
   requireLocationAccess(location,member);
   checkReportBuilding(d.position,site,location,await reportAccuracy(orgId),true);
   siteId=site.id;
  }else{
   siteId=d.siteId;
   candidates=await checkSite(orgId,member,siteId,d.position);
   if(!candidates.length)throw new HttpError(422,'No mapped building or zone matches this reading. Ask your administrator to check the site map.');
  }
  const now=Date.now();
  const recent=await one<{n:number}>('SELECT COUNT(*) n FROM report_sessions WHERE user_id=? AND org_id=? AND created_at>?',user.userId,orgId,now-3600000);
  if((recent?.n??0)>=30)throw new HttpError(429,'Too many reporting attempts. Please try again later.');
  const sessionId=uid();
  await insert('report_sessions',{id:sessionId,org_id:orgId,user_id:user.userId,site_id:siteId,qr_location_id:d.qrLocationId??null,created_at:now,expires_at:now+15*60000}).run();
  return json({sessionId,candidates,accuracy:d.position.accuracy});
 }
 if(action==='submit'){
  const d=parse(z.object({sessionId:id,locationId:id,title:z.string().trim().min(8).max(160),description:z.string().trim().min(15).max(3000),item:text,category:z.enum(categories as [string,...string[]]),visibility:z.enum(['private','shared'])}),data);
  const previous=await one<{id:string}>('SELECT id FROM complaints WHERE org_id=? AND session_id=? AND reporter_id=?',orgId,d.sessionId,user.userId);if(previous){await ticketAccess(orgId,previous.id);return json({id:previous.id});}
  const s=await one<ReportSessionRow>('SELECT * FROM report_sessions WHERE id=? AND org_id=? AND user_id=?',d.sessionId,orgId,user.userId),now=Date.now();
  if(!s||s.consumed||s.expires_at<now)throw new HttpError(409,'Your reporting session expired. Start again.');
  const site=await siteFor(orgId,s.site_id,member);
  requireQrRoom(s,d.locationId);
  if(!s.image_key||s.received_at===null||s.captured_at===null||now-s.received_at>120000||now-s.captured_at>150000)throw new HttpError(422,'A fresh geotagged photo is required. Please capture the photo again.');
  if(s.location_id!==d.locationId)throw new HttpError(400,'The photo belongs to a different location. Recapture it for the selected room.');
  const l=await locationFor(orgId,d.locationId,s.site_id);
  requireLocationAccess(l,member);
  const org=await one<Organisation>('SELECT * FROM organisations WHERE id=?',orgId);
  if(!org)throw new HttpError(404,'Organisation not found.');
  if(s.latitude===null||s.longitude===null||s.accuracy===null)throw new HttpError(422,'Location evidence is incomplete. Please capture the photo again.');
  checkReportBuilding({latitude:s.latitude,longitude:s.longitude,accuracy:s.accuracy,timestamp:now},site,l,org.max_accuracy,!!s.qr_location_id,now);
  const tid=uid(),eventId=uid(),ticketNo='CC-'+tid.slice(0,6).toUpperCase(),visibility=l.private||l.faculty_only||org.type==='School'?'private':d.visibility;
  const results=await db().batch([
   stmt(`INSERT INTO complaints (id,org_id,site_id,location_id,reporter_id,reporter_name,ticket_no,title,description,item,category,visibility,session_id,created_at,updated_at,last_event_id)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,CASE WHEN l.private=1 OR l.faculty_only=1 THEN 'private' ELSE ? END,?,?,?,?
    FROM report_sessions r JOIN locations l ON l.id=r.location_id AND l.org_id=r.org_id
    JOIN members m ON m.id=? AND m.org_id=r.org_id AND m.active=1
    WHERE r.id=? AND r.org_id=? AND r.user_id=? AND r.consumed=0 AND r.expires_at>? AND r.image_key=? AND l.id=? AND (r.qr_location_id IS NULL OR r.qr_location_id=l.id)
    AND l.archived=0 AND (l.faculty_only=0 OR m.faculty=1)`,tid,orgId,s.site_id,d.locationId,user.userId,member.name,ticketNo,d.title,d.description,d.item,d.category,visibility,d.sessionId,now,now,eventId,member.id,d.sessionId,orgId,user.userId,now,s.image_key,d.locationId),
   stmt('UPDATE report_sessions SET consumed=1 WHERE id=? AND org_id=? AND EXISTS (SELECT 1 FROM complaints WHERE id=? AND session_id=?)',d.sessionId,orgId,tid,d.sessionId),
   stmt('INSERT INTO events (id,org_id,complaint_id,actor,action,note,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM complaints WHERE id=?)',eventId,orgId,tid,member.name,'submitted','Report submitted with location-assisted photo evidence. Awaiting staff verification.',now,tid)
  ]);if(!results[0].meta.changes)throw new HttpError(409,'This capture changed or is no longer available. Please capture a fresh photo.');return json({id:tid});
 }
 if(action==='delete_ticket'){
  admin(member);
  if(!isMainAdmin(member))throw new HttpError(403,'Only the main administrator can delete requests.');
  const d=parse(z.object({ticketId:id,version:z.number().int().positive()}),data);
  const {t}=await ticketAccess(orgId,d.ticketId);
  const now=Date.now(),eventId=uid();
  const [deleted]=await db().batch([
   stmt('UPDATE complaints SET deleted_at=?,updated_at=?,last_event_id=?,version=version+1 WHERE id=? AND org_id=? AND deleted_at IS NULL AND version=?',
    now,now,eventId,t.id,orgId,d.version),
   stmt("INSERT INTO events (id,org_id,complaint_id,actor,action,note,created_at) SELECT ?,?,?,?,'delete','Request deleted by the main administrator.',? WHERE EXISTS (SELECT 1 FROM complaints WHERE id=? AND org_id=? AND last_event_id=?)",
    eventId,orgId,t.id,member.name,now,t.id,orgId,eventId),
  ]);
  if(!deleted.meta.changes)throw new HttpError(409,'The request changed. Reopen it to review the latest version.');
  return json({ok:true});
 }
 if(action==='ticket_action'){
  const d=parse(z.object({ticketId:id,event:text,note:z.string().trim().min(4).max(2000),version:z.number().int().positive(),assigneeId:z.string().optional(),duplicateId:z.string().optional(),priority:z.enum(['Low','Medium','High']).optional()}),data);const {t,own,full}=await ticketAccess(orgId,d.ticketId);if(!full)throw new HttpError(403,'You cannot modify this complaint.');let patch;try{patch=transition(t,d.event,member,own,d);}catch(e){throw new HttpError(403,(e as Error).message);}
  if(d.event==='assign'){const assignee=await one<Member>('SELECT * FROM members WHERE id=? AND org_id=? AND active=1',d.assigneeId,orgId);if(!assignee||!['admin','technician'].includes(assignee.role)||!withinScope(assignee,t.site_id))throw new HttpError(400,'Choose an active technician or administrator with access to this site.');}
  if(d.event==='duplicate'){const target=await ticketAccess(orgId,d.duplicateId!);if(target.t.id===t.id||target.t.verification==='duplicate')throw new HttpError(400,'Choose a different original complaint.');}
  if(d.priority&&['admin','verifier'].includes(member.role))patch.priority=d.priority;
  const eventId=uid(),now=Date.now();patch.updated_at=now;patch.last_event_id=eventId;
  const keys=Object.keys(patch);const results=await db().batch([
   stmt(`UPDATE complaints SET ${keys.map(k=>k+'=?').join(',')}, version=version+1 WHERE id=? AND org_id=? AND deleted_at IS NULL AND version=?`,...keys.map(k=>patch[k]),t.id,orgId,d.version),
   stmt('INSERT INTO events (id,org_id,complaint_id,actor,action,note,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM complaints WHERE id=? AND org_id=? AND last_event_id=?)',eventId,orgId,t.id,member.name,d.event,d.note,now,t.id,orgId,eventId),
   stmt('INSERT INTO notifications (id,org_id,user_id,complaint_id,message,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM complaints WHERE id=? AND org_id=? AND last_event_id=?)',uid(),orgId,t.reporter_id,t.id,`${t.ticket_no}: ${d.event.replaceAll('_',' ')}`,now,t.id,orgId,eventId)
  ]);if(!results[0].meta.changes)throw new HttpError(409,'This ticket changed while you were viewing it. Refresh and try again.');return json({ok:true});
 }
 if(action==='follow'){
  const ticketId=parse(id,data.ticketId),{t}=await ticketAccess(orgId,ticketId);await stmt('INSERT OR IGNORE INTO followers (id,org_id,complaint_id,user_id) VALUES (?,?,?,?)',uid(),orgId,t.id,user.userId).run();return json({ok:true});
 }
 if(action==='read_notifications'){await stmt('UPDATE notifications SET read_at=? WHERE org_id=? AND user_id=? AND read_at IS NULL',Date.now(),orgId,user.userId).run();return json({ok:true});}
 throw new HttpError(400,'Unknown action.');
 }catch(e){return safeError(e);}}
