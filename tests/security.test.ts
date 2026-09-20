import {describe,it,expect} from 'vitest';
import {app} from '../server/index';
import {sign,verify,type Env} from '../server/services';
import {speechOptions,wavFromSamples} from '../shared/speech';
import {speechStream} from '../server/speech-stream';
const env={MEETING_TOKEN_SECRET:'unit-test-only-long-random-string-do-not-use-in-deployment',APP_URL:'https://meet.example.com'} as Env;
describe('Meeting capability boundaries',()=>{
 it('rejects missing access to a known meeting',async()=>{const r=await app.request('/api/meetings/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/details',{},env);expect(r.status).toBe(401)});
 it('rejects a token issued for a different meeting before database access',async()=>{const token=await sign(env,{kind:'member',mid:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',pid:'p'});const r=await app.request('/api/meetings/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/details',{headers:{Authorization:`Bearer ${token}`}},env);expect(r.status).toBe(403)});
 it('does not let an upload ticket become a membership token',async()=>{const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';const token=await sign(env,{kind:'upload-file',mid:id,pid:'p'});const r=await app.request(`/api/meetings/${id}/details`,{headers:{Authorization:`Bearer ${token}`}},env);expect(r.status).toBe(403)});
 it('rejects forged signatures',async()=>{const token=await sign(env,{kind:'member',mid:'room'});const parts=token.split('.');parts[2]='x'.repeat(parts[2].length);await expect(verify(env,parts.join('.'))).rejects.toThrow()});
 it('rejects expired capabilities',async()=>{const token=await sign(env,{kind:'member',mid:'room'},'-1s');await expect(verify(env,token)).rejects.toThrow()});
 it('blocks browser requests from unrelated sites',async()=>{const r=await app.request('https://meet.example.com/api/health',{headers:{Origin:'https://unrelated.example'}},env);expect(r.status).toBe(403)});
});
describe('Server-owned speech access',()=>{
 it('requires a WebSocket upgrade before any provider connection',async()=>{await expect(speechStream(new Request('https://meet.example.com/api/speech-stream'),env,{waitUntil(){}})).rejects.toMatchObject({status:426})});
 it('does not accept a meeting capability as a speech ticket',async()=>{const token=await sign(env,{kind:'member',mid:'room',pid:'person',jti:'id'});await expect(speechStream(new Request(`https://meet.example.com/api/speech-stream?ticket=${token}`,{headers:{Upgrade:'websocket'}}),env,{waitUntil(){}})).rejects.toMatchObject({status:403})});
 it('rejects expired speech tickets before database or provider access',async()=>{const token=await sign(env,{kind:'speech-stream',mid:'room',pid:'person',jti:'id'},'-1s');await expect(speechStream(new Request(`https://meet.example.com/api/speech-stream?ticket=${token}`,{headers:{Upgrade:'websocket'}}),env,{waitUntil(){}})).rejects.toMatchObject({status:401})});
 it('keeps production diagnostics inaccessible to meeting participants',async()=>{const token=await sign(env,{kind:'member',mid:'room',pid:'person'});const r=await app.request('/api/operations/diagnostics',{headers:{Authorization:`Bearer ${token}`}},env);expect(r.status).toBe(403)});
});
describe('Multilingual audio path',()=>{
 it('keeps Pashto available without sending the rejected ps hint',()=>{const option=speechOptions('ps');expect(option.languages).toBeUndefined();expect(option.prompt).toContain('Pashto')});
 it('keeps Uzbek available without sending the rejected uz hint',()=>{const option=speechOptions('uz');expect(option.languages).toBeUndefined();expect(option.prompt).toContain('Uzbek')});
 it('maps Dari to the supported Persian hint, retaining the Dari context',()=>{expect(speechOptions('fa-AF')).toMatchObject({languages:['fa']});expect(speechOptions('fa-AF').prompt).toContain('Dari')});
 it('does not force an input language in automatic mode',()=>expect(speechOptions('auto').languages).toBeUndefined());
 it('creates correctly bounded mono PCM audio with a WAV header',()=>{const view=new DataView(wavFromSamples([new Float32Array([-2,0,2])],24000));expect(view.byteLength).toBe(50);expect(view.getUint32(24,true)).toBe(24000);expect(view.getUint32(40,true)).toBe(6);expect(view.getInt16(44,true)).toBe(-32768);expect(view.getInt16(48,true)).toBe(32767)});
});

it('protects typed-message and hand endpoints with meeting capabilities',async()=>{for(const path of ['messages','messages/typed_1/translate','hand']){const token=await sign(env,{kind:'member',mid:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',pid:'p'});const r=await app.request('/api/meetings/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/'+path,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:'{}'},env);expect(r.status).toBe(403)}});
