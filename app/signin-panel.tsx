'use client';

import {useEffect, useState, type FormEvent} from 'react';
import {Button} from '@/components/ui/button';
import {Zap, Droplets, Armchair, Projector, GlassWater, Refrigerator, ArrowUpDown, Dumbbell, Wrench} from 'lucide-react';
import {InputOTP, InputOTPGroup, InputOTPSlot} from '@/components/ui/input-otp';
import {Field, Busy, BrandMark, ThemeToggle} from './ui';
import {accessAction, type AccessStatus} from './access-client';
import BmsitInformation from './bmsit-information';
import CampusModel from './campus-model';

type AccessChallenge = {challengeId: string; email: string; expiresAt: number; resendAt: number};
type VerificationPanelProps = {
 status?: AccessStatus;
 onVerified?: () => unknown;
 onCodeSent?: () => void;
 initialError?: string;
};

const reportKinds = [
 ['Electrical', Zap], ['Plumbing', Droplets], ['Furniture', Armchair], ['Projectors & smart boards', Projector],
 ['Drinking water', GlassWater], ['Appliances', Refrigerator], ['Lifts', ArrowUpDown], ['Gym equipment', Dumbbell], ['Anything else', Wrench],
] as const;
const tickerLines = [
 'Fan not working in your classroom?', 'AC too cold in the meeting room?', 'Tap leaking in the hostel?',
 'Projector dead in the conference room?', 'Lift stuck again?', 'Water cooler empty near the library?',
 'Report it in a minute', 'Follow the repair until it is fixed',
];

export default function VerificationPanel({status = {}, onVerified = () => {}, onCodeSent, initialError = ''}: VerificationPanelProps) {
 const [email, setEmail] = useState('');
 const [challenge, setChallenge] = useState<AccessChallenge | null>(null);
 const [code, setCode] = useState('');
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState(initialError);
 const [hideInitialError, setHideInitialError] = useState(false);
 const [now, setNow] = useState(0);

 useEffect(() => {
  if (!challenge) return;
  const interval = setInterval(() => setNow(Date.now()), 1000);
  return () => clearInterval(interval);
 }, [challenge]);

 const wait = Math.max(0, Math.ceil(((challenge?.resendAt || 0) - now) / 1000));
 const expired = !!challenge && now >= challenge.expiresAt;

 async function send(event?: FormEvent<HTMLFormElement>) {
  event?.preventDefault();
  setBusy(true);
  setHideInitialError(true);
  setError('');
  try {
   const result = await accessAction('send_code', {email: challenge?.email || email});
   setChallenge(result as unknown as AccessChallenge);
   setCode('');
   setNow(Date.now());
   onCodeSent?.();
  } catch (next) {
   setError(next instanceof Error ? next.message : 'The sign-in code could not be sent.');
  } finally {
   setBusy(false);
  }
 }

 async function verify(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (!challenge) return;
  setBusy(true);
  setHideInitialError(true);
  setError('');
  try {
   await accessAction('verify_code', {email: challenge.email, challengeId: challenge.challengeId, code});
   await onVerified();
  } catch (next) {
   setError(next instanceof Error ? next.message : 'The code could not be verified.');
  } finally {
   setBusy(false);
  }
 }

 function anotherEmail() {
  setChallenge(null);
  setCode('');
  setError('');
 }

 return <main className="signin-page">
 <div className="campus-ticker" aria-hidden="true"><div>{[0, 1].map(copy => <span key={copy}>{tickerLines.map(line => <span key={line}>{line}</span>)}</span>)}</div></div>
 <div className={challenge ? "signin-shell" : "signin-shell has-campus-model"}>
  <header className="signin-top"><BrandMark size="clamp(36px, 11vw, 56px)" wordmark/>
   {!challenge && <a className="signin-jump button-link" href="#campus-signin">Sign in</a>}
   <ThemeToggle label/>
  </header>
  <section id="campus-signin" className="signin-main" aria-label="Sign in to CampusCare">
   <p className="eyebrow">For campuses &amp; workplaces</p>
   <h1>{challenge ? <>We sent you<br/>a code</> : <>Spotted something<br/>broken on campus?</>}</h1>
   <p className="lead">{challenge ? <>Enter the six-digit code sent to <strong>{challenge.email}</strong>. It works for 5 minutes.</> : <>Sign in with your college or work email, report it in a minute, and see when it gets fixed.</>}</p>
   {status.configured === false && <div role="alert" className="error-box">Sign-in emails are not set up yet, so nobody can log in right now. Please check with the CampusCare admin.</div>}
   {(error || (!hideInitialError && initialError)) && <div role="alert" className="error-box">{error || initialError}</div>}
   {!challenge && <form onSubmit={send}>
    <Field label="College or work email" type="email" value={email} onChange={setEmail} required maxLength={200} autoComplete="email" placeholder="you@organisation.com" disabled={busy}/>
    <div className="notice">Now piloting at BMSIT: use your <strong>@bmsit.in</strong> or <strong>@bmsit.ac.in</strong> address. Students can sign in once their batch has been added by the admin.</div>
    <Button type="submit" disabled={busy || status.configured === false || !email.trim()}>{busy && <Busy/>}Send sign-in code</Button>
   </form>}
   {challenge && <form onSubmit={verify}>
    <label htmlFor="college-otp">Email verification code</label>
    <InputOTP id="college-otp" aria-label="Email verification code" maxLength={6} pattern="^[0-9]*$" value={code} onChange={setCode} disabled={busy || expired} autoComplete="one-time-code" inputMode="numeric"><InputOTPGroup>{Array.from({length: 6}, (_, index) => <InputOTPSlot key={index} index={index}/>)}</InputOTPGroup></InputOTP>
    <p className="body-copy">{expired ? 'That code has expired, ask for a new one below.' : 'Not there? Have a look in spam. Please don\'t share this code with anyone.'}</p>
    <Button type="submit" disabled={busy || expired || code.length !== 6}>{busy && <Busy/>}Verify and continue</Button>
   </form>}
   {challenge && <><Button type="button" variant="outline" onClick={() => void send()} disabled={busy || status.configured === false || wait > 0}>{wait > 0 ? `Request another code in ${wait}s` : 'Send a new code'}</Button><button type="button" disabled={busy} className="button-link" onClick={anotherEmail}>Use another email</button></>}
   <p className="signin-note">No password needed. We only ask for your location when you report a new problem.</p>
   {!challenge && <div className="report-kinds">
    <p className="eyebrow">What you can report</p>
    <ul>{reportKinds.map(([label, Icon]) => <li key={label}><Icon size={16} aria-hidden="true"/>{label}</li>)}</ul>
   </div>}
  </section>
  {challenge ? <BmsitInformation/> : <div className="signin-campus">
   <CampusModel/>
   <details className="signin-campus-info">
    <summary>BMSIT campus contacts</summary>
    <BmsitInformation/>
   </details>
  </div>}
  <footer className="signin-foot"><span>CampusCare · the facility help desk for colleges and workplaces</span><span>Pilot campus: BMSIT, Bengaluru</span></footer>
 </div></main>;
}
