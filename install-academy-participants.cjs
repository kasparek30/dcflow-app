const fs=require('node:fs');
const path=require('node:path');
function replaceOnce(s,a,b){if(s.split(a).length!==2)throw Error('Expected exactly one anchor: '+a);return s.replace(a,b);}
const navFile='components/AppShell.tsx';
const dayFile='app/technician/my-day/page.tsx';
const importLine='import { useAcademyEnrollment } from "./academy/useAcademyEnrollment";';
const navLine='    ...(academyEnrollment.enrolled ? [{ href: "/academy", label: "Academy", icon: <TaskAltRoundedIcon /> }] : []),';
const oldDay='{(["technician", "helper", "apprentice"].includes(myRole)) && (selectedEmployeeUid === myUid || !selectedEmployeeUid) ? <AcademyReminder /> : null}';
const newDay='{myUid && (selectedEmployeeUid === myUid || !selectedEmployeeUid) ? <AcademyReminder /> : null}';
function patchShell(s){
 if(s.includes(importLine)&&s.includes(navLine)&&s.includes('const academyEnrollment = useAcademyEnrollment(appUser?.uid, role);'))return s;
 const candidates=['    ...(["technician", "helper", "apprentice"].includes(role ?? "") ? [{ href: "/academy", label: "Academy", icon: <TaskAltRoundedIcon /> }] : []),','    ...(["technician", "helper", "apprentice"].includes(role) ? [{ href: "/academy", label: "Academy", icon: <TaskAltRoundedIcon /> }] : []),'];
 const old=candidates.find(x=>s.includes(x));if(!old)throw Error('Expected prior Academy menu integration in AppShell.tsx; no files changed.');
 s=replaceOnce(s,old,navLine);
 s=replaceOnce(s,'    ...(role === "manager" ? [{ href: "/admin/academy", label: "Academy", icon: <TaskAltRoundedIcon /> }] : []),','    ...(role === "manager" ? [{ href: "/admin/academy", label: "Academy Management", icon: <TaskAltRoundedIcon /> }] : []),');
 const anchor='  const bottomNav: NavEntry[] = [';
 s=replaceOnce(s,anchor,'  const academyEnrollment = useAcademyEnrollment(appUser?.uid, role);\n\n'+anchor);
 return replaceOnce(s,'import type { AppUser } from "../src/types/app-user";', 'import type { AppUser } from "../src/types/app-user";\n'+importLine);
}
function patchDay(s){if(s.includes(newDay))return s;return replaceOnce(s,oldDay,newDay);}
function main(){
 const patches=[[navFile,patchShell],[dayFile,patchDay]];
 // Read and validate both files before writing either. Preserve unrelated changes and CRLF.
 const pending=patches.map(([file,patch])=>{const original=fs.readFileSync(file,'utf8');const normalized=original.replace(/\r\n/g,'\n');let next=patch(normalized);if(original.includes('\r\n'))next=next.replace(/\n/g,'\r\n');return {file,original,next};}).filter(c=>c.original!==c.next);
 if(!pending.length){console.log('Academy participant navigation already installed.');return;}
 const backup=path.join('.academy-backups','participants-'+new Date().toISOString().replace(/[:.]/g,'-'));
 for(const c of pending){const dest=path.join(backup,c.file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,c.original);}
 for(const c of pending){fs.writeFileSync(c.file,c.next);console.log('Updated: '+c.file);}
 console.log('Backups: '+backup);console.log('Next: node tests/academy-participants.cjs, then npm run build.');
}
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={patchShell,patchDay};
