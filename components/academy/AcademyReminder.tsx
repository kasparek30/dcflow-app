'use client';
import {Component,type ReactNode} from 'react';
import DailyAcademyCard from './DailyAcademyCard';
import {useAuthContext} from '../../src/context/auth-context';
import {useAcademyEnrollment} from './useAcademyEnrollment';
class AcademyBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?null:this.props.children;}
}
export default function AcademyReminder(){const {appUser}=useAuthContext();const {enrolled}=useAcademyEnrollment(appUser?.uid,appUser?.role);return enrolled?<AcademyBoundary key={appUser?.uid}><DailyAcademyCard compact/></AcademyBoundary>:null;}
