export interface TourCandidate {
 id:string; calendar:string; code:string; arrival:string|null; departure:string|null;
}
export function matchTourDraft(input:{calendar:string;code:string|null;arrival:string|null;departure:string|null}, candidates:TourCandidate[], scanComplete:boolean){
 const normalize=(s:string)=>s.normalize("NFKC").trim().toUpperCase();
 const code=normalize(input.code??"");
 const scoped=candidates.filter(c=>c.calendar===input.calendar);
 const matches=scoped.flatMap(c=>{
  const sameCode=!!code&&normalize(c.code)===code;
  const sameDates=!!input.arrival&&!!input.departure&&c.arrival===input.arrival&&c.departure===input.departure;
  if(!sameCode&&!sameDates)return [];
  return [{id:c.id,calendar:c.calendar,code:c.code,arrival:c.arrival,departure:c.departure,reason:sameCode?(sameDates?"code_and_dates":"code"):"dates_only"}];
 });
 return {status:matches.length?"review_candidates":!scanComplete||!code?"inconclusive":"no_match_in_scan",matches,scanComplete,requiresConfirmation:true};
}
