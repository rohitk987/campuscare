'use client';
import {useCallback,useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {Sheet,SheetContent,SheetHeader,SheetTitle,SheetDescription} from '@/components/ui/sheet';
import {Button} from '@/components/ui/button';
import {AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle,AlertDialogTrigger} from '@/components/ui/alert-dialog';
import {read,api,Field,SelectField,Busy,ago,CategoryChip,PriorityBadge} from './ui';
import {listText,matchLabel,matchReasons,priorityReason,reporterLine} from './plain';
import {statusLabel,statusColor,withinScope} from '@/lib/domain';
import {hamming} from '@/lib/algorithms';
import {photoFingerprint} from './photo-hash';
import {toast} from 'sonner';
import Image from 'next/image';
import type {ComplaintDetail,Organisation,TicketAnalysis,Workspace} from '@/lib/models';

const pct=(x:number)=>Math.round(x*100)+'%';
const stamp=(n:number)=>new Date(n).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
/** Reviewer-only: what the checks found, in words. The numbers sit behind "How this was worked out". */
function Analysis({analysis,fingerprint,members,onLink}:{analysis:TicketAnalysis;fingerprint:string|null|undefined;members:Workspace['members'];onLink:((id:string)=>void)|null}){
 const {priority,credibility,duplicates,reuse,suggestion,photoHash}=analysis,top=Math.max(...priority.factors.map(f=>f.contribution),1);
 const drift=fingerprint&&photoHash?hamming(fingerprint,photoHash):null,technician=suggestion?.technicianId?members.find(m=>m.id===suggestion.technicianId):null;
 const photo=!photoHash?'No upload fingerprint available':fingerprint===undefined?'Checking photo fingerprint…':drift===null?'Photo fingerprint unavailable':drift<=10?'Photo fingerprints are similar':'Photo fingerprints differ';
 const why=suggestion&&technician?[suggestion.load<=0.34?'has few open jobs':suggestion.load<1?'has room for another job':'is busy but the best fit',suggestion.affinity>=0.99?'has the most experience with this kind of problem':suggestion.affinity>=0.6?'has fixed similar problems':''].filter(Boolean):[];
 return <section className="analysis" aria-label="Priority and evidence checks">
  <div className="analysis-head"><h3>Suggested priority</h3><PriorityBadge score={priority.score} band={priority.band}/></div>
  <p className="analysis-lead">{priorityReason(priority.factors)}.</p>
  <p className="body-copy">Sorting by suggested priority uses this score out of 100. Staff choose the repair priority when they verify the issue.</p>
  <ol className="factor-list is-plain">{priority.factors.map(f=><li key={f.key}><span><b>{f.label}</b><small>{f.detail}</small></span><span className="factor-bar" style={{['--v' as string]:f.contribution/top}} data-key={f.key}/></li>)}</ol>
  <div className="analysis-grid">
   <div><h4>Reporter</h4><p className="analysis-figure">{credibility.label}</p><small>{reporterLine(credibility)}.</small></div>
   <div><h4>Photo</h4><p className="analysis-figure">{photo}</p>{reuse.length>0&&<small>Similar to the photo on {listText(reuse.map(r=>r.ticketNo))}.</small>}
    <small>Compare the image with the reported fault and location. A fingerprint measures visual similarity.</small></div>
  </div>
  {onLink&&<p className="analysis-note">Verify when the evidence supports the fault. If it is unclear, choose Request information and say what needs checking. If a new photo is needed, ask for a new on-site report referencing this ticket.</p>}
  {technician&&<p className="analysis-note">Suggested technician: <b>{technician.name}</b>, who {listText(why)}.</p>}
  <h4>Possible duplicates</h4>
  {duplicates.length?<ul className="duplicate-list">{duplicates.map(d=>{const reasons=matchReasons(d.parts);return <li key={d.id}><span><b>{d.ticketNo}</b>{d.title}<small>{matchLabel(d.score)}{reasons.length?`: ${listText(reasons)}`:''}.</small></span>{onLink&&<button type="button" className="button-link" onClick={()=>onLink(d.id)}>Link as duplicate</button>}</li>;})}</ul>:<p className="body-copy">No other open complaint looks like the same problem.</p>}
  <details className="analysis-how"><summary>How this was worked out</summary><ul>
   <li>Suggested priority {priority.score} of 100 (Low below 35, Medium from 35, High from 55, Critical from 75): {priority.factors.map(f=>`${f.label.toLowerCase()} +${f.contribution.toFixed(1)} (${pct(f.weight)} weight)`).join(', ')}.</li>
   <li>Reporter score {pct(credibility.score)}, the mean of Beta({credibility.alpha}, {credibility.beta}); 95% range {pct(credibility.low)} to {pct(credibility.high)}.</li>
   {photoHash&&<li>Photo fingerprint (dHash) <code>{photoHash}</code>{drift!=null?`, ${drift} of 64 bits from the photo shown`:''}{reuse.length?`; ${reuse.map(r=>`${r.ticketNo} at ${r.distance} bits`).join(', ')}`:''}.</li>}
   {suggestion&&technician&&<li>Hungarian assignment: workload {pct(suggestion.load)} of capacity, experience match {pct(suggestion.affinity)}.</li>}
   {duplicates.map(d=><li key={d.id}>{d.ticketNo}: duplicate score {pct(d.score)} (wording {pct(d.parts.text)}, place {pct(d.parts.space)}, time {pct(d.parts.time)}{d.parts.photo==null?'':`, photo ${pct(d.parts.photo)}`}).</li>)}
  </ul></details>
 </section>;
}
type TicketSheetProps={id:string;org:Organisation;workspace:Workspace;onClose:()=>void;onChanged:()=>void|Promise<void>};
export default function TicketSheet({id,org,workspace,onClose,onChanged}:TicketSheetProps){
 const [data,setData]=useState<ComplaintDetail|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[event,setEvent]=useState(''),[note,setNote]=useState(''),[assignee,setAssignee]=useState(''),[duplicate,setDuplicate]=useState(''),[priority,setPriority]=useState('Medium'),[fingerprint,setFingerprint]=useState<string|null|undefined>(undefined);
 const [confirmDelete,setConfirmDelete]=useState(false);
 const load=useCallback(async()=>{try{const d=await read<ComplaintDetail>(`op=detail&org=${org.id}&id=${id}`);setData(d);setPriority(d.ticket.priority);}catch(e){setError((e as Error).message)}},[id,org.id]);
 useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(timer);},[load]);
 const listed=workspace.tickets.find(x=>x.id===id);
 const t=data?.ticket,m=workspace.member,admin=m.role==='admin',reviewer=admin||m.role==='verifier',worker=admin||(m.role==='technician'&&t?.assignee_id===m.id);const choices:Array<[string,string]>=[];
 if(t){if(reviewer&&['pending','needs_info'].includes(t.verification))choices.push(['verify','Verify issue'],['needs_info','Request information'],['not_confirmed','Mark not confirmed'],['duplicate','Link as duplicate']);if(admin&&t.verification==='verified'&&['awaiting_assignment','assigned','on_hold'].includes(t.status))choices.push(['assign','Assign maintenance']);if(worker&&t.verification==='verified'&&['assigned','on_hold'].includes(t.status))choices.push(['start',t.status==='on_hold'?'Resume repair':'Start repair']);if(worker&&['assigned','in_progress'].includes(t.status))choices.push(['hold','Put on hold']);if(worker&&t.verification==='verified'&&['assigned','in_progress','on_hold'].includes(t.status))choices.push(['resolve','Mark resolved']);if((data.own||admin)&&t.status==='resolved'&&t.reopen!=='pending')choices.push(['close',data.own?'Confirm resolution':'Close after admin review']);if(data.own&&['resolved','closed'].includes(t.status)&&t.reopen!=='pending')choices.push(['request_reopen','Request reopening']);if(reviewer&&t.reopen==='pending')choices.push(['approve_reopen','Accept reopening'],['decline_reopen','Decline reopening']);if(data.own&&['needs_info','not_confirmed'].includes(t.verification))choices.push(['clarify','Provide information']);if(data.own||reviewer||worker)choices.push(['comment','Add an update']);}
 async function act(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!t)return;setBusy(true);setError('');try{await api('ticket_action',{orgId:org.id,ticketId:id,event,note,version:t.version,assigneeId:assignee||undefined,duplicateId:duplicate||undefined,priority});toast.success('Complaint updated.');setEvent('');setNote('');await load();await onChanged();}catch(e){setError((e as Error).message);}finally{setBusy(false)}}
 async function deleteRequest(){
  if(!t||busy)return;
  setBusy(true);setError('');
  try{
   await api('delete_ticket',{orgId:org.id,ticketId:id,version:t.version});
   toast.success('Request deleted.');
   onClose();await onChanged();
  }catch(e){setConfirmDelete(false);setError((e as Error).message);}
  finally{setBusy(false);}
 }
 return <Sheet open onOpenChange={o=>!o&&!busy&&onClose()}><SheetContent className="ticket-sheet" side="right"><SheetHeader><SheetTitle>{t?.ticket_no||'Complaint details'}</SheetTitle><SheetDescription>{t?`${t.site}, ${t.building}`:'Loading complaint…'}</SheetDescription></SheetHeader><div className="ticket-body">{error&&<div role="alert" className="error-box mb-4">{error}</div>}{!t?<Busy/>:<><div className="ticket-state"><span className={'pill '+statusColor(t)}>{statusLabel(t)}</span>{listed?.priority_score!=null&&<span>Suggested priority <PriorityBadge score={listed.priority_score} band={listed.priority_band}/></span>}{t.verification==='verified'?<span className={'priority '+t.priority.toLowerCase()}>Staff priority · {t.priority}</span>:<span className="pill">Staff priority unset</span>}{!!t.demo&&<span className="pill">Sample</span>}</div><h3 className="ticket-title">{t.title}</h3><dl className="ticket-facts"><div><dt>Location</dt><dd>{t.building}, {t.floor}, {t.room}</dd></div><div><dt>Reported</dt><dd className="measured">{new Date(t.created_at).toLocaleString()}</dd></div><div><dt>Category</dt><dd><CategoryChip category={t.category}/></dd></div><div><dt>Visibility</dt><dd>{t.visibility==='private'?'Private issue':'Shared summary'}</dd></div></dl><div className="detail-section"><h3>Reported problem</h3><p className="body-copy whitespace-pre-wrap">{t.description}</p><p className="body-copy mt-2"><strong>Item:</strong> {t.item}</p></div><div className="detail-section"><h3>Photo & location evidence</h3>{data.evidence?.available?<><Image className="evidence-preview" src={`/api/campuscare?op=photo&org=${org.id}&id=${t.id}`} alt="Photo submitted with this complaint" width={800} height={600} unoptimized onError={()=>setFingerprint(null)} onLoad={e=>{if(data.analysis?.photoHash)setFingerprint(photoFingerprint(e.currentTarget));}}/><a className="button-link" href={`/api/campuscare?op=photo&org=${org.id}&id=${t.id}`} target="_blank" rel="noreferrer">View full-size photo</a><div className="evidence-summary"><div><strong>Location check passed at capture</strong><p><span className="measured">{data.evidence.latitude.toFixed(5)}, {data.evidence.longitude.toFixed(5)}</span> <span className="measured">(±{Math.round(data.evidence.accuracy)}&nbsp;m)</span><br/>Received <span className="measured">{new Date(data.evidence.received_at).toLocaleString()}</span><br/>Floor and room are reporter-selected. This is supporting evidence.</p></div></div></>:<div className="notice">{t.demo?'This is a fictional sample. No real photo or location evidence was collected.':!t.can_view_evidence?'Evidence is private to the reporter and authorised staff.':'No photo evidence is available.'}</div>}</div>
 {data.analysis&&<Analysis analysis={data.analysis} fingerprint={data.evidence?.available?fingerprint:null} members={workspace.members} onLink={choices.some(([v])=>v==='duplicate')?(other=>{setEvent('duplicate');setDuplicate(other);}):null}/>}
 {choices.length>0&&<form onSubmit={act} className="action-panel"><h3>Next action</h3><SelectField label="Action" value={event} onChange={v=>{setEvent(v);const s=data.analysis?.suggestion?.technicianId;if(v==='assign'&&!assignee&&s)setAssignee(s);}} options={choices.map(([value,label])=>({value,label}))}/>{event==='assign'&&<SelectField label="Assign to" value={assignee} onChange={setAssignee} options={workspace.members.filter(member=>member.active&&['admin','technician'].includes(member.role)&&withinScope(member,t.site_id)).map(member=>({value:member.id,label:member.name+(member.user_id?'':' (not yet signed in)')}))}/>} {event==='duplicate'&&<SelectField label="Original complaint" value={duplicate} onChange={setDuplicate} options={workspace.tickets.filter(ticket=>ticket.id!==id&&ticket.verification!=='duplicate').map(ticket=>({value:ticket.id,label:`${ticket.ticket_no}: ${ticket.title}`}))}/>} {event==='verify'&&<SelectField label="Staff repair priority" value={priority} onChange={setPriority} options={['Low','Medium','High']}/>} {event&&<><Field label={event==='resolve'?'Repair summary':'Note or reason'} value={note} onChange={setNote} multiline required minLength={4} maxLength={2000} hint={event==='not_confirmed'?'An unconfirmed issue is not automatically a fake report.':event==='request_reopen'?'Explain why this same issue remains unresolved. A different fault requires a new on-site report.':undefined}/><Button type="submit" disabled={busy||!event}>{busy&&<Busy/>}Save update</Button></>}</form>}
 {admin&&m.main&&<div className="detail-section">
  <AlertDialog open={confirmDelete} onOpenChange={open=>{if(!busy)setConfirmDelete(open);}}>
   <AlertDialogTrigger asChild><Button variant="destructive" disabled={busy}>Delete request</Button></AlertDialogTrigger>
   <AlertDialogContent>
    <AlertDialogHeader><AlertDialogTitle>Delete {t.ticket_no}?</AlertDialogTitle>
     <AlertDialogDescription>This removes the request from the workspace and its reports. The record is retained for audit.</AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
     <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
     <AlertDialogAction variant="destructive" disabled={busy} onClick={event=>{event.preventDefault();void deleteRequest();}}>Delete request</AlertDialogAction>
    </AlertDialogFooter>
   </AlertDialogContent>
  </AlertDialog>
 </div>}
 <div className="detail-section"><h3>Activity timeline</h3>{data.events.length?<ol className="timeline">{data.events.map(e=><li className="timeline-item" key={e.id}><div className="trail-head"><strong>{e.action.replaceAll('_',' ')}</strong><span className="trail-who">{e.actor}</span><time className="measured" dateTime={new Date(e.created_at).toISOString()} title={ago(e.created_at)}>{stamp(e.created_at)}</time></div><p>{e.note}</p></li>)}</ol>:<p className="body-copy">Detailed updates are available to the reporter and authorised staff.</p>}</div></>}</div></SheetContent></Sheet>
}
