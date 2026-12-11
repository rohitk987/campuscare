'use client';
import {useState} from 'react';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {AlertDialog,AlertDialogContent,AlertDialogHeader,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction} from '@/components/ui/alert-dialog';
import {Button} from '@/components/ui/button';
import {Switch} from '@/components/ui/switch';
import {api,Field,SelectField,Busy,getPosition} from './ui';
import {studentListStatus} from './access-client';
import {BMSIT_SITE_DEFAULT,CAMPUS_BUILDINGS,campusBuildingNamed} from '@/lib/campus';
import {mapOutline} from '@/lib/footprints';
import HostelOutline from './hostel-outline';
import {compareFloorNames,facilityKinds,facilityLabels,isFacultyFacility} from '@/lib/facilities';
import {toast} from 'sonner';
import type {AdminDialogConfig,Organisation,Site,Workspace} from '@/lib/models';
type AdminForm={name:string;type:string;latitude:string|number;longitude:string|number;radius:string|number;enabled:boolean;siteId:string;buildingId:string;floorId:string;kind:string;facultyOnly:boolean;faculty:boolean;private:boolean;email:string;role:string;site_scope:string;active:boolean};
type AdminDialogProps={config:AdminDialogConfig;org:Organisation;workspace:Workspace;onClose:()=>void;onSaved:(result:Record<string,unknown>)=>Promise<void>};
export default function AdminDialog({config,org,workspace,onClose,onSaved}:AdminDialogProps){
 const type=config.type,original=config.record||{};const [v,setV]=useState<AdminForm>({...original,name:original.name||'',type:'College',latitude:original.latitude??'',longitude:original.longitude??'',radius:original.radius||(type==='building'?35:150),enabled:!!original.enabled,siteId:original.site_id||workspace.sites[0]?.id||'',buildingId:config.buildingId||original.building_id||workspace.buildings[0]?.id||'',floorId:config.floorId||'',kind:original.kind||'other',facultyOnly:!!original.faculty_only,faculty:!!original.faculty,private:!!original.private,email:original.email||'',role:original.role||'reporter',site_scope:original.site_scope||'*',active:original.active!==0});
 const [outlineChoice,setOutlineChoice]=useState(original.footprint_key||'');
 const campus=type==='building'?campusBuildingNamed(v.name):undefined;
 const footprintKey=outlineChoice||(!original.id?campus?.outlineKey:undefined);
 const outline=mapOutline(footprintKey);
 const editing=type==='member'&&!!original.id;
 const [busy,setBusy]=useState(false),[error,setError]=useState('');const set=(k:keyof AdminForm)=>(value:string|boolean)=>setV(previous=>({...previous,[k]:value}));
 // Set when a reporter being saved is not cleared by the student list; the administrator decides in a popup before anything is saved.
 const [listCheck,setListCheck]=useState<{status:'none'|'inactive';email:string}|null>(null);
 async function saveMember(directSignIn?:boolean,message?:string){
  const choice=directSignIn===undefined?{}:{direct_sign_in:directSignIn};
  const result=editing?await api('update_member',{orgId:org.id,memberId:original.id,role:v.role,site_scope:v.site_scope,active:v.active,...(v.faculty||original.faculty?{faculty:v.faculty}:{}),...choice}):await api('invite_member',{orgId:org.id,name:v.name,email:v.email,role:v.role,site_scope:v.site_scope,...(v.faculty?{faculty:true}:{}),...choice});
  await onSaved(result);toast.success(message||(editing?'Access updated.':'Member approved. They can join using this email.'));onClose();
 }
 async function decide(directSignIn?:boolean,message?:string){setListCheck(null);setBusy(true);setError('');try{await saveMember(directSignIn,message);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const titles:Record<AdminDialogConfig['type'],string>={organisation:'Create a workspace',site:original.id?'Edit site boundary':'Add a site',building:original.id?'Edit building boundary':'Add a building or zone',location:original.id?'Edit facility':'Add facility',floor:original.id?'Edit floor':'Add floor',member:editing?'Change access':'Approve a member'};
 async function save(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');try{let result:Record<string,unknown>={};
 if(type==='organisation')result=await api('create_org',{name:v.name,type:v.type});
 if(type==='site'||type==='building'){
  if(!outline&&((v.latitude==='')!==(v.longitude==='')||(type==='site'&&v.latitude==='')))throw new Error('Enter both coordinates.');
  result=await api(type==='site'?'save_site':'save_building',{
   orgId:org.id,id:original.id,name:v.name,siteId:v.siteId,
   latitude:outline||v.latitude===''?null:Number(v.latitude),longitude:outline||v.longitude===''?null:Number(v.longitude),
   radius:Number(v.radius),enabled:v.enabled,...(footprintKey?{footprintKey}:{}),
  });
 }
 if(type==='floor')result=await api('save_floor',{orgId:org.id,id:original.id,buildingId:v.buildingId,name:v.name});
 if(type==='location'){
  if(!v.floorId)throw new Error('Select a floor.');
  result=await api('save_location',{orgId:org.id,id:original.id,buildingId:v.buildingId,name:v.name,floorId:v.floorId,kind:v.kind,faculty_only:v.facultyOnly,private:v.private});
 }
 if(type==='member'){
  // Reporters normally sign in through Student access, so check the list before saving one who can sign in.
  if(v.role==='reporter'&&!v.faculty&&(!editing||v.active)){const email=(editing?original.email:v.email)||'',status=await studentListStatus(email);if(status!=='active'){setListCheck({status,email});return;}}
  await saveMember();return;
 }
 await onSaved(result);toast.success('Saved successfully.');onClose();
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function locate(){setBusy(true);setError('');try{const p=await getPosition();setV(previous=>({...previous,latitude:p.latitude.toFixed(6),longitude:p.longitude.toFixed(6)}));toast.info('Coordinates filled. Confirm that this is the intended site before saving.');}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const done=(approved:string,updated=approved)=>editing?'Access updated. '+updated:'Member approved. '+approved;
 const popup=listCheck&&<AlertDialog open onOpenChange={o=>!o&&setListCheck(null)}><AlertDialogContent>{listCheck.status==='none'?<>
  <AlertDialogHeader><AlertDialogTitle>Not on the student list</AlertDialogTitle><AlertDialogDescription>{listCheck.email} has no Student access record. Reporters usually sign in because their batch is added there. Do you want to let this person sign in anyway?{editing&&original.direct_sign_in?' Right now they can sign in without it.':''}</AlertDialogDescription></AlertDialogHeader>
  <p className="body-copy">You can change this later with Change access.</p>
  <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction variant="outline" onClick={()=>decide(false,done('They can sign in once they are added in Student access.'))}>Student list only</AlertDialogAction><AlertDialogAction onClick={()=>decide(true,done('They can sign in with this email.','They can sign in without being on the student list.'))}>Let them sign in</AlertDialogAction></AlertDialogFooter>
 </>:<>
  <AlertDialogHeader><AlertDialogTitle>Their student record is not active</AlertDialogTitle><AlertDialogDescription>{listCheck.email} is on the student list, but the record does not allow sign-in right now: they may have graduated, or their batch is switched off or outside its dates. The student record always decides, so they cannot sign in until it is active again in Student access.</AlertDialogDescription></AlertDialogHeader>
  <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={()=>decide()}>Save anyway</AlertDialogAction></AlertDialogFooter>
 </>}</AlertDialogContent></AlertDialog>;
 return <><Dialog open onOpenChange={o=>!o&&!busy&&onClose()}><DialogContent className="sm:max-w-xl max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{titles[type]}</DialogTitle><DialogDescription>{editing?`${original.email}`:type==='member'?'Approve the email they will use to sign in. No invitation email is sent.':type==='organisation'?'Your users, locations and complaints stay in this workspace.':'Configure the physical spaces where members can report issues.'}</DialogDescription></DialogHeader><form onSubmit={save} className="space-y-4">{error&&<div role="alert" className="error-box">{error}</div>}{!editing&&<Field label={type==='member'?'Full name':type==='location'?'Facility name':type==='floor'?'Floor name':'Name'} value={v.name} onChange={set('name')} required maxLength={200}/>}{type==='organisation'&&<SelectField label="Organisation type" value={v.type} onChange={set('type')} options={['College','School','Office','Residential','Other']}/>}
 {type==='member'&&<>{!editing&&<Field label="Approved sign-in email" type="email" value={v.email} onChange={set('email')} required/>}<div className="form-grid"><SelectField label="Role" value={v.role} onChange={set('role')} options={[{value:'reporter',label:'Reporter'},{value:'verifier',label:'Verifier'},{value:'technician',label:'Maintenance worker'},...(workspace.member?.main?[{value:'admin',label:'Organisation admin'}]:[])]}/><SelectField label="Site access" value={v.site_scope} onChange={set('site_scope')} options={[{value:'*',label:'All sites'},...workspace.sites.map((s:Site)=>({value:s.id,label:s.name}))]}/></div>{!workspace.member?.main&&<p className="footnote">Only the main admin can appoint administrators.</p>}<div className="switch-row"><div><strong>Faculty member</strong><p className="body-copy">Allows this approved college email to sign in and report in faculty-only facilities.</p></div><Switch checked={v.faculty} onCheckedChange={set('faculty')} aria-label="Faculty member"/></div>{editing?<div className="switch-row"><div><strong>Can sign in</strong><p className="body-copy">Turn off to remove their access. Their complaint history is kept.</p></div><Switch checked={v.active} onCheckedChange={set('active')} aria-label="Can sign in"/></div>:<p className="body-copy">Only @bmsit.in and @bmsit.ac.in addresses are accepted. New members automatically receive reporter access; add staff access here before their first sign-in.</p>}</>}
 {type==='building'&&!original.id&&<SelectField label="Site" value={v.siteId} onChange={set('siteId')} options={workspace.sites.map((s:Site)=>({value:s.id,label:s.name}))}/>}
 {type==='building'&&!original.id&&<SelectField label="Campus building preset" value={campus?.key??''} placeholder="Choose a preset or enter a name" onChange={key=>{
  const preset=CAMPUS_BUILDINGS.find(building=>building.key===key);
  if(!preset)return;
  setOutlineChoice('');setV(previous=>({...previous,name:preset.name,latitude:'',longitude:'',radius:preset.radius}));
 }} options={CAMPUS_BUILDINGS.filter(preset=>!workspace.buildings.some(building=>campusBuildingNamed(building.name)?.key===preset.key)).map(preset=>({value:preset.key,label:preset.name}))}/>}
 {type==='site'&&!original.id&&<Button type="button" variant="outline" onClick={()=>setV(previous=>({...previous,...BMSIT_SITE_DEFAULT}))}>Use BMSIT campus map</Button>}
 {type==='building'&&campus?.hostel&&<HostelOutline name={campus.name} selected={outlineChoice} onSelect={setOutlineChoice} buildings={workspace.buildings} buildingId={original.id}/>}
 {type==='building'&&outline&&<div className="notice">
  <strong>Mapped building outline</strong><p>QR reports use this outline from <a className="button-link" href={`https://www.openstreetmap.org/${outline.source}`} target="_blank" rel="noreferrer">OpenStreetMap</a>.</p>
 </div>}
 {type==='building'&&!outline&&campus?.outlineKey&&<Button type="button" variant="outline" onClick={()=>setOutlineChoice(campus.outlineKey!)}>Use mapped outline</Button>}
 {(type==='site'||type==='building'&&!outline&&!campus?.hostel)&&<>
  <div className="notice">{type==='site'?'Set the site area for reports started without a QR code.':'Map this building with a centre and radius, or leave it unmapped while you add floors and facilities.'}</div>
  <div className="form-grid">
   <Field label="Latitude" type="number" step="any" min={-90} max={90} value={v.latitude} onChange={set('latitude')} required={type==='site'}/>
   <Field label="Longitude" type="number" step="any" min={-180} max={180} value={v.longitude} onChange={set('longitude')} required={type==='site'}/>
   <Field label="Radius in metres" type="number" min={type==='site'?10:5} max={type==='site'?5000:1000} value={v.radius} onChange={set('radius')} required/>
   <div className="field self-end"><Button type="button" variant="outline" onClick={locate} disabled={busy}>Use current position</Button></div>
  </div>
  {type==='site'&&<div className="switch-row"><div><strong>Enable reporting at this site</strong></div><Switch checked={v.enabled} onCheckedChange={set('enabled')} aria-label="Enable reporting"/></div>}
 </>}
 {type==='location'&&<>
  <SelectField label="Floor" value={v.floorId} onChange={set('floorId')} options={(workspace.floors??[]).filter(f=>f.building_id===v.buildingId).sort((a,b)=>compareFloorNames(a.name,b.name)).map(f=>({value:f.id,label:f.name}))}/>
  <SelectField label="Facility type" value={v.kind} onChange={kind=>setV(previous=>({...previous,kind,facultyOnly:isFacultyFacility(kind)||previous.facultyOnly,private:kind==='washroom'||previous.private}))} options={facilityKinds.map(kind=>({value:kind,label:facilityLabels[kind]}))}/>
  <div className="switch-row"><div><strong>Faculty only</strong><p className="body-copy">Only approved faculty can report here. Authorised staff can handle the reports.</p></div><Switch checked={v.facultyOnly||isFacultyFacility(v.kind)} disabled={isFacultyFacility(v.kind)} onCheckedChange={set('facultyOnly')} aria-label="Faculty only"/></div>
  <div className="switch-row"><div><strong>Private reports</strong><p className="body-copy">Only the reporter and authorised staff can view these complaints.</p></div><Switch checked={v.private||v.facultyOnly} disabled={v.facultyOnly} onCheckedChange={set('private')} aria-label="Private reports"/></div>
 </>}
 <div className="form-actions"><Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" disabled={busy}>{busy&&<Busy/>}{type==='organisation'?'Create workspace':type==='member'&&!editing?'Approve member':'Save'}</Button></div></form></DialogContent></Dialog>{popup}</>
}
