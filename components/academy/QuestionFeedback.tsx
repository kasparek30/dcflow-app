'use client';
import {useState} from 'react';
import {Alert,Button,Collapse,MenuItem,Stack,TextField} from '@mui/material';
import {academyRequest} from './client';
export default function QuestionFeedback({date,questionId}:{date:string;questionId:string}){
 const [open,setOpen]=useState(false);const [reason,setReason]=useState('');const [note,setNote]=useState('');const [busy,setBusy]=useState(false);const [sent,setSent]=useState(false);const [error,setError]=useState('');
 const submit=async()=>{setBusy(true);setError('');try{await academyRequest('reportQuestion',{date,questionId,reason,note});setSent(true);setOpen(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 return <Stack spacing={1} sx={{mt:1,alignItems:'flex-start'}}>{sent?<Alert severity="success">Report received. Thank you.</Alert>:<><Button size="small" onClick={()=>setOpen(v=>!v)} disabled={busy}>{open?'Cancel report':'Report an issue with this question'}</Button><Collapse in={open} sx={{width:'100%'}}><Stack spacing={1}>{error&&<Alert severity="error">{error}</Alert>}<TextField select fullWidth size="small" label="Reason" value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}>{['Incorrect answer','Unclear wording','Source or code edition','Other'].map(r=><MenuItem key={r} value={r}>{r}</MenuItem>)}</TextField><TextField fullWidth label="Details (optional)" multiline minRows={2} value={note} disabled={busy} onChange={e=>setNote(e.target.value.slice(0,1000))}/><Button disabled={busy||!reason} variant="outlined" onClick={()=>void submit()}>Send report</Button></Stack></Collapse></>}</Stack>;
}
