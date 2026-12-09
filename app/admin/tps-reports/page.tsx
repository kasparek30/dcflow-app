'use client';
import {useMemo,useRef,useState,useEffect} from 'react';
import Link from 'next/link';
import {Alert,Box,Button,Chip,LinearProgress,MenuItem,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import AppShell from '../../../components/AppShell';
import ProtectedPage from '../../../components/ProtectedPage';
import {useAuthContext} from '../../../src/context/auth-context';
import {auth} from '../../../src/lib/firebase';
import {byLead,dateBounds,finalScore,summarize,type ReportPage,type ReportRow,type Cursor} from '../../../src/lib/tps-report';
import { emptyBulkRefreshCounts, addBulkRefreshCounts, type BulkRefreshCounts } from '../../../src/lib/tps-bulk-refresh';
import { loadFullTPSReport, displayedTPSRows, TPS_DISPLAY_PAGE_SIZE } from '../../../src/lib/tps-report-loader';
const fmt=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const dayFmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'short',day:'numeric'});
const centralDay=(d:Date)=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(v=>[v.type,v.value]));return `${p.year}-${p.month}-${p.day}`;};
const day=(d:string|null)=>d&&Number.isFinite(Date.parse(d))?dayFmt.format(new Date(d)):'—';
const num=(v:number|null|undefined,d=1)=>typeof v==='number'&&Number.isFinite(v)?v.toFixed(d):'—';
const pct=(v:number|null|undefined)=>typeof v==='number'&&Number.isFinite(v)?`${(v*100).toFixed(1)}%`:'—';
const money=(v:number|null|undefined)=>typeof v==='number'&&Number.isFinite(v)?fmt.format(v):'—';
const status=(r:ReportRow)=>r.error?'error':r.result?.status??'pending';
const leadKey=(r:ReportRow)=>r.primaryLeads.length===1?'uid:'+r.primaryLeads[0].uid:r.primaryLeads.length>1?'multiple':'unknown';
async function request(uid:string,body:Record<string,unknown>):Promise<ReportPage>{const user=auth.currentUser;if(!user||user.uid!==uid)throw new Error('Sign in again.');const send=async(force:boolean)=>{const token=await user.getIdToken(force);if(auth.currentUser?.uid!==uid)throw new Error('Account changed; reopen reports.');return fetch('/api/qbo/invoices/tps-reports',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(body),cache:'no-store'});};let res=await send(false);if(res.status===401)res=await send(true);const data=await res.json().catch(()=>null);if(!res.ok||!data?.ok||!Array.isArray(data.rows))throw new Error(`${data?.error||'Unable to load TPS reports.'} (HTTP ${res.status})`);if(auth.currentUser?.uid!==uid)throw new Error('Account changed; reopen reports.');return data as ReportPage;}
function Reports({uid}:{uid:string}){
 const [from,setFrom]=useState(()=>centralDay(new Date(Date.now()-29*86400000))),[to,setTo]=useState(()=>centralDay(new Date()));
 const [range,setRange]=useState<{from:string;to:string}|null>(null),[rows,setRows]=useState<ReportRow[]>([]),[visibleCount,setVisibleCount]=useState(TPS_DISPLAY_PAGE_SIZE),[policy,setPolicy]=useState<string|null>(null),[approved,setApproved]=useState(false),[scanned,setScanned]=useState(0),[asOf,setAsOf]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[lead,setLead]=useState('all'),[state,setState]=useState('all'),[sort,setSort]=useState('low');
 const seq=useRef(0);useEffect(()=>()=>{seq.current++;},[uid]);
 const bulkLock=useRef(false);
 const [bulkRunning,setBulkRunning]=useState(false),[bulkCounts,setBulkCounts]=useState<BulkRefreshCounts|null>(null),[bulkScanned,setBulkScanned]=useState(0),[bulkNote,setBulkNote]=useState(''),[bulkError,setBulkError]=useState(false);
 const reportLock=useRef(false);
 const load=async()=>{
  if(reportLock.current||bulkLock.current)return;
  const dates={from,to};try{dateBounds(dates.from,dates.to);}catch(e){setError(e instanceof Error?e.message:'Invalid dates.');return;}
  const id=++seq.current;reportLock.current=true;setBusy(true);setError('');setRows([]);setRange(null);setScanned(0);setPolicy(null);setApproved(false);setAsOf('');setLead('all');setState('all');setVisibleCount(TPS_DISPLAY_PAGE_SIZE);
  const active=()=>seq.current===id&&auth.currentUser?.uid===uid;
  try{
   const full=await loadFullTPSReport((next,expectedPolicy)=>request(uid,{...dates,...(next?{cursor:next,policyVersion:expectedPolicy}:{})}),n=>{if(active())setScanned(n);},active);
   if(!active())return;
   setRows(full.rows);setPolicy(full.policy);setApproved(full.approved);setRange(dates);setScanned(full.scanned);setAsOf(full.asOf);
  }catch(e){if(active())setError((e instanceof Error?e.message:'Unable to load report.')+' No partial report is shown. Run the report again.');}
  finally{reportLock.current=false;if(seq.current===id)setBusy(false);}
 };
 const filtered=useMemo(()=>rows.filter(r=>(lead==='all'||leadKey(r)===lead)&&(state==='all'||status(r)===state)),[rows,lead,state]);
 const summary=useMemo(()=>summarize(filtered,policy),[filtered,policy]);
 const groups=useMemo(()=>byLead(rows,policy),[rows,policy]);
 const groupDisplay=useMemo(()=>byLead(filtered,policy),[filtered,policy]);
 const ordered=useMemo(()=>[...filtered].sort((a,b)=>{if(sort==='new')return b.firstInvoicedAt.localeCompare(a.firstInvoicedAt);const av=finalScore(a,policy),bv=finalScore(b,policy);if(av===null&&bv===null)return b.firstInvoicedAt.localeCompare(a.firstInvoicedAt);if(av===null)return 1;if(bv===null)return -1;return sort==='high'?bv-av:av-bv;}),[filtered,sort,policy]);
 const visibleRows=useMemo(()=>displayedTPSRows(ordered,visibleCount),[ordered,visibleCount]);
 useEffect(()=>setVisibleCount(TPS_DISPLAY_PAGE_SIZE),[lead,state,sort]);
 const dirty=!!range&&(from!==range.from||to!==range.to);
 const refreshSaved=async()=>{
  if(busy||bulkLock.current||!range||dirty||!approved||!policy)return;
  if(!window.confirm('Recalculate previously saved TPS scores for the entire selected date range? Existing history and all source records will be preserved.'))return;
  bulkLock.current=true;const id=++seq.current,dates={...range},expectedPolicy=policy;
  let next:Cursor|null=null,counts=emptyBulkRefreshCounts(),total=0,complete=false;
  setBulkRunning(true);setBulkCounts(counts);setBulkScanned(0);setBulkNote('');setBulkError(false);setError('');
  try{
   do{
    if(seq.current!==id||auth.currentUser?.uid!==uid)throw new Error('Account or page changed.');
    const batch=await request(uid,{...dates,bulkRefresh:true,policyVersion:expectedPolicy,...(next?{cursor:next}:{})});
    if(seq.current!==id)return;
    if(!batch.refresh||batch.policyVersion!==expectedPolicy||!batch.approved)throw new Error('Invalid refresh response or scoring policy changed.');
    counts=addBulkRefreshCounts(counts,batch.refresh);total+=batch.scanned;
    setBulkCounts(counts);setBulkScanned(total);next=batch.next;
    if(next&&batch.scanned===0)throw new Error('Refresh did not advance; rerun the report.');
   }while(next&&total<240);
   complete=!next;
   setBulkNote(complete?'Selected date range processed. Successfully updated scores will count after the dashboard is refreshed.':'Stopped at 240 source records. Select narrower date ranges to process the remaining records.');
  }catch(e){if(seq.current===id){setBulkError(true);setBulkNote((e instanceof Error?e.message:'Refresh stopped.')+' Completed batches remain saved. Run again; current scores will be skipped.');}}
  finally{
   bulkLock.current=false;
   if(seq.current===id){setBulkRunning(false);await load();}
  }
 };
 const metrics=[{title:'First-time workmanship resolution',value:pct(summary.firstTimeResolutionRate),detail:`${summary.firstTimeResolved} of ${summary.resolutionKnown} original tickets with resolved callback attribution; as of now`},{title:'Confirmed rework duration',value:summary.reworkKnown?`${num(summary.reworkHours)} hrs`:'—',detail:`${summary.reworkKnown} of ${summary.callbackKnown} tickets have known confirmed rework duration; excludes pending attribution`},{title:'Estimated rework labor value',value:summary.reworkKnown?money(summary.reworkHours*150):'—',detail:'Net callback crew duration × $150/hr; not payroll or actual lost revenue'},{title:'Unrecovered labor hours',value:summary.laborCount?num(summary.unrecoveredHours):'—',detail:'Sum of positive worked-minus-credit-adjusted hours; no offset from overbilling other jobs'},{title:'Unrecovered labor value (estimate)',value:summary.laborCount?money(summary.unrecoveredHours*150):'—',detail:'At current $150/hr baseline; not payroll cost or net profit'},{title:'Average TPS',value:summary.average===null?'—':`${num(summary.average)} / 100`,detail:`${summary.scored} fully evaluated tickets`},{title:'Labor realization',value:pct(summary.laborRealization),detail:`${summary.laborCount} tickets · credit-adjusted labor hours / primary hours`},{title:'Material target recovery',value:pct(summary.materialRecovery),detail:`${summary.matCount} tickets with positive company cost; target = cost × 1.30`},{title:'Revenue / employee labor hour (info)',value:money(summary.revenuePerCrewHour),detail:`${summary.revenueCount} tickets · ${num(summary.crew)} matched employee hrs`},{title:'Attributable callbacks',value:String(summary.callbacks),detail:`${summary.callbackKnown} tickets with known review data; ${summary.callbackPending} pending reviews`},{title:'Requires review',value:String(summary.provisional+summary.pending+summary.errors),detail:`${summary.provisional} provisional · ${summary.pending} pending · ${summary.errors} errors`}];
 return <Stack spacing={2}>
  <Box><Typography variant="h4" fontWeight={700}>TPS Reports</Typography><Typography color="text.secondary">Ticket Performance Score · Management dashboard · Version 6.4</Typography></Box>
  <Stack direction="row" spacing={1} flexWrap="wrap"><Button component={Link} href="/admin">Back to Admin</Button><Button component={Link} href="/admin/tps-settings">TPS Settings</Button></Stack>
  <Paper variant="outlined" sx={{p:2}}><Stack spacing={2}>
   <Typography variant="h6">Report period</Typography><Typography variant="body2" color="text.secondary">First invoiced date (Central Time). Includes active, invoiced tickets with a recorded firstInvoicedAt date. Callback metrics follow the original ticket cohort and include confirmed callbacks to date, even if they occurred after the selected period. Older tickets without this field require remediation and are not included.</Typography>
   <Stack direction={{xs:'column',sm:'row'}} spacing={2}><TextField type="date" label="From" value={from} onChange={e=>setFrom(e.target.value)} InputLabelProps={{shrink:true}} disabled={busy||bulkRunning}/><TextField type="date" label="Through" value={to} onChange={e=>setTo(e.target.value)} InputLabelProps={{shrink:true}} disabled={busy||bulkRunning}/><Button variant="contained" disabled={busy||bulkRunning} onClick={()=>void load()}>{busy?'Evaluating…':'Run / refresh report'}</Button></Stack>
   {dirty&&<Alert severity="info">Dates changed. Run a new report to apply them.</Alert>}
   {error&&<Alert severity="error">{error}</Alert>}{busy&&<><LinearProgress/><Typography variant="body2" color="text.secondary">Evaluating entire date range · {scanned} source records scanned. Totals appear only after all pages finish.</Typography></>}
   {range&&<Typography variant="body2">{range.from} through {range.to} · {rows.length} tickets accounted for · {scanned} source records scanned · Entire date range evaluated</Typography>}
   {range&&!approved&&<Alert severity="warning">No approved scoring policy. Final TPS averages are unavailable until management approves settings.</Alert>}
   <Typography variant="caption" color="text.secondary">All source pages are evaluated before totals appear. Previously saved, fully verified scores are refreshed automatically; no invoices or payroll are changed. QuickBooks edits require Refresh QBO Billing Data first. Pages are evaluated separately, not a single accounting snapshot.</Typography>
  </Stack></Paper>
  <Paper variant="outlined" sx={{p:2}}><Stack spacing={1.5}>
   <Typography variant="h6">Score recovery (optional)</Typography>
   <Typography variant="body2" color="text.secondary">Previously saved, fully verified scores now update automatically when reports or the dashboard load. This manual recovery option is retained temporarily as a fallback. No changes to invoices, material costs, estimates, callbacks or payroll.</Typography>
   <Stack direction={{xs:'column',sm:'row'}} alignItems={{xs:'stretch',sm:'center'}} spacing={1}><Button variant="outlined" disabled={busy||bulkRunning||!range||dirty||!approved||!policy} onClick={()=>void refreshSaved()}>{bulkRunning?'Recalculating…':'Recalculate previously saved scores'}</Button><Typography variant="caption" color="text.secondary">{range&&!dirty?range.from+' through '+range.to:'Run the report for the desired dates first.'}</Typography></Stack>
   {bulkRunning&&<LinearProgress/>}
   {bulkCounts&&<Typography variant="body2">{bulkScanned} source records processed · {bulkCounts.updated} updated · {bulkCounts.current} already current · {bulkCounts.review} require review · {bulkCounts.unsaved} never saved · {bulkCounts.excluded} excluded · {bulkCounts.failed} failed</Typography>}
   {bulkNote&&<Alert severity={bulkError?'warning':bulkCounts?.failed?'warning':'info'}>{bulkNote}</Alert>}
   <Typography variant="caption" color="text.secondary">Up to 240 source records per run; keep this page open until finished. Reruns safely skip current scores. Never-saved tickets remain for manual review.</Typography>
  </Stack></Paper>
  {range&&<>
   <Paper variant="outlined" sx={{p:2}}><Stack spacing={2}><Stack direction={{xs:'column',md:'row'}} spacing={2}><TextField select label="Primary lead" value={lead} onChange={e=>setLead(e.target.value)} fullWidth><MenuItem value="all">All primary leads</MenuItem>{groups.map(g=><MenuItem key={g.key} value={g.key}>{g.name}</MenuItem>)}</TextField><TextField select label="Status" value={state} onChange={e=>setState(e.target.value)} fullWidth>{['all','scored','provisional','pending','excluded','error'].map(s=><MenuItem key={s} value={s}>{s==='all'?'All statuses':s}</MenuItem>)}</TextField><TextField select label="Sort tickets" value={sort} onChange={e=>setSort(e.target.value)} fullWidth><MenuItem value="low">Lowest final TPS first</MenuItem><MenuItem value="high">Highest final TPS first</MenuItem><MenuItem value="new">Newest invoiced first</MenuItem></TextField></Stack>
   <Typography variant="body2" color="text.secondary">Showing {visibleRows.length} of {filtered.length} matching tickets ({rows.length} in full date range). All summary metrics and technician breakdowns use the complete filtered dataset, regardless of table visibility. Ratios use matched verified totals.</Typography></Stack></Paper>
   <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'repeat(2,minmax(0,1fr))',lg:'repeat(3,minmax(0,1fr))'},gap:2}}>{metrics.map(m=><Paper key={m.title} variant="outlined" sx={{p:2}}><Typography color="text.secondary">{m.title}</Typography><Typography variant="h4" fontWeight={700}>{m.value}</Typography><Typography variant="caption" color="text.secondary">{m.detail}</Typography></Paper>)}</Box>
   <Alert severity="info">{summary.excluded} excluded no-charge tickets · {summary.stale} outdated saved snapshots · {summary.unsaved} not saved. Only currently complete, same-policy scores enter TPS averages. Last page evaluated: {asOf||'—'}.</Alert>
   <Paper variant="outlined" sx={{p:2}}><Typography variant="h6" gutterBottom>Primary technician breakdown</Typography><Typography variant="body2" color="text.secondary">Based on completed-trip primary lead, not today's assignment. Tickets with multiple primary leads remain in a separate group; no revenue or ticket counts are duplicated across technicians. Helper hours are included in the informational revenue metric, not TPS points. Not a compensation ranking.</Typography><TableContainer><Table size="small" sx={{minWidth:780}}><TableHead><TableRow>{['Primary lead','Tickets','Final scores','Avg TPS','Labor realization','Material target recovery','Revenue / employee hr (info)','Callbacks','Rework hrs','First-time resolution'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{groupDisplay.map(g=><TableRow key={g.key}><TableCell>{g.name}</TableCell><TableCell>{g.count}</TableCell><TableCell>{g.scored}</TableCell><TableCell>{num(g.average)}</TableCell><TableCell>{pct(g.laborRealization)}</TableCell><TableCell>{pct(g.materialRecovery)}</TableCell><TableCell>{money(g.revenuePerCrewHour)}</TableCell><TableCell>{g.callbacks} ({g.callbackKnown} known)</TableCell><TableCell>{g.reworkKnown?num(g.reworkHours):'—'}</TableCell><TableCell>{pct(g.firstTimeResolutionRate)} ({g.resolutionKnown} known)</TableCell></TableRow>)}</TableBody></Table></TableContainer>{!groupDisplay.length&&<Typography color="text.secondary" sx={{mt:2}}>No matching tickets loaded.</Typography>}</Paper>
   <Paper variant="outlined" sx={{p:2}}><Typography variant="h6" gutterBottom>Service tickets</Typography><TableContainer><Table size="small" sx={{minWidth:1100}}><TableHead><TableRow>{['Ticket / issue','First invoiced','Primary lead','Current TPS','Status / snapshot','Labor','Materials','Revenue / employee hr (info)','Callbacks / blockers'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{visibleRows.map(r=><TableRow key={r.ticketId}><TableCell><Button component={Link} href={`/service-tickets/${encodeURIComponent(r.ticketId)}`} size="small" sx={{textTransform:'none'}}>{r.ticketCode}</Button><Typography variant="caption" display="block">{r.issue}</Typography></TableCell><TableCell>{day(r.firstInvoicedAt)}</TableCell><TableCell>{r.primaryLeads.map(x=>x.name).join(', ')||'Unknown'}</TableCell><TableCell>{num(finalScore(r,policy))}</TableCell><TableCell><Stack spacing={.5} alignItems="flex-start"><Chip size="small" label={status(r)} color={status(r)==='scored'?'success':status(r)==='error'?'error':status(r)==='provisional'?'warning':'default'}/><Typography variant="caption">Snapshot: {r.snapshot}{r.calculatedAt?` · ${day(r.calculatedAt)}`:''}</Typography><Typography variant="caption">QBO sync: {day(r.invoiceSyncedAt)}</Typography></Stack></TableCell><TableCell>{pct(r.result?.metrics.laborRealization)}</TableCell><TableCell>{pct(r.result?.metrics.materialRecovery)}<Typography variant="caption" display="block">Cost: {money(r.input?.companyMaterialCost)} · Billed: {money(r.input?.billedMaterialRevenue)}</Typography><Typography variant="caption" display="block">Equipment revenue: {money(r.input?.equipmentRevenue)}</Typography><Typography variant="caption" display="block" color={typeof r.result?.metrics.materialGrossProfit==='number'&&r.result.metrics.materialGrossProfit<0?'error.main':'text.secondary'}>Gross profit/loss: {money(r.result?.metrics.materialGrossProfit)}</Typography><Typography variant="caption" display="block" color={typeof r.result?.metrics.materialMarkup==='number'&&r.result.metrics.materialMarkup<.10?'warning.main':'text.secondary'}>Markup: {pct(r.result?.metrics.materialMarkup)}</Typography></TableCell><TableCell>{money(r.result?.metrics.revenuePerCrewHour)}</TableCell><TableCell><Typography variant="body2">{r.result?.metrics.confirmedCallbacks??'—'} attributable · {r.result?.metrics.unresolvedCallbacks??'—'} pending</Typography><Typography variant="caption" display="block">Rework: {num(r.result?.metrics.reworkHours)} hrs · quality deduction: {num(r.result?.metrics.qualityPenalty)} pts</Typography>{(r.error?[r.error]:r.result?.blockers??[]).map((x,i)=><Typography key={i} variant="caption" display="block" color="text.secondary">{x}</Typography>)}</TableCell></TableRow>)}</TableBody></Table></TableContainer>{!ordered.length&&<Typography color="text.secondary" sx={{mt:2}}>No matching tickets loaded.</Typography>}</Paper>
   {visibleCount<ordered.length&&<Button variant="outlined" disabled={busy||bulkRunning||dirty} onClick={()=>setVisibleCount(n=>n+TPS_DISPLAY_PAGE_SIZE)}>Show next {Math.min(TPS_DISPLAY_PAGE_SIZE,ordered.length-visibleCount)} tickets</Button>}
  </>}
 </Stack>;
}
export default function TPSReportsPage(){const {appUser,authUser,loading}=useAuthContext();const allowed=appUser?.role==='admin'||appUser?.role==='manager';return <ProtectedPage fallbackTitle="TPS Reports"><AppShell appUser={appUser}><Box sx={{p:{xs:2,md:3},maxWidth:1600,mx:'auto'}}>{loading?<Typography>Loading…</Typography>:allowed&&authUser?.uid?<Reports key={authUser.uid} uid={authUser.uid}/>:<Alert severity="error">TPS reports are restricted to administrators and managers.</Alert>}</Box></AppShell></ProtectedPage>}
