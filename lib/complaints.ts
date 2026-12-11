import {all} from './server';
import type {Complaint} from './models';

type Viewer={userId:string;role:string;memberId:string;faculty?:number;siteIds:string[]};
type ComplaintRow=Complaint;
const batchSize=100;
const selection=`SELECT c.*,l.name room,l.floor,b.name building,s.name site,m.name assignee_name,
 CASE WHEN c.status IN ('resolved','closed') AND (? IN ('admin','verifier') OR (?='technician' AND c.assignee_id=?))
 THEN (SELECT e.actor FROM events e WHERE e.org_id=c.org_id AND e.complaint_id=c.id AND e.action='resolve'
 ORDER BY e.created_at DESC,e.id DESC LIMIT 1) END resolved_by
 FROM complaints c
 JOIN locations l ON l.id=c.location_id AND l.org_id=c.org_id
 JOIN buildings b ON b.id=l.building_id AND b.org_id=c.org_id
 JOIN sites s ON s.id=c.site_id AND s.org_id=c.org_id
 LEFT JOIN members m ON m.id=c.assignee_id AND m.org_id=c.org_id
 WHERE c.org_id=? AND c.deleted_at IS NULL AND c.site_id IN (SELECT value FROM json_each(?))
 AND ((c.reporter_id=? AND (l.faculty_only=0 OR ?=1)) OR ? IN ('admin','verifier')
 OR (?='technician' AND c.assignee_id=?) OR (l.faculty_only=0 AND c.visibility='shared'))`;

/** Keep the full-history workspace contract shared by the web and native clients.
 * Apply authorization before reading, then exhaust bounded database batches.
 * The unique ID tie-breaker prevents lost/duplicated rows with equal timestamps.
 */
export async function visibleComplaints(orgId:string,viewer:Viewer){
 if(!viewer.siteIds.length)return [];
 const tickets:ComplaintRow[]=[];
 let cursor:Pick<ComplaintRow,'id'|'created_at'>|undefined;
 for(;;){
  const cursorFilter=cursor?' AND (c.created_at<? OR (c.created_at=? AND c.id<?))':'';
  const params=[viewer.role,viewer.role,viewer.memberId,orgId,JSON.stringify(viewer.siteIds),viewer.userId,viewer.faculty??0,viewer.role,viewer.role,viewer.memberId,
   ...(cursor?[cursor.created_at,cursor.created_at,cursor.id]:[])];
  const batch=await all<ComplaintRow>(selection+cursorFilter+' ORDER BY c.created_at DESC,c.id DESC LIMIT '+batchSize,...params);
  tickets.push(...batch);
  if(batch.length<batchSize)return tickets;
  const last=batch[batch.length-1];cursor={id:last.id,created_at:last.created_at};
 }
}
