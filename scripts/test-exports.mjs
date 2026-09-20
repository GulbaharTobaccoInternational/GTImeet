import {chromium,expect} from '@playwright/test';
import {readFileSync,writeFileSync} from 'node:fs';
const origin=process.env.TEST_ORIGIN||JSON.parse(readFileSync('.local/deployment.json','utf8')).url;
const s=JSON.parse(readFileSync('.local/e2e-session.json','utf8'));
const browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1512,height:982}});const errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))});
await page.addInitScript(s=>localStorage.setItem('gti.sessions',JSON.stringify({[s.meeting.id]:s})),s);
try{await page.goto(`${origin}/meetings/${s.meeting.id}`);await expect(page.getByRole('button',{name:'Download minutes PDF',exact:true})).toBeEnabled({timeout:60000});
let pending=page.waitForEvent('download',{timeout:60000});await page.getByRole('button',{name:'Download minutes PDF',exact:true}).click();await (await pending).saveAs('.local/fixtures/minutes.pdf');console.log('PASS minutes PDF');
await page.getByRole('tab',{name:'Transcript',exact:true}).click();pending=page.waitForEvent('download');await page.getByRole('button',{name:'TXT',exact:true}).click();await(await pending).saveAs('.local/fixtures/transcript.txt');console.log('PASS transcript TXT');
pending=page.waitForEvent('download',{timeout:60000});await page.getByRole('button',{name:'PDF',exact:true}).click();await(await pending).saveAs('.local/fixtures/transcript.pdf');console.log('PASS transcript PDF');
await page.getByRole('button',{name:'All meetings',exact:true}).click();await expect(page.locator('.meeting-row')).toHaveCount(1);console.log('PASS persistent history');await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error('Mobile overflow');await page.screenshot({path:'.local/screenshots/mobile.png',fullPage:true});console.log('PASS mobile home');
}catch(e){console.log(e.message);console.log('Visible errors:',await page.locator('.error-message').allTextContents());process.exitCode=1;}finally{console.log('Console:',JSON.stringify(errors));writeFileSync('.local/export-report.json',JSON.stringify({origin,at:new Date().toISOString(),passed:!process.exitCode,errors},null,2));await browser.close();}
