"use client";
import {useEffect,useState,useRef} from "react";
import {Alert,Box,Button,Chip,Divider,MenuItem,Card,CardHeader,CardContent,Stack,TextField,Typography} from "@mui/material";
import useRememberedExpansion from "../../src/lib/use-remembered-expansion";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import ExpandLessRoundedIcon from "@mui/icons-material/ExpandLessRounded";
import PhoneInTalkRoundedIcon from "@mui/icons-material/PhoneInTalkRounded";
import {collection,doc,onSnapshot,orderBy,query,limit,runTransaction} from "firebase/firestore";
import {db,auth} from "../../src/lib/firebase";
import {useAuthContext} from "../../src/context/auth-context";
import {PRIORITIES,priorityInfo,normalizePriority,operationalTicket,dispatchRole,contactCount} from "../../src/lib/service-ticket-priority";
import type {ServiceTicket} from "../../src/types/service-ticket";
type Contact={id:string;direction:"inbound"|"outbound";note:string;createdAt:string;createdByName:string};
const display=(s?:string|null)=>{const d=new Date(s||"");return Number.isFinite(d.getTime())?d.toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"—";};
export default function TicketDispatchPanel({ticketId,variant="drawer"}:{ticketId:string;variant?:"drawer"|"detail"}){
 const {appUser,authUser}=useAuthContext();
 const canEdit=dispatchRole(appUser?.role)&&appUser?.active!==false;
 const [ticket,setTicket]=useState<ServiceTicket|null>(null),[history,setHistory]=useState<Contact[]>([]),[error,setError]=useState(""),[retry,setRetry]=useState(0),[loading,setLoading]=useState(true),[historyReady,setHistoryReady]=useState(false);
 const [busy,setBusy]=useState(false),[logOpen,setLogOpen]=useState(false),[direction,setDirection]=useState<Contact["direction"]>("inbound"),[note,setNote]=useState("");
 const [historyExpanded,setHistoryExpanded]=useRememberedExpansion(authUser?.uid||"", `customer-contacts-${variant}`);
 const lock=useRef(false);
 function actor(){const uid=authUser?.uid;const name=[appUser?.displayName,authUser?.displayName,authUser?.email,appUser?.email].map(v=>String(v||"").trim()).find(v=>v&&!['system','system / legacy','unknown','unknown creator','dc flow','dcflow'].includes(v.toLowerCase()));const role=appUser?.role;if(!uid||!name||!role||appUser?.uid!==uid||auth.currentUser?.uid!==uid)throw new Error("Signed-in employee could not be verified.");return {uid,name,role};}

 useEffect(()=>{if(!canEdit||!authUser?.uid)return;setLoading(true);setHistoryReady(false);setError("");setTicket(null);setHistory([]);
 const a=onSnapshot(doc(db,"serviceTickets",ticketId),s=>{setTicket(s.exists()?({...s.data(),id:s.id} as ServiceTicket):null);setLoading(false);},e=>{setError(e.message);setLoading(false);});
 const b=onSnapshot(query(collection(db,"serviceTickets",ticketId,"customerContacts"),orderBy("createdAt","desc"),limit(30)),s=>{setHistory(s.docs.map(d=>({...d.data(),id:d.id} as Contact)));setHistoryReady(true);},e=>setError(e.message));
 return()=>{a();b();};},[ticketId,canEdit,authUser?.uid,retry]);
 async function perform(fn:()=>Promise<void>){if(lock.current||!canEdit||!authUser?.uid||auth.currentUser?.uid!==authUser.uid)return;lock.current=true;setBusy(true);setError("");try{await fn();}catch(e){setError(e instanceof Error?e.message:"Unable to save. Try again.");}finally{lock.current=false;setBusy(false);}}
 async function changePriority(value:string){const priority=normalizePriority(value);if(!priority)return;await perform(async()=>{const {uid,name,role}=actor();const r=doc(db,"serviceTickets",ticketId),event=doc(collection(r,"activity"));await runTransaction(db,async tx=>{const s=await tx.get(r);if(!s.exists()||!operationalTicket(s.data() as ServiceTicket))throw new Error("Ticket is no longer open.");if(normalizePriority(s.data().priority)===priority)return;const now=new Date().toISOString();tx.update(r,{priority,updatedAt:now,updatedByUid:uid,updatedByName:name,updatedByRole:role});tx.set(event,{type:"service_priority_changed",title:"Service priority changed",description:`${priorityInfo(s.data().priority).label} → ${priorityInfo(priority).label}`,createdAt:now,createdByUid:uid,createdByName:name,createdByRole:role});});});}
 async function log(){await perform(async()=>{const {uid,name,role}=actor();const r=doc(db,"serviceTickets",ticketId),c=doc(collection(r,"customerContacts"));await runTransaction(db,async tx=>{const s=await tx.get(r);if(!s.exists()||!operationalTicket(s.data() as ServiceTicket))throw new Error("Ticket is no longer open.");const now=new Date().toISOString();tx.set(c,{direction,note:note.trim(),createdAt:now,createdByUid:uid,createdByName:name});tx.update(r,{customerFollowUpCount:contactCount(s.data().customerFollowUpCount)+(direction==="inbound"?1:0),lastCustomerContactAt:now,lastCustomerContactByName:name,updatedAt:now,updatedByUid:uid,updatedByName:name,updatedByRole:role});});setLogOpen(false);setNote("");setDirection("inbound");});}
 if(!canEdit)return null;
 const open=!!ticket&&operationalTicket(ticket);
 return <Card variant="outlined" sx={{borderRadius:1.2,minWidth:0}}><CardHeader avatar={<PhoneInTalkRoundedIcon color="primary"/>} title={<Typography variant="h6" fontWeight={700}>Dispatch & Communication</Typography>}/><Divider/><CardContent><Stack spacing={1.5}>
 {error&&<Alert severity="error" action={<Button size="small" onClick={()=>setRetry(n=>n+1)}>Retry</Button>}>{error}</Alert>}
 {loading?<Typography color="text.secondary">Loading dispatch details…</Typography>:!ticket?<Typography>Ticket unavailable.</Typography>:<>
 <TextField select size="small" label="Service priority" InputLabelProps={{shrink:true}} SelectProps={{displayEmpty:true}} value={normalizePriority(ticket.priority)||""} disabled={!open||busy} onChange={e=>void changePriority(e.target.value)}><MenuItem value="" disabled>Unclassified — review needed</MenuItem>{PRIORITIES.map(p=><MenuItem key={p.value} value={p.value}>{p.label} — {p.description}</MenuItem>)}</TextField>
 <Typography variant="caption" sx={{color:priorityInfo(ticket.priority).color}}>{priorityInfo(ticket.priority).description} · Internal priority, not an ETA</Typography>
 <Divider/><Stack direction="row" alignItems="center" justifyContent="space-between"><Typography fontWeight={700}>Customer follow-ups</Typography><Chip size="small" label={`${contactCount(ticket.customerFollowUpCount)} inbound`}/></Stack>
 <Typography variant="body2" color="text.secondary">Last contact: {display(ticket.lastCustomerContactAt)}{ticket.lastCustomerContactByName?` · ${ticket.lastCustomerContactByName}`:""}</Typography>
 {open&&<Button variant="outlined" startIcon={<PhoneInTalkRoundedIcon/>} onClick={()=>setLogOpen(v=>!v)} disabled={busy}>Log customer contact</Button>}
 {open&&logOpen&&<Stack spacing={1}><TextField select size="small" label="Contact direction" value={direction} onChange={e=>setDirection(e.target.value as Contact["direction"])}><MenuItem value="inbound">Customer contacted us</MenuItem><MenuItem value="outbound">We contacted customer</MenuItem></TextField><TextField size="small" multiline minRows={2} label="Contact notes (optional)" value={note} inputProps={{maxLength:2000}} onChange={e=>setNote(e.target.value)}/><Stack direction="row" spacing={1}><Button variant="contained" disabled={busy} onClick={()=>void log()}>Save contact</Button><Button disabled={busy} onClick={()=>setLogOpen(false)}>Cancel</Button></Stack></Stack>}
 <Divider/><Button fullWidth color="inherit" aria-expanded={historyExpanded} onClick={()=>setHistoryExpanded(!historyExpanded)} sx={{justifyContent:"space-between",textTransform:"none",px:0,textAlign:"left"}} endIcon={historyExpanded?<ExpandLessRoundedIcon/>:<ExpandMoreRoundedIcon/>}>Customer contact history {historyReady?`(${history.length}${history.length===30?"+":""})`:""}</Button>{historyExpanded&&(!historyReady?<Typography variant="caption">Loading contacts…</Typography>:history.length===0?<Typography variant="body2" color="text.secondary">No contacts logged yet.</Typography>:<Stack spacing={1}>{history.map(c=><Box key={c.id} sx={{borderBottom:"1px solid",borderColor:"divider",pb:1}}><Typography variant="body2" fontWeight={600}>{c.direction==="inbound"?"Inbound":"Outbound"} · {c.createdByName}</Typography><Typography variant="caption" color="text.secondary">{display(c.createdAt)}</Typography>{c.note&&<Typography variant="body2" sx={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{c.note}</Typography>}</Box>)}</Stack>)}
 </>}
 </Stack></CardContent></Card>;
}
