import {readFileSync} from 'node:fs';
const s=JSON.parse(readFileSync('.local/e2e-session.json','utf8'));
const r=await fetch(`http://127.0.0.1:5173/api/meetings/${s.meeting.id}/details`,{headers:{Authorization:`Bearer ${s.token}`}});const d=await r.json();console.log(JSON.stringify({meeting:d.meeting,files:d.files?.map(f=>({name:f.name,id:f.id})),participants:d.participants?.length}));
