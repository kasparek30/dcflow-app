'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Alert, Box, Button, Checkbox, Chip, Divider, FormControlLabel, LinearProgress, Paper, Stack, TextField, Typography } from '@mui/material';
import { auth } from '../../src/lib/firebase';
import { TPS_WEIGHTS, TPS_ENGINE_VERSION, type TPSInput, type TPSPolicy, type TPSResult, type TPSComponent } from '../../src/lib/tps-score';

type TicketView = {
  ticketId: string;
  ticketCode: string;
  revision: string;
  input: TPSInput;
  result: TPSResult;
  warnings: string[];
  policy: TPSPolicy;
  policyVersion: string | null;
  policyApproved: boolean;
  expectedMinutes: number | null;
  expectedSell: number | null;
  canEditMaterialCost: boolean;
  materialCostRecord: {updatedAt:string;updatedByName:string}|null;
  noMaterialsEvidence: boolean;
  invoiceSyncedAt: string | null;
  targetConfirmation: { confirmedAt?: string; confirmedByName?: string; note?: string } | null;
  previousSnapshot: { snapshotId: string; calculatedAt: string; status: string | null; score: number | null; stale: boolean } | null;
};
const labels: Record<TPSComponent,string> = { time:'Time vs Expected', labor:'Labor Performance', materials:'Material Performance', quality:'Quality / Callbacks' };
const statusLabels: Record<TPSResult['status'],string> = { scored:'Scored', provisional:'Provisional', pending:'Pending', excluded:'Excluded' };
const numeric = (v: number | null | undefined, suffix = '') => typeof v === 'number' && Number.isFinite(v) ? `${v.toLocaleString('en-US',{maximumFractionDigits:2})}${suffix}` : 'Not verified';
const money = (v: number | null | undefined) => typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('en-US',{style:'currency',currency:'USD'}) : 'Not verified';
const percent = (v: number | null | undefined) => typeof v === 'number' && Number.isFinite(v) ? numeric(v*100,'%') : 'Not verified';
const dateText = (v: string | null | undefined) => { if (!v) return 'Not recorded'; const d=new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleString(); };

async function request(uid: string, ticketId: string, body: Record<string,unknown>) {
  const user=auth.currentUser;
  if (!user || user.uid!==uid) throw new Error('Sign in again to use TPS.');
  const send=async(force:boolean)=>{
    const token=await user.getIdToken(force);
    if(auth.currentUser?.uid!==uid) throw new Error('Account changed. Reopen the ticket.');
    return fetch('/api/qbo/invoices/tps',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({...body,ticketId}),cache:'no-store'});
  };
  let res=await send(false);
  // Only explicit authentication rejection is retried. Never retry an ambiguous write failure.
  if(res.status===401) res=await send(true);
  const data=await res.json().catch(()=>null);
  if(auth.currentUser?.uid!==uid) throw new Error('Account changed. Reopen the ticket.');
  if(!res.ok||data?.ok!==true) throw new Error(`${typeof data?.error==='string'?data.error:'TPS request failed.'} (HTTP ${res.status})`);
  return data;
}
function parseView(data: any, ticketId: string): TicketView {
  const v=data?.view;
  if(!v || v.ticketId!==ticketId || typeof v.revision!=='string' || !v.revision || !v.input || !v.policy || !v.result || !v.result.metrics || !Array.isArray(v.result.parts) || !Array.isArray(v.result.blockers) || !Array.isArray(v.warnings) || !Object.prototype.hasOwnProperty.call(statusLabels,v.result.status)) throw new Error('Incomplete or invalid TPS response. Reload the ticket.');
  if(v.result.engineVersion!==TPS_ENGINE_VERSION || v.result.parts.length!==4 || new Set(v.result.parts.map((p: any)=>p?.key)).size!==4 || v.result.parts.some((p:any)=>!p||!Object.prototype.hasOwnProperty.call(labels,p.key)||typeof p.max!=='number'||!Number.isFinite(p.max)||p.max!==TPS_WEIGHTS[p.key as TPSComponent]||(p.points!==null&&(typeof p.points!=='number'||!Number.isFinite(p.points)||p.points<0||p.points>p.max)))) throw new Error('TPS breakdown is invalid. Reload the ticket.');
  if(v.result.status==='scored' ? typeof v.result.score!=='number'||!Number.isFinite(v.result.score)||v.result.score<0||v.result.score>100 : v.result.score!==null) throw new Error('TPS score response is invalid. Reload the ticket.');
  return v as TicketView;
}

/** Mount only for active management users. All reads/writes use the protected API.
 * The parent keys this component by account, ticket and local source changes.
 */
export default function TicketPerformanceCard({uid,ticketId,invoiced,sourceBusy}:{uid:string;ticketId:string;invoiced:boolean;sourceBusy:boolean}) {
  const [view,setView]=useState<TicketView|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [loadedAt,setLoadedAt]=useState<string|null>(null);
  const [estimate,setEstimate]=useState(false),[noMaterials,setNoMaterials]=useState(false),[note,setNote]=useState('');
  const [reviewOpen,setReviewOpen]=useState(false);
  const [materialCost,setMaterialCost]=useState(''),[confirmZero,setConfirmZero]=useState(false);
  const costCents=/^\d+(\.\d{1,2})?$/.test(materialCost.trim())?Math.round(Number(materialCost)*100):null;
  const validCost=costCents!==null&&Number.isSafeInteger(costCents)&&costCents>=0&&costCents<=10000000000&&(costCents!==0||confirmZero);
  const sequence=useRef(0), running=useRef(false);
  useEffect(()=>()=>{sequence.current++;running.current=false;},[]);
  const apply=(next:TicketView)=>{
    setMaterialCost(next.input.companyMaterialCost===null?'':String(next.input.companyMaterialCost));setConfirmZero(false);setView(next);setLoadedAt(new Date().toISOString());setEstimate(next.input.estimateConfirmed);setNoMaterials(next.input.noMaterialsConfirmed);setNote('');setReviewOpen(false);
  };
  async function run(action:'ticket_view'|'confirm_targets'|'save_material_cost'|'calculate_save') {
    if(running.current||sourceBusy||!invoiced) return;
    if(action!=='ticket_view'&&!view) return;
    if(action==='confirm_targets'&&(!canConfirm||!note.trim()||!reviewOpen)) return;
    if(action==='save_material_cost'&&(!view?.canEditMaterialCost||!validCost))return;
    if(action==='calculate_save'&&(!canSave||reviewOpen)) return;
    const id=++sequence.current;running.current=true;setBusy(true);setError('');setMessage('');
    // Capture only the server revision and management's explicit target decisions.
    const payload:Record<string,unknown>={action};
    if(action!=='ticket_view')payload.revision=view!.revision;
    if(action==='confirm_targets')Object.assign(payload,{estimateConfirmed:estimate,noMaterialsConfirmed:noMaterials,note:note.trim()});
    if(action==='save_material_cost')Object.assign(payload,{costCents,confirmZero});
    setView(null);setLoadedAt(null);setReviewOpen(false);
    let writeConfirmed=false;
    try {
      const data=await request(uid,ticketId,payload);
      if(sequence.current!==id)return;
      if(action==='ticket_view'){apply(parseView(data,ticketId));return;}
      writeConfirmed=true;
      setMessage(action==='confirm_targets'?'Target review saved.':action==='save_material_cost'?'Company material cost saved. Review the refreshed TPS and save the snapshot if needed.':data.unchanged?'This exact score snapshot was already saved.':'TPS snapshot saved.');
      const fresh=await request(uid,ticketId,{action:'ticket_view'});
      if(sequence.current===id)apply(parseView(fresh,ticketId));
    } catch(e) {
      if(sequence.current===id){setView(null);setError(`${e instanceof Error?e.message:'TPS request failed.'}${action==='ticket_view'?'':writeConfirmed?' The write succeeded, but the latest view could not be loaded. Reload TPS.':' Reload TPS to verify the current record before retrying.'}`);}
    } finally {if(sequence.current===id){running.current=false;setBusy(false);}}
  }
  const canConfirm=!!view&&view.input.eligibility==='billable';
  const estimateAvailable=!!view&&typeof view.expectedMinutes==='number'&&view.expectedMinutes>0;
  const noMaterialsAvailable=!!view&&view.noMaterialsEvidence&&(view.expectedSell===null||view.expectedSell===0)&&view.input.billingStatus==='verified'&&view.input.billedMaterialRevenue===0;
  const canSave=!!view&&view.policyApproved&&['billable','no_charge'].includes(view.input.eligibility);
  const result=view?.result;
  const notices=view?[...new Set([...view.result.blockers,...view.warnings])]:[];
  const metrics=view?[
    ['Recorded expected duration',numeric(view.input.expectedHours,' hrs')],['Primary confirmed worked hours',numeric(view.input.actualPrimaryHours,' hrs')],['Actual crew duration (net timer)',numeric(view.input.actualCrewDurationHours,' hrs')],['Combined employee hours',numeric(view.input.actualCrewHours,' hrs')],['Gross billed labor hours',numeric(view.input.grossBilledLaborHours,' hrs')],['Credit-adjusted labor hours',numeric(view.input.netBilledLaborHours,' hrs')],['Labor credits / discounts',money(view.input.laborCreditAmount)],['Invoice labor reference rate',money(view.input.laborReferenceRate)],['Effective labor rate',money(typeof view.input.netBilledLaborRevenue==='number'&&typeof view.input.grossBilledLaborHours==='number'&&view.input.grossBilledLaborHours>0?view.input.netBilledLaborRevenue/view.input.grossBilledLaborHours:null)],['Trips recovered from historical records',numeric(view.input.legacyRecoveredTrips)],['Net billed labor revenue',money(view.input.netBilledLaborRevenue)],['Company material cost',money(view.input.companyMaterialCost)],['Material gross profit / loss',money(view.result.metrics.materialGrossProfit)],['Material markup',percent(view.result.metrics.materialMarkup)],['Actual material revenue',money(view.input.billedMaterialRevenue)],['Equipment revenue',money(view.input.equipmentRevenue)],['Revenue before sales tax',money(view.input.revenueExcludingTax)],['Revenue per employee labor hour (info)',money(view.result.metrics.revenuePerCrewHour)],['Unrecovered labor hours',numeric(view.input.billingStatus==='verified'&&typeof view.input.actualPrimaryHours==='number'&&typeof view.input.netBilledLaborHours==='number'?Math.max(0,view.input.actualPrimaryHours-view.input.netBilledLaborHours):null,' hrs')],['Labor realization',percent(view.result.metrics.laborRealization)],['Material target recovery',percent(view.result.metrics.materialRecovery)],['Confirmed attributable callbacks',numeric(view.result.metrics.confirmedCallbacks)],['Unresolved callbacks',numeric(view.result.metrics.unresolvedCallbacks)],['Attributable rework duration',numeric(view.result.metrics.reworkHours,' hrs')],['Rework / original duration',percent(view.result.metrics.reworkRatio)],['Quality deduction',numeric(view.result.metrics.qualityPenalty,' pts')],['Estimated rework labor value',money(typeof view.result.metrics.reworkHours==='number'?view.result.metrics.reworkHours*150:null)]
  ]:[];
  return <Paper id="ticket-performance-score" variant="outlined" sx={{p:2,mb:2,scrollMarginTop:100}}><Stack spacing={2}>
    <Stack direction={{xs:'column',sm:'row'}} spacing={1} justifyContent="space-between" alignItems={{xs:'stretch',sm:'center'}}>
      <Box><Typography variant="h6" fontWeight={700}>Ticket Performance Score (TPS)</Typography><Typography variant="body2" color="text.secondary">Management only · 100-point score · Version 6.4</Typography></Box>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        <Button component={Link} href="/admin/tps-settings" size="small">TPS Settings</Button>
        <Button component={Link} href="/admin/tps-reports" size="small">TPS Reports</Button>
        <Button variant="outlined" disabled={busy||sourceBusy||!invoiced} onClick={()=>void run('ticket_view')}>{busy?'Working…':view?'Reload TPS':'Load TPS'}</Button>
      </Stack>
    </Stack>
    {!invoiced&&<Alert severity="info">TPS becomes available after verified billing closeout.</Alert>}
    {sourceBusy&&<Typography variant="body2" color="text.secondary">Ticket records are being updated. Reload TPS after the operation completes.</Typography>}
    {busy&&<LinearProgress/>}
    {error&&<Alert severity="error">{error}</Alert>}
    {message&&<Alert severity="success">{message}</Alert>}
    {!view&&!busy&&invoiced&&!error&&<Typography variant="body2" color="text.secondary">Scores save automatically after billing changes when policy and records permit. Load the current assessment; loading does not modify QuickBooks.</Typography>}
    {view&&result&&<>
      <Divider/>
      <Stack direction={{xs:'column',sm:'row'}} spacing={2} alignItems={{xs:'stretch',sm:'center'}}>
        <Box sx={{minWidth:170}}>
          <Chip size="small" label={statusLabels[result.status]} color={result.status==='scored'?'success':result.status==='provisional'?'warning':'default'}/>
          <Typography variant="h3" fontWeight={700} sx={{mt:1}}>{result.status==='scored'?`${numeric(result.score)} / 100`:'— / 100'}</Typography>
          <Typography variant="body2" color="text.secondary">{result.status==='provisional'?`${numeric(result.knownPoints)} points of ${result.evaluatedMax} evaluated; not an overall score.`:result.status==='excluded'?'Excluded from billable rankings.':result.status==='pending'?'Required data is not verified.':'Current assessment, not a permanent final grade.'}</Typography>
        </Box>
        <Stack spacing={1.25} sx={{flex:1,minWidth:0}}>{result.parts.map(p=><Box key={p.key}>
          <Stack direction="row" justifyContent="space-between" spacing={1}><Typography variant="body2" fontWeight={600}>{labels[p.key]}</Typography><Typography variant="body2">{p.points===null?'Pending':numeric(p.points)} / {p.max}</Typography></Stack>
          <LinearProgress variant="determinate" value={p.points===null?0:Math.min(100,Math.max(0,p.points/p.max*100))} color={p.points===null?'inherit':'primary'} sx={{height:7,borderRadius:5,opacity:p.points===null?0.35:1,mt:.5}} aria-label={labels[p.key]}/>
          <Typography variant="caption" color="text.secondary">{p.reason}</Typography>
        </Box>)}</Stack>
      </Stack>
      {!view.policyApproved&&<Alert severity="warning">Approve management scoring policy in TPS Settings before saving a snapshot.</Alert>}
      {notices.length>0&&<Alert severity={result.status==='excluded'?'info':'warning'}><Typography variant="body2" fontWeight={600}>Review / missing information</Typography>{notices.map(n=><Typography key={n} variant="body2" sx={{mt:.5}}>• {n}</Typography>)}</Alert>}
      {view.input.eligibility==='billable'&&<Paper variant="outlined" sx={{p:1.5}}><Stack spacing={1}>
        <Typography fontWeight={700}>Company Material Cost</Typography>
        <Typography variant="body2" color="text.secondary">Temporary admin entry: total cost of materials consumed on this ticket, including linked special orders once only. Use 0 only if verified. Does not change customer pricing or QuickBooks.</Typography>
        {view.materialCostRecord&&<Typography variant="caption" color="text.secondary">Last entered by {view.materialCostRecord.updatedByName} · {dateText(view.materialCostRecord.updatedAt)}</Typography>}
        {view.canEditMaterialCost?<>
          <Stack direction={{xs:'column',sm:'row'}} spacing={1} alignItems={{xs:'stretch',sm:'center'}}><TextField size="small" label="Total company cost ($)" value={materialCost} onChange={e=>{setMaterialCost(e.target.value);setConfirmZero(false);}} disabled={busy||sourceBusy} inputProps={{inputMode:'decimal'}}/><Button variant="contained" disabled={busy||sourceBusy||!validCost} onClick={()=>void run('save_material_cost')}>Save cost & recalculate</Button></Stack>
          {costCents===0&&<FormControlLabel control={<Checkbox checked={confirmZero} onChange={e=>setConfirmZero(e.target.checked)}/>} label="I confirm zero company material cost"/>}
        </>:<Typography variant="body2">{money(view.input.companyMaterialCost)} · Only an admin can edit this amount.</Typography>}
        <Typography variant="body2">Actual QBO materials (before tax): {money(view.input.billedMaterialRevenue)} · Gross profit/loss: {money(view.result.metrics.materialGrossProfit)}</Typography>
        {typeof view.result.metrics.materialMarkup==='number'&&view.result.metrics.materialMarkup<.10&&<Alert severity={view.result.metrics.materialMarkup<0?'error':'warning'}>{view.result.metrics.materialMarkup<0?'Materials sold below company cost.':'Material markup below 10% minimum.'}</Alert>}
      </Stack></Paper>}
      <Divider/>
      <Typography fontWeight={700}>Source metrics</Typography>
      <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'repeat(2,minmax(0,1fr))',lg:'repeat(3,minmax(0,1fr))'},gap:1}}>{metrics.map(([label,value])=><Box key={label} sx={{border:1,borderColor:'divider',borderRadius:1,p:1.25,minWidth:0}}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography fontWeight={600}>{value}</Typography></Box>)}</Box>
      <Typography variant="caption" color="text.secondary">Revenue is billed, not collected or profit. Labor credits affect ticket revenue recovery and do not by themselves prove technician inefficiency. Legacy trips may use verified elapsed timers rather than rounded modern closeout hours. Assessment loaded {dateText(loadedAt)}. QBO data last captured {dateText(view.invoiceSyncedAt)}. Use Refresh QBO Billing Data separately after invoice edits; reload TPS after any external changes.</Typography>
      {canConfirm&&<><Divider/><Stack direction={{xs:'column',sm:'row'}} alignItems={{xs:'stretch',sm:'center'}} justifyContent="space-between" spacing={1}><Box><Typography fontWeight={700}>Manager target review</Typography><Typography variant="body2" color="text.secondary">Estimate: {view.input.estimateConfirmed?'Accepted':'Review needed'} · No-materials evidence: {view.input.noMaterialsConfirmed?'Verified':'Not applicable / review if needed'}</Typography>{view.targetConfirmation&&<Typography variant="caption" color="text.secondary">Reviewed by {view.targetConfirmation.confirmedByName||'management'} on {dateText(view.targetConfirmation.confirmedAt)}. {view.targetConfirmation.note}</Typography>}</Box><Button variant="outlined" disabled={busy||sourceBusy} onClick={()=>{setEstimate(view.input.estimateConfirmed);setNoMaterials(view.input.noMaterialsConfirmed);setNote('');setReviewOpen(v=>!v);}}>{reviewOpen?'Cancel review':'Review scoring targets'}</Button></Stack>
        {reviewOpen&&<Paper variant="outlined" sx={{p:2}}><Stack spacing={1.5}>
          <Alert severity="info">Confirm the original recorded estimate only if it was a meaningful pre-work target. Do not set a target retrospectively to match actual hours. This review does not change the ticket estimate or invoice.</Alert>
          <FormControlLabel control={<Checkbox checked={estimate} disabled={busy||sourceBusy||(!estimateAvailable&&!estimate)} onChange={e=>setEstimate(e.target.checked)}/>} label={`Confirm recorded expected duration (${numeric(view.input.expectedHours,' hrs')})`}/>
          <FormControlLabel control={<Checkbox checked={noMaterials} disabled={busy||sourceBusy||(!noMaterialsAvailable&&!noMaterials)} onChange={e=>setNoMaterials(e.target.checked)}/>} label="Confirm no materials were used or billed"/>
          {!noMaterialsAvailable&&<Typography variant="caption" color="text.secondary">No-materials confirmation requires explicit completed-trip evidence and verified zero billed materials with no positive expected material sell.</Typography>}
          <TextField label="Review note (required)" value={note} onChange={e=>setNote(e.target.value)} multiline minRows={2} inputProps={{maxLength:2000}} disabled={busy||sourceBusy}/>
          <Button variant="contained" disabled={busy||sourceBusy||!note.trim()||(estimate&&!estimateAvailable)||(noMaterials&&!noMaterialsAvailable)} onClick={()=>void run('confirm_targets')}>Save target review</Button>
        </Stack></Paper>}
      </>}
      <Divider/>
      {view.previousSnapshot?<Alert severity={view.previousSnapshot.stale?'warning':'info'}>Last saved snapshot: {view.previousSnapshot.status==='scored'&&view.previousSnapshot.score!==null?`${numeric(view.previousSnapshot.score)} / 100`:view.previousSnapshot.status||'Unknown'} · {dateText(view.previousSnapshot.calculatedAt)}. {view.previousSnapshot.stale?'Outdated saved snapshot: current assessment uses the latest available sources. Save manually if needed.':'Matches the server sources at the time of this assessment.'}</Alert>:<Typography variant="body2" color="text.secondary">No saved TPS snapshot yet.</Typography>}
      <Stack direction={{xs:'column',sm:'row'}} spacing={1} alignItems={{xs:'stretch',sm:'center'}}>
        <Button variant="contained" disabled={busy||sourceBusy||!canSave||reviewOpen} onClick={()=>void run('calculate_save')}>{view.previousSnapshot?.stale?'Recalculate & Save TPS':'Save TPS Snapshot'}</Button>
        <Typography variant="caption" color="text.secondary">{result.status==='scored'?'Save this verified assessment.': 'Only complete scored tickets receive a numeric overall score. Pending, provisional or excluded snapshots are recorded without a final score.'} No payroll or invoice changes.</Typography>
      </Stack>
    </>}
  </Stack></Paper>;
}
