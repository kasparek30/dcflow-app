"use client";
import {useEffect,useRef,useState} from "react";
import {Box,Typography,Stack} from "@mui/material";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import {loadGoogleMaps} from "./ServiceTicketMap";
// Same Maps JavaScript API / geocoder already used by the service ticket map.
const cache = new Map<string,{lat:number;lng:number;approximate:boolean}>();
export default function RegionalLocationPreview({address,href}:{address:string;href:string}) {
 const container=useRef<HTMLDivElement|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"unavailable">("loading");
 const [approximate,setApproximate]=useState(false);
 useEffect(()=>{let disposed=false;let marker:any;let listener:any;let map:any;setState("loading");setApproximate(false);
 const timeout=window.setTimeout(()=>{if(!disposed){disposed=true;setState("unavailable");}},12000);
 async function init(){try{const maps=await loadGoogleMaps();if(disposed||!container.current)return;
 const key=address.trim().toLowerCase();let location=cache.get(key);
 if(!location){const result=await new maps.Geocoder().geocode({address,region:"US"});if(disposed)return;const first=result.results?.[0];const point=first?.geometry?.location;
 if(!point||first.partial_match||!first.types?.some((type:string)=>["street_address","premise","subpremise"].includes(type)))throw new Error("Address not matched");location={lat:point.lat(),lng:point.lng(),approximate:first.geometry.location_type!=="ROOFTOP"};if(cache.size>=100)cache.delete(cache.keys().next().value!);cache.set(key,location);}
 if(disposed||!container.current)return;
 map=new maps.Map(container.current,{center:location,zoom:10,disableDefaultUI:true,gestureHandling:"none",keyboardShortcuts:false,clickableIcons:false,draggableCursor:"pointer"});
 marker=new maps.Marker({map,position:location,title:"Service location"});
 // Include La Grange plus the service location; keep a regional view even when the address is in town.
 const bounds=new maps.LatLngBounds();bounds.extend({lat:29.9055-.075,lng:-96.8766-.10});bounds.extend({lat:29.9055+.075,lng:-96.8766+.10});bounds.extend(location);map.fitBounds(bounds,10);
 const open=()=>window.open(href,"_blank","noopener,noreferrer");listener=map.addListener("click",open);marker.addListener("click",open);setApproximate(location.approximate);window.clearTimeout(timeout);setState("ready");
 }catch{window.clearTimeout(timeout);if(!disposed)setState("unavailable");}}
 void init();return()=>{disposed=true;window.clearTimeout(timeout);listener?.remove();marker?.setMap(null);};},[address,href]);
 if(state==="unavailable")return <Typography variant="caption" color="text.secondary">Map preview unavailable. Use the service address link to open Google Maps.</Typography>;
 return <Box sx={{border:"1px solid",borderColor:"divider",borderRadius:1.2,overflow:"hidden"}}><Box sx={{position:"relative",height:144}}><Box ref={container} sx={{width:"100%",height:"100%",bgcolor:"background.default"}}/>{state==="loading"&&<Typography variant="caption" sx={{position:"absolute",top:10,left:10,p:1,bgcolor:"background.paper"}}>Loading service area…</Typography>}</Box><Stack direction="row" justifyContent="space-between" alignItems="center" gap={1} sx={{px:1,py:.75}}><Typography variant="caption" color="text.secondary">{approximate?"Approximate service location":"Regional service location"}</Typography><Typography component="a" variant="caption" href={href} target="_blank" rel="noopener noreferrer" sx={{color:"primary.light",display:"inline-flex",gap:.5,alignItems:"center"}}>Open map <OpenInNewRoundedIcon sx={{fontSize:13}}/></Typography></Stack></Box>;
}
