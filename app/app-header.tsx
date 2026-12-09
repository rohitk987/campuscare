'use client';
import UrgentHelp from './urgent-help';
import {useState} from 'react';
import {Bell,BookOpen,Building2,Camera,ChartColumn,GraduationCap,House,Lightbulb,ListChecks,LogOut,Map as MapIcon,Menu,Settings,ShieldAlert,ShieldCheck,UserRound,Users,X} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
import {Sheet,SheetClose,SheetContent,SheetDescription,SheetTitle} from '@/components/ui/sheet';
import {BrandMark,ThemeToggle,initials} from './ui';

/** A page in the app, with an optional tab after a colon ("complaints:mine"), and a count to show beside it. */
export type NavItem={id:string;label:string;count?:number};
export type NavSection={title:string;items:NavItem[]};
type Props={current:string;onNavigate:(id:string)=>void;primary:NavItem[];sections:NavSection[];user:{name:string};roleLabel:string;orgName:string;unread:number;emergency:string;onBell:()=>void;onReport:()=>void;onSignOut:()=>void};

const ICONS:Record<string,LucideIcon>={overview:House,complaints:ListChecks,'complaints:mine':ListChecks,verification:ShieldCheck,insights:Lightbulb,locations:Building2,reports:ChartColumn,people:Users,students:GraduationCap,settings:Settings,map:MapIcon,updates:Bell,help:BookOpen,'help:contacts':BookOpen,profile:UserRound};

/** The header on every signed-in screen: the menu button, the logo, the main pages inline on wide screens
    (staff only), then the theme switch, updates and the profile. Once the page scrolls it floats as a bar.
    The menu slides in from the left with every page the person can open. */
export default function AppHeader({current,onNavigate,primary,sections,user,roleLabel,orgName,unread,emergency,onBell,onReport,onSignOut}:Props){
 const [open,setOpen]=useState(false);
 const go=(id:string)=>{setOpen(false);onNavigate(id);};
 return <>
  <header className="app-head">
   <div className="app-head-in">
    <button type="button" className="app-menu-button" aria-label="Open menu" aria-expanded={open} onClick={()=>setOpen(true)}><Menu size={22} strokeWidth={2.2}/></button>
    <button type="button" className="app-brand" aria-label="CampusCare home" onClick={()=>go('overview')}><BrandMark wordmark size={42}/></button>
    {primary.length>0&&<nav className="app-nav" aria-label="Main">{primary.map(item=><button key={item.id} type="button" aria-current={current===item.id?'page':undefined} onClick={()=>go(item.id)}>{item.label}{item.count?<span className="app-nav-count mono" aria-label={`${item.count} waiting`}>{item.count}</span>:null}</button>)}</nav>}
    <div className="app-head-tools">
     <ThemeToggle/>
     <button type="button" className="app-bell" aria-label={unread?`Updates, ${unread} new`:'Updates'} aria-current={current==='updates'?'page':undefined} onClick={onBell}><Bell size={18}/>{unread>0&&<span className="mono" aria-hidden="true">{unread>9?'9+':unread}</span>}</button>
     <button type="button" className="app-avatar" aria-label="Your profile" aria-current={current==='profile'?'page':undefined} onClick={()=>go('profile')}>{initials(user.name)}</button>
    </div>
   </div>
  </header>
  <Sheet open={open} onOpenChange={setOpen}>
   <SheetContent side="left" showCloseButton={false} className="app-menu">
    <div className="app-menu-top"><BrandMark wordmark size={38}/><SheetClose className="app-menu-close" aria-label="Close menu"><X size={20} strokeWidth={2.2}/></SheetClose></div>
    <SheetTitle className="sr-only">Menu</SheetTitle>
    <SheetDescription className="sr-only">Every page you can open in CampusCare.</SheetDescription>
    <button type="button" className="app-menu-me" onClick={()=>go('profile')}><span className="app-menu-face" aria-hidden="true">{initials(user.name)}</span><span><b>{user.name}</b><small className="mono">{roleLabel} · {orgName}</small></span></button>
    <button type="button" className="app-menu-report" onClick={()=>{setOpen(false);onReport();}}><Camera size={20} aria-hidden="true"/>Report an issue</button>
    <nav aria-label="Menu" className="app-menu-nav">{sections.map(section=><div key={section.title}>
     <p className="mono">{section.title}</p>
     <ul>{section.items.map(item=>{const Icon=ICONS[item.id]??House;return <li key={item.id}><button type="button" aria-current={current===item.id?'page':undefined} onClick={()=>go(item.id)}><Icon size={20} aria-hidden="true"/>{item.label}{item.count?<span className="mono" aria-label={`${item.count} waiting`}>{item.count}</span>:null}</button></li>;})}</ul>
    </div>)}</nav>
    <button type="button" className="app-menu-out" onClick={onSignOut}><LogOut size={18} aria-hidden="true"/>Sign out</button>
    <div className="app-menu-alarm"><span className="app-menu-alarm-icon" aria-hidden="true"><ShieldAlert size={18}/></span><span><small>Emergency on campus?</small><UrgentHelp instructions={emergency}/></span></div>
   </SheetContent>
  </Sheet>
 </>;
}
