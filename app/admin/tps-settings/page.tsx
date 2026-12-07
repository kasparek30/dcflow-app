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
type Settings={equipmentItemIds?:string[];policy:TPSPolicy;approved:boolean;revision:string;policyVersion:string|null;approvedAt:string|null;approvedByName:string|null;engineVersion:string;};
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
  const [penalty,setPenalty]=useState('2'),[reworkPenalty,setReworkPenalty]=useState('10'),[note,setNote]=useState('');
  const [equipment,setEquipment]=useState('');
  const [approve,setApprove]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState('');
  const seq=useRef(0);
  const apply=(s:Settings)=>{setSettings(s);setEquipment((s.equipmentItemIds??[]).join(', '));setPenalty(String(s.policy.callbackPenalty??2));setReworkPenalty(String(s.policy.callbackReworkPenalty??10));setNote('');setApprove(false);};
  const load=async()=>{const id=++seq.current;setBusy(true);setError('');try{const s=await request({action:'settings_view'},uid);if(seq.current===id)apply(s);}catch(e){if(seq.current===id){setSettings(null);setError(e instanceof Error?e.message:'Unable to load settings.');}}finally{if(seq.current===id)setBusy(false);}};
  useEffect(()=>{void load();return()=>{seq.current++;};},[uid]); // account-scoped component, discard stale responses
  const labels:Record<string,string>={time:'Time vs Expected',labor:'Labor Performance',materials:'Material Performance',quality:'Quality / Callbacks'};
  const draft:TPSPolicy={callbackPenalty:penalty.trim()?Number(penalty):null,callbackReworkPenalty:reworkPenalty.trim()?Number(reworkPenalty):null};
  const save=async()=>{if(!settings||busy||!approve||!validPolicy(draft)||!note.trim())return;const id=++seq.current;setBusy(true);setError('');setMessage('');try{await request({action:'save_settings',revision:settings.revision,...draft,equipmentItemIds:equipment.split(/[,\s]+/).map(x=>x.trim()).filter(Boolean),note,approve:true},uid);if(seq.current!==id)return;setMessage('Scoring policy saved. Previously saved scores require recalculation.');const s=await request({action:'settings_view'},uid);if(seq.current===id)apply(s);}catch(e){if(seq.current===id)setError(e instanceof Error?e.message:'Unable to save settings.');}finally{if(seq.current===id)setBusy(false);}};
  return <Stack spacing={2}>
    <Box><Typography variant="h4" fontWeight={700}>TPS Settings</Typography><Typography color="text.secondary">Ticket Performance Score · Version 6.3</Typography></Box>
    <Stack direction="row" spacing={1}><Button component={Link} href="/admin">Back to Admin</Button><Button component={Link} href="/admin/tps-reports">TPS Reports</Button></Stack>
    {error&&<Alert severity="error">{error}</Alert>}{message&&<Alert severity="success">{message}</Alert>}
    <Paper variant="outlined" sx={{p:2}}><Stack spacing={2}>
      <Typography variant="h6">Scoring policy</Typography>
      <Typography color="text.secondary">The four scoring weights are fixed. Approve the two callback weights once for this scoring version. The proposed 2-point base and 10-point rework weights are prefilled; material scoring now requires an admin-confirmed company cost.</Typography>
      <Stack spacing={1}>{Object.entries(TPS_WEIGHTS).map(([key,points])=><Stack key={key} direction="row" justifyContent="space-between"><Typography>{labels[key]}</Typography><Typography fontWeight={700}>{points} pts</Typography></Stack>)}</Stack>
      <Typography variant="body2" color="text.secondary">Time and labor retain their previous formulas. Materials use actual QBO material revenue / (company cost × 1.30), capped at 25 points. Explicit zero cost and zero revenue earns full material points. Missing cost is pending. Revenue per employee labor hour is informational only. Quality starts at 20 and deducts base points per confirmed workmanship callback plus the rework weight multiplied by total callback net crew duration / original net crew duration. Total deduction is capped at 20. No-charge tickets are excluded; incomplete inputs remain provisional. Revenue means billed revenue, not profit or cash collected.</Typography>
      {!settings&&!busy&&<Button variant="outlined" onClick={()=>void load()}>Retry settings</Button>}
      {busy&&<Typography color="text.secondary">Loading / saving…</Typography>}
      {settings&&<>
        <Alert severity={settings.approved?'success':'warning'}>{settings.approved?`Approved by ${settings.approvedByName||'management'} on ${settings.approvedAt||'recorded date'}.`:'Version 6.3 policy not yet approved. Confirm both callback weights.'}</Alert>
        <TextField label="Penalty per attributable callback (points)" type="number" value={penalty} onChange={e=>{setPenalty(e.target.value);setApprove(false);}} disabled={busy} helperText="0–20 points per manager-confirmed attributable callback."/>
        <TextField label="Rework penalty per 100% of original duration (points)" type="number" value={reworkPenalty} onChange={e=>{setReworkPenalty(e.target.value);setApprove(false);}} disabled={busy} helperText="0–20 points per 100% rework; 10 means 1 point per 10% of original duration. Uses net timer minutes, not payroll or billed hours."/>
        <Typography variant="h6">QuickBooks equipment classification</Typography>
        <TextField label="Approved equipment item IDs" value={equipment} onChange={e=>{setEquipment(e.target.value);setApprove(false);}} disabled={busy} helperText="Comma-separated QBO item IDs for sewer machine, excavator, camera snake, etc. Open TPS on an affected ticket to see the unrecognized item ID. IDs 6 and 7 are reserved. Equipment is included in revenue, not labor or material scoring."/>
        <TextField label="Approval note (required)" multiline minRows={2} value={note} onChange={e=>setNote(e.target.value)} disabled={busy} inputProps={{maxLength:2000}}/>
        <FormControlLabel control={<Checkbox checked={approve} onChange={e=>setApprove(e.target.checked)} disabled={busy}/>} label="I approve these settings and the four-category scoring policy for DCFlow."/>
        <Stack direction="row" spacing={1}><Button variant="contained" disabled={busy||!approve||!validPolicy(draft)||!note.trim()} onClick={()=>void save()}>Save approved policy</Button><Button disabled={busy} onClick={()=>void load()}>Reload</Button></Stack>
        <Typography variant="caption" color="text.secondary">Engine {settings.engineVersion}. Changes are versioned. No automatic payroll or compensation changes. Reports evaluate current stored inputs; QBO changes require invoice refresh.</Typography>
      </>}
    </Stack></Paper>
  </Stack>;
}
export default function TPSSettingsPage(){const {appUser,authUser,loading}=useAuthContext();const allowed=appUser?.role==='admin'||appUser?.role==='manager';return <ProtectedPage fallbackTitle="TPS Settings"><AppShell appUser={appUser}><Box sx={{p:{xs:2,md:3},maxWidth:800,mx:'auto'}}>{loading?<Typography>Loading…</Typography>:allowed&&authUser?.uid?<SettingsForm key={authUser.uid} uid={authUser.uid}/>:<Alert severity="error">TPS settings are restricted to administrators and managers.</Alert>}</Box></AppShell></ProtectedPage>}
