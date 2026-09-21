import {chromium,expect} from '@playwright/test';
import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';

const origin=process.env.TEST_ORIGIN||JSON.parse(readFileSync('.local/deployment.json')).url;
const report={startedAt:new Date().toISOString(),checks:[],progress:[],errors:[],apiErrors:[]};
const browsers=await Promise.all(['endurance.wav','endurance-ru.wav'].map(file=>chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',`--use-file-for-fake-audio-capture=${path.resolve('.local/fixtures/'+file)}`,'--autoplay-policy=no-user-gesture-required']})));
const pages=[];let session;
const save=()=>writeFileSync('.local/conversation-endurance-report.json',JSON.stringify(report,null,2),{mode:0o600});
const pass=text=>{report.checks.push(text);console.log('PASS '+text);save();};
async function details(){const response=await fetch(`${origin}/api/meetings/${session.meeting.id}/details`,{headers:{Authorization:`Bearer ${session.token}`}});if(!response.ok)throw new Error(`Meeting read failed: ${response.status}`);return response.json();}
const snapshot=page=>page.evaluate(()=>({opens:window.qaSpeechOpens,closes:window.qaSpeechCloses,published:window.qaLatency.filter(e=>e.stage==='speech_published'&&e.final).length,translated:window.qaLatency.filter(e=>e.stage==='translation_completed').length,latestTranslation:window.qaLatency.filter(e=>e.stage==='translation_completed').at(-1)?.at,statuses:window.qaLatency.filter(e=>e.stage==='speech_status').map(e=>({at:e.at,message:e.message,state:e.connectionState})),connection:document.querySelector('.meeting-shell')?.getAttribute('data-connection')}));
try{
 for(const [i,browser]of browsers.entries()){
  const context=await browser.newContext({permissions:['camera','microphone'],viewport:{width:1440,height:980}});
  await context.addInitScript(code=>{
   localStorage.setItem('gti.spokenLanguage',code);sessionStorage.setItem('gti.measureLatency','1');window.qaLatency=[];window.qaSpeechOpens=0;window.qaSpeechCloses=[];
   addEventListener('gti:latency',event=>window.qaLatency.push(event.detail));
   const Native=RTCPeerConnection;window.RTCPeerConnection=class extends Native{constructor(...args){super(...args);this.addEventListener('datachannel',()=>{});}createDataChannel(label,...args){const channel=super.createDataChannel(label,...args);if(label==='oai-events'){channel.addEventListener('open',()=>window.qaSpeechOpens++);channel.addEventListener('close',()=>window.qaSpeechCloses.push({at:Date.now()}));}return channel;}};
  },i?'ru':'en');
  const page=await context.newPage();page.on('pageerror',error=>report.errors.push(error.message));page.on('response',response=>{const url=new URL(response.url());if(url.pathname.startsWith('/api/')&&response.status()>=400)report.apiErrors.push({path:url.pathname.replace(/[0-9a-f-]{36}/g,':id'),status:response.status()});});pages.push(page);
 }
 const [a,b]=pages;
 await a.goto(origin);await a.getByRole('button',{name:/Create meeting/}).click();await a.getByLabel('Your name').fill('Sustained English speaker');await a.getByRole('button',{name:'Create meeting',exact:true}).click();await expect(a.locator('.meeting-shell')).toHaveAttribute('data-connection','connected',{timeout:45000});session=await a.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('gti.sessions'))).at(-1));
 await b.goto(`${origin}/join/${session.meeting.code}`);await b.getByLabel('Your name').fill('Russian reviewer');await b.getByRole('button',{name:'Join meeting',exact:true}).click();await expect(b.locator('.meeting-shell')).toHaveAttribute('data-connection','connected',{timeout:45000});await b.getByRole('button',{name:'Mute microphone',exact:true}).click();await b.getByLabel('Conversation language').selectOption('pl');
 const start=Date.now();
 for(let tick=1;tick<=18;tick++){
  await new Promise(resolve=>setTimeout(resolve,20000));
  if(tick===6)await b.getByLabel('Conversation language').selectOption('ru');
  if(tick===12)await b.getByLabel('Conversation language').selectOption('en');
  const progress={seconds:Math.round((Date.now()-start)/1000),a:await snapshot(a),b:await snapshot(b)};report.progress.push(progress);save();console.log('PROGRESS '+JSON.stringify(progress));
  expect(progress.a.connection).toBe('connected');expect(progress.b.connection).toBe('connected');expect(progress.a.opens).toBe(1);expect(progress.b.opens).toBe(1);expect(progress.a.closes).toEqual([]);expect(progress.b.closes).toEqual([]);
 }
 const sustained=report.progress.at(-1);expect(sustained.a.published).toBeGreaterThan(30);expect(sustained.b.latestTranslation).toBeGreaterThan(start+330000);pass('Six minutes of microphone audio and translated captions with one uninterrupted speech WebRTC connection per participant; Polish, Russian and English language changes work');
 await a.getByRole('button',{name:'Mute microphone',exact:true}).click();await b.getByRole('button',{name:'Unmute microphone',exact:true}).click();const reverseStart=Date.now(),reversePid=await b.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('gti.sessions'))).at(-1).participant.id);await expect.poll(()=>a.evaluate(pid=>window.qaLatency.filter(e=>e.stage==='client_rendered'&&e.key.startsWith(pid+':')&&e.final).at(-1)?.at||0,reversePid),{timeout:60000}).toBeGreaterThan(reverseStart);await expect(a.locator(`[data-speaker-id="${reversePid}"]`).last()).toContainText('Russian reviewer');await new Promise(resolve=>setTimeout(resolve,12000));await b.getByRole('button',{name:'Mute microphone',exact:true}).click();pass('Reverse Russian microphone speech reaches the English participant after the sustained call');
 await a.getByLabel('Message to everyone').fill('The packaging review is complete. Please send the revised file on Friday.');await a.getByRole('button',{name:'Send message',exact:true}).click();await expect(b.locator('.translation-message[data-message-type=typed]').last()).toContainText('Please send the revised file on Friday',{timeout:20000});await expect.poll(async()=>(await details()).segments.filter(s=>s.message_type==='typed').length,{timeout:20000}).toBe(1);pass('Typed chat still saves and arrives after the sustained speech session');
 await a.getByLabel('Upload presentation file').setInputFiles('.local/fixtures/review.pdf');for(const page of pages)await expect(page.locator('.document-canvas canvas')).toBeVisible({timeout:30000});await a.getByRole('button',{name:'Zoom in',exact:true}).click();await expect(b.getByTestId('document-viewport')).toHaveAttribute('data-zoom','1.25',{timeout:15000});pass('Private PDF upload and synchronized zoom work after the sustained call');
 await a.getByRole('button',{name:'Leave meeting',exact:true}).click();await a.getByRole('button',{name:'End meeting for everyone',exact:true}).click();await expect(a.locator('.details-main')).toBeVisible({timeout:60000});await expect(b.locator('.details-main')).toBeVisible({timeout:60000});await expect.poll(async()=>(await details()).meeting.summary_status,{timeout:60000}).toBe('ready');const record=await details();report.record={segments:record.segments.length,typed:record.segments.filter(s=>s.message_type==='typed').length,minutes:!!record.minutes,files:record.files.length};expect(record.files.length).toBe(1);pass('Meeting ends cleanly with speech, typed transcript and completed MOM preserved');
 expect(report.errors).toEqual([]);expect(report.apiErrors).toEqual([]);report.passed=true;save();
}catch(error){report.passed=false;report.error=error.message;process.exitCode=1;console.error('FAIL '+error.message);save();}
finally{await Promise.all(browsers.map(browser=>browser.close()));if(session)await fetch(`${origin}/api/meetings/${session.meeting.id}/end`,{method:'POST',headers:{Authorization:`Bearer ${session.token}`,'Content-Type':'application/json'},body:'{}'}).catch(()=>{});save();}
