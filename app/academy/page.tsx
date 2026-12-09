'use client';
import Link from 'next/link';
import {Alert,Box,Button,LinearProgress,Stack,Typography} from '@mui/material';
import AppShell from '../../components/AppShell';
import ProtectedPage from '../../components/ProtectedPage';
import DailyAcademyCard from '../../components/academy/DailyAcademyCard';
import {useAcademyEnrollment} from '../../components/academy/useAcademyEnrollment';
import {useAuthContext} from '../../src/context/auth-context';
import {PARTICIPANT_ROLES,FIELD_ROLES} from '../../src/lib/academy/core';
export default function AcademyPage(){const {appUser}=useAuthContext();const access=useAcademyEnrollment(appUser?.uid,appUser?.role);const field=FIELD_ROLES.includes(appUser?.role??'');return <ProtectedPage fallbackTitle="Academy" allowedRoles={PARTICIPANT_ROLES}><AppShell appUser={appUser}><Box sx={{maxWidth:760,mx:'auto',pb:5}}><Stack spacing={2}><Typography variant="h4" fontWeight={800}>Academy</Typography><Typography color="text.secondary">Build your plumbing knowledge a little every day.</Typography><Button component={Link} href={field?'/technician/my-day':'/dashboard'} sx={{alignSelf:'flex-start'}}>{field?'Back to My Day':'Back to Dashboard'}</Button>{access.loading?<LinearProgress/>:access.error?<Alert severity="warning" action={<Button onClick={access.reload}>Retry</Button>}>{access.error}</Alert>:access.enrolled?<DailyAcademyCard key={appUser?.uid}/>:<Alert severity="info">You are not currently enrolled in Academy. Contact your administrator if you would like to participate.</Alert>}</Stack></Box></AppShell></ProtectedPage>;}
