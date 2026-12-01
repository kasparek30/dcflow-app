'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {Alert,Box,Button,Checkbox,FormControlLabel,Paper,Stack,TextField,Typography} from '@mui/material';
import AppShell from '../../../components/AppShell';
import ProtectedPage from '../../../components/ProtectedPage';
import {useAuthContext} from '../../../src/context/auth-context';
import {auth} from '../../../src/lib/firebase';
import {TPS_WEIGHTS,type TPSPolicy} from '../../../src/lib/tps-score';
import {validPolicy} from '../../../src/lib/tps-source-inputs';
type Settings={policy:TPSPolicy;approved:boolean;revision:string;policyVersion:string|null;approvedAt:string|null;approvedByName:string|null;engineVersion:string};
async function request(body:Record<string,unknown>,uid:string) {
  const user=auth.currentUser;
  if(!user||user.uid!==uid) throw new Error('Sign in again.');
  const send=async(force:boolean)=>{
    const token=await user.getIdToken(force);
    if(auth.currentUser?.uid!==uid) throw new Error('Account changed; reopen settings.');
    return fetch('/api/qbo/invoices/tps',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(body),cache:'no-store'});
  };
  let res=await send(false);if(res.status===401)res=await send(true);
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data?.ok)throw new Error(`${data?.error||'TPS request failed.'} (HTTP ${res.status})`);
  return data;
}
function SettingsForm({uid}:{uid:string}) {
  const [settings,setSettings]=useState<Settings|null>(null);
  const [target,setTarget]=useState(''),[penalty,setPenalty]=useState(''),[note,setNote]=useState('');
  const [approve,setApprove]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState('');
  const seq=useRef(0);
  const apply=(s:Settings)=>{setSettings(s);setTarget(s.policy.revenuePerCrewHourTarget===null?'':String(s.policy.revenuePerCrewHourTarget));setPenalty(s.policy.callbackPenalty===null?'':String(s.policy.callbackPenalty));setNote('');setApprove(false);};
  const load=async()=>{const id=++seq.current;setBusy(true);setError('');try{const s=await request({action:'settings_view'},uid);if(seq.current===id)apply(s);}catch(e){if(seq.current===id){setSettings(null);setError(e instanceof Error?e.message:'Unable to load settings.');}}finally{if(seq.current===id)setBusy(false);}};
  useEffect(()=>{void load();return()=>{seq.current++;};},[uid]); // account-scoped component, discard stale responses
  const labels:Record<string,string>={time:'Time vs Expected',labor:'Labor Performance',materials:'Material Performance',revenue:'Revenue per Crew Hour',quality:'Quality / Callbacks'};
  const draft:TPSPolicy={revenuePerCrewHourTarget:target.trim()?Number(target):null,callbackPenalty:penalty.trim()?Number(penalty):null};
  const save=async()=>{if(!settings||busy||!approve||!validPolicy(draft)||!note.trim())return;const id=++seq.current;setBusy(true);setError('');setMessage('');try{await request({action:'save_settings',revision:settings.revision,...draft,note,approve:true},uid);if(seq.current!==id)return;setMessage('Scoring policy saved. Previously saved scores require recalculation.');const s=await request({action:'settings_view'},uid);if(seq.current===id)apply(s);}catch(e){if(seq.current===id)setError(e instanceof Error?e.message:'Unable to save settings.');}finally{if(seq.current===id)setBusy(false);}};
  return <Stack spacing={2}>
    <Box><Typography variant="h4" fontWeight={700}>TPS Settings</Typography><Typography color="text.secondary">Ticket Performance Score · Phase 3B</Typography></Box>
    <Stack direction="row" spacing={1}><Button component={Link} href="/admin">Back to Admin</Button><Button component={Link} href="/admin/tps-reports">TPS Reports</Button></Stack>
    {error&&<Alert severity="error">{error}</Alert>}{message&&<Alert severity="success">{message}</Alert>}
    <Paper variant="outlined" sx={{p:2}}><Stack spacing={2}>
      <Typography variant="h6">Scoring policy</Typography>
      <Typography color="text.secondary">The five scoring weights are fixed. Approve the crew-hour revenue target and callback penalty before saving any score.</Typography>
      <Stack spacing={1}>{Object.entries(TPS_WEIGHTS).map(([key,points])=><Stack key={key} direction="row" justifyContent="space-between"><Typography>{labels[key]}</Typography><Typography fontWeight={700}>{points} pts</Typography></Stack>)}</Stack>
      <Typography variant="body2" color="text.secondary">Time, labor, material recovery and crew revenue are proportional to their targets and capped at their weights. Quality starts at 20 and deducts approved penalties. No-charge tickets are excluded; incomplete inputs remain provisional. Revenue means billed revenue, not profit or cash collected.</Typography>
      {!settings&&!busy&&<Button variant="outlined" onClick={()=>void load()}>Retry settings</Button>}
      {busy&&<Typography color="text.secondary">Loading / saving…</Typography>}
      {settings&&<>
        <Alert severity={settings.approved?'success':'warning'}>{settings.approved?`Approved by ${settings.approvedByName||'management'} on ${settings.approvedAt||'recorded date'}.`:'No scoring policy approved yet. Example values are not defaults.'}</Alert>
        <TextField label="Revenue target per crew hour ($)" type="number" value={target} onChange={e=>{setTarget(e.target.value);setApprove(false);}} disabled={busy} helperText="Tax-exclusive revenue divided by all confirmed crew hours; not the customer hourly rate."/>
        <TextField label="Penalty per attributable callback (points)" type="number" value={penalty} onChange={e=>{setPenalty(e.target.value);setApprove(false);}} disabled={busy} helperText="0–20 points deducted from original work's quality score per manager-confirmed attributable callback."/>
        <TextField label="Approval note (required)" multiline minRows={2} value={note} onChange={e=>setNote(e.target.value)} disabled={busy} inputProps={{maxLength:2000}}/>
        <FormControlLabel control={<Checkbox checked={approve} onChange={e=>setApprove(e.target.checked)} disabled={busy}/>} label="I approve these settings and the five-category scoring policy for DCFlow."/>
        <Stack direction="row" spacing={1}><Button variant="contained" disabled={busy||!approve||!validPolicy(draft)||!note.trim()} onClick={()=>void save()}>Save approved policy</Button><Button disabled={busy} onClick={()=>void load()}>Reload</Button></Stack>
        <Typography variant="caption" color="text.secondary">Engine {settings.engineVersion}. Changes are versioned. No automatic payroll or compensation changes. Reports evaluate current stored inputs; QBO changes require invoice refresh.</Typography>
      </>}
    </Stack></Paper>
  </Stack>;
}
export default function TPSSettingsPage(){const {appUser,authUser,loading}=useAuthContext();const allowed=appUser?.role==='admin'||appUser?.role==='manager';return <ProtectedPage fallbackTitle="TPS Settings"><AppShell appUser={appUser}><Box sx={{p:{xs:2,md:3},maxWidth:800,mx:'auto'}}>{loading?<Typography>Loading…</Typography>:allowed&&authUser?.uid?<SettingsForm key={authUser.uid} uid={authUser.uid}/>:<Alert severity="error">TPS settings are restricted to administrators and managers.</Alert>}</Box></AppShell></ProtectedPage>}
