export function OfficePhone(){
 return <a href="tel:+918026146829">080-26146829</a>;
}

export default function UrgentHelp({instructions}:{instructions?:string}){
 const campusNote=instructions?.trim();
 return <span className="urgent-help">
  <span>For immediate danger, call <a href="tel:112">112 Emergency services</a>.</span>
  <span>BMSIT college office <OfficePhone/></span>
  {campusNote&&campusNote!=='Contact your site security or reception.'&&<span>{campusNote}</span>}
 </span>;
}
