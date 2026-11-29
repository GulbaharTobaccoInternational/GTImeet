import type {ShareLayout} from '../../shared/screen-share';
import {MarkedText} from './MarkedText';
import {Modal} from '../components/ui';
import {memo,useEffect,useLayoutEffect,useMemo,useRef,useState,type PointerEvent,type CSSProperties} from 'react';
import {ArrowDown,ChevronDown,Languages,X,Settings2,MessageSquareText,Maximize2,Minimize2} from 'lucide-react';
import {languages,type Caption,type Participant} from '../../shared/types';
import type {CaptionTurn} from '../../shared/turns';
import {snapSheet,type SheetSnap} from './sheet';
import {participantColors,neutralParticipantColor,participantStyle} from './participant-colors';
import {latency} from './latency';
function languageName(code?:string){if(!code||code==='auto')return 'Original';return languages.find(x=>x.code===code||x.name.toLowerCase()===code.toLowerCase())?.name||code;}
const Message=memo(function Message({entry,self,visible,color,active,retry}:{entry:CaptionTurn;self:boolean;visible:boolean;color:typeof neutralParticipantColor;active:boolean;retry:()=>void}){const mixed=entry.chunks.some(x=>x.language!==entry.language);const rendered=useRef(new Map<string,string>());useLayoutEffect(()=>{if(!visible||!entry.text)return;const frame=requestAnimationFrame(()=>{for(const chunk of entry.chunks){const key=`${chunk.participantId}:${chunk.id}`,fingerprint=JSON.stringify([chunk.requestId,chunk.text,chunk.final,chunk.language]);if(chunk.text&&rendered.current.get(key)!==fingerprint){rendered.current.set(key,fingerprint);latency('client_rendered',key,{requestId:chunk.requestId,...chunk.timing,characters:chunk.text.length,words:chunk.text.trim().split(/\s+/).length,final:chunk.final,target:chunk.language});}}});return()=>cancelAnimationFrame(frame);},[entry.text,entry.requestId,entry.final,visible]);return <article className={`translation-message ${self?'self':''} ${entry.final?'final':'interim'}`} style={participantStyle(color)} data-active={active} data-message-type={entry.messageType||'spoken'} data-speaker-id={entry.participantId} data-turn={`${entry.participantId}:${entry.id}`} data-final={entry.final} data-language={entry.language} data-segments={entry.chunks.length}><div className="translation-message-meta"><span className="translation-avatar" aria-hidden="true">{entry.speaker.slice(0,1)}</span><strong>{entry.speaker}{self&&<small> You</small>}</strong><time dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time></div><div className="translation-language">{entry.messageType==='typed'?'Typed · ':'Spoken · '}{languageName(entry.sourceLanguage)}{entry.language!=='auto'&&<> <span aria-hidden="true">→</span> {mixed?'Updating language…':languageName(entry.language)}</>}</div>{entry.messageType==='typed'&&entry.text!==entry.original&&<p className="typed-source" dir="auto" lang={entry.sourceLanguage}>{entry.original}</p>}<p lang={entry.language} dir={languages.find(l=>l.code===entry.language)?.rtl?'rtl':'auto'}>{mixed?entry.chunks.map(chunk=><span className="translation-language-chunk" key={chunk.id} lang={chunk.language}><small>{languageName(chunk.language)}</small>{chunk.text?<MarkedText text={chunk.text} spans={chunk.spans}/>:'Translating…'}</span>):entry.text?<MarkedText text={entry.text} spans={entry.spans}/>:'Listening…'}{!entry.final&&<span className="translation-live-dot" aria-label="Interim translation"/>}</p>{entry.chunks.some(x=>x.delivery==='sending')&&<small className="translation-block-status">Sending…</small>}{entry.chunks.some(x=>x.delivery==='failed')&&<button className="message-retry" onClick={retry}>Message not sent · Retry</button>}{entry.chunks.some(x=>x.translationError)&&<button className="message-retry" onClick={retry}>Translation unavailable · Retry</button>}{entry.pending&&<small className="translation-block-status">{entry.messageType==='typed'?'Translating typed message…':entry.chunks.filter(x=>!x.final).length>1?'Catching up…':'Translating…'}</small>}{entry.original&&entry.messageType!=='typed'&&<details className="translation-original"><summary>Show original</summary><p dir="auto">{entry.original}</p></details>}</article>});

type PanelProps = {
  shareLayout?:ShareLayout;
  focus:boolean;onFocus:(focus:boolean)=>void;speakers:string[]|null;onSpeakers:(ids:string[]|null)=>void;onVisible:(keys:string[])=>void;
  entries: CaptionTurn[];
  speechEnabled:boolean;voiceEnabled:boolean;voiceAvailable:boolean;voiceStatus:string;voiceNotice:string;onVoice:(on:boolean)=>void;typedEnabled:boolean;onSpeech:(on:boolean)=>void;onTyped:(on:boolean)=>void;onSend:(text:string)=>void;onRetry:()=>void;activeSpeakers:string[];
  participants?: Participant[];
  language: string;
  onLanguage: (language: string) => void;
  onClose: () => void;
  participantId: string;
  status: string;
  open: boolean;
  sheet: boolean;
  snap: SheetSnap;
  availableHeight: number;
  height: number;
  onDrag: (height: number | null) => void;
  onSnap: (snap: SheetSnap) => void;
};

export function TranslationPanel({shareLayout,focus,onFocus,speakers,onSpeakers,onVisible,speechEnabled,voiceEnabled,voiceAvailable,voiceStatus,voiceNotice,onVoice,typedEnabled,onSpeech,onTyped,onSend,onRetry,activeSpeakers,entries, participants=[], language, onLanguage, onClose, participantId, status, open, sheet, snap, availableHeight, height, onDrag, onSnap}: PanelProps) {
  const [draft,setDraft]=useState('');const [settingsOpen,setSettingsOpen]=useState(false);const composer=useRef<HTMLTextAreaElement>(null);const compact=sheet&&height<240;const peek=sheet&&height<160;
  const colors=useMemo(()=>participantColors(participants),[participants]);
  const [width, setWidth] = useState(() => Math.max(320, Math.min(420, Number(localStorage.getItem('gti.translationWidth')) || 360)));
  const [focusRatio,setFocusRatio]=useState(()=>Math.max(.65,Math.min(.78,Number(localStorage.getItem('gti.translationFocusRatio'))||.7)));
  const panel=useRef<HTMLElement>(null);
  const [availableWidth,setAvailableWidth]=useState(window.innerWidth-48);
  const focusWidth=Math.min(availableWidth-180,Math.max(420,availableWidth*focusRatio));
  const [shareWidths,setShareWidths]=useState({screen:.28,balanced:.45,conversation:.7});
  const displayWidth=focus?focusWidth:shareLayout?Math.max(320,Math.min(availableWidth-220,availableWidth*shareWidths[shareLayout])):width;
  const reading=useRef<{key:string;offset:number}|null>(null);
  const onVisibleRef=useRef(onVisible);onVisibleRef.current=onVisible;
  useLayoutEffect(()=>{const workspace=panel.current?.parentElement;if(!workspace)return;const measure=()=>setAvailableWidth(workspace.clientWidth-48);measure();const observer=new ResizeObserver(measure);observer.observe(workspace);return()=>observer.disconnect()},[]);
  const scroll = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const savedScrollTop = useRef(0);
  const programmatic = useRef(false);
  const touching = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const drag = useRef<{startY: number; startHeight: number; lastY: number; time: number; velocity: number} | null>(null);
  const [unread, setUnread] = useState(false);
  const fingerprint = entries.map(x => `${x.participantId}:${x.id}:${x.text}:${x.final}`).join('|');
  function followLatest(behavior: ScrollBehavior = 'smooth') {
    const element = scroll.current;
    if (!element) return;
    programmatic.current = true;
    clearTimeout(timer.current);
    element.scrollTo({top: element.scrollHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : behavior});
    timer.current = setTimeout(() => {programmatic.current = false;}, 500);
    setUnread(false);
  }
  useLayoutEffect(() => {
    if (!open) return;
    if (following.current) followLatest();
    else setUnread(true);
  }, [fingerprint]);
  useLayoutEffect(() => {
    if (open && following.current) followLatest('instant');
    else if (open) {
      scroll.current?.scrollTo({top: savedScrollTop.current, behavior: 'instant'});
      setUnread(true);
    }
    const observer = new ResizeObserver(() => {
      if (open && following.current) followLatest('instant');
    });
    if (scroll.current) observer.observe(scroll.current);
    return () => {observer.disconnect(); clearTimeout(timer.current); programmatic.current = false;};
  }, [open]);
  function pauseFollowing() {
    following.current = false;
    programmatic.current = false;
    clearTimeout(timer.current);
    const element = scroll.current;
    if (element) element.scrollTo({top: element.scrollTop, behavior: 'instant'});
  }
  function resize(next: number) {
    if(shareLayout&&!focus){setShareWidths(values=>({...values,[shareLayout]:Math.max(320,Math.min(availableWidth-220,next))/availableWidth}));return;}
    if(focus){const ratio=Math.max(.65,Math.min(.78,next/availableWidth));setFocusRatio(ratio);localStorage.setItem('gti.translationFocusRatio',String(ratio));return;}
    next = Math.max(320, Math.min(420, next));
    setWidth(next);
    localStorage.setItem('gti.translationWidth', String(next));
  }
  function endDrag(event: PointerEvent<HTMLDivElement>, canceled = false) {
    const start = drag.current;
    if (!start) return;
    const next = Math.max(0, Math.min(availableHeight * .8, start.startHeight + start.startY - event.clientY));
    const velocity = performance.now() - start.time < 100 ? start.velocity : 0;
    drag.current = null;
    onDrag(null);
    if (!canceled) onSnap(snapSheet(next, availableHeight, velocity));
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function toggleFocus(){const e=scroll.current;if(e&&!following.current){const first=[...e.querySelectorAll<HTMLElement>('[data-caption-key]')].find(child=>child.offsetTop+child.offsetHeight>e.scrollTop);if(first)reading.current={key:first.dataset.captionKey!,offset:e.scrollTop-first.offsetTop};}onFocus(!focus);}
  useLayoutEffect(()=>{if(!reading.current||!scroll.current)return;const anchor=[...scroll.current.querySelectorAll<HTMLElement>('[data-caption-key]')].find(child=>child.dataset.captionKey===reading.current!.key);if(anchor)scroll.current.scrollTop=anchor.offsetTop+reading.current.offset;reading.current=null;},[focus]);
  useEffect(()=>{const element=scroll.current;if(!element||!open)return;const visible=new Set<string>();const observer=new IntersectionObserver(changes=>{for(const change of changes){const key=(change.target as HTMLElement).dataset.captionKey!;if(change.isIntersecting)visible.add(key);else visible.delete(key);}onVisibleRef.current(entries.filter(e=>visible.has(`${e.participantId}:${e.id}`)).flatMap(e=>e.chunks.map(c=>`${c.participantId}:${c.id}`)));},{root:element});for(const child of element.querySelectorAll('[data-caption-key]'))observer.observe(child);return()=>observer.disconnect();},[entries.length,open,speakers]);
  const voicePreferences=<fieldset className="voice-selection"><legend>Translate voices from:</legend><label><input type="checkbox" checked={speakers===null} onChange={e=>onSpeakers(e.target.checked?null:[])}/><span>All participants</span></label>{participants.map(p=><label key={p.id} style={participantStyle(colors[p.id],true)}><input type="checkbox" checked={speakers===null||speakers.includes(p.id)} onChange={e=>{const current=speakers??participants.map(p=>p.id);onSpeakers(e.target.checked?[...current,p.id]:current.filter(id=>id!==p.id));}}/><i aria-hidden="true" className="translation-avatar">{p.name.slice(0,1)}</i><span>{p.name}{p.id===participantId?' (you)':''}</span></label>)}<p>Your view only. The meeting transcript keeps all audible speakers.</p></fieldset>;
  const voiceControl=<div className="meeting-voice-preferences"><button type="button" role="switch" aria-label="Translated voice" aria-checked={voiceEnabled} disabled={!speechEnabled||!voiceAvailable} onClick={()=>onVoice(!voiceEnabled)}>Translated voice (experimental) <b>{voiceEnabled?'ON':'OFF'}</b></button><span role="status">{voiceEnabled?voiceStatus:voiceNotice}</span></div>;
  const preferences=<div className="conversation-preferences"><button type="button" role="switch" aria-label="Speech translation" aria-checked={speechEnabled} onClick={()=>onSpeech(!speechEnabled)}>Speech translation <b>{speechEnabled?'ON':'OFF'}</b></button><button type="button" role="switch" aria-label="Translate typed chat" aria-checked={typedEnabled} onClick={()=>onTyped(!typedEnabled)}>Translate typed chat <b>{typedEnabled?'ON':'OFF'}</b></button></div>;
  return <aside ref={panel} data-focus={focus} data-compact={compact} data-peek={peek} id="live-translation" className="translation-panel" aria-label="Conversation" hidden={!open} style={{'--translation-width': `${displayWidth}px`, ...(sheet ? {height} : {})} as CSSProperties}>
    {sheet&&!focus ? <div className="translation-sheet-grip" role="slider" aria-label="Conversation sheet size" aria-valuemin={0} aria-valuemax={2} aria-valuenow={snap === 'expanded' ? 2 : 1} aria-valuetext={snap === 'expanded' ? 'Expanded' : 'Partially open'} tabIndex={0}
      onKeyDown={event => {
        if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          onSnap(event.key === 'End' || event.key === 'ArrowUp' ? 'expanded' : event.key === 'Home' || snap === 'partial' ? 'collapsed' : 'partial');
        }
      }}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {startY: event.clientY, startHeight: height, lastY: event.clientY, time: performance.now(), velocity: 0};
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start) return;
        const now = performance.now();
        start.velocity = (start.lastY - event.clientY) / Math.max(1, now - start.time);
        start.lastY = event.clientY;
        start.time = now;
        onDrag(Math.max(0, Math.min(availableHeight * .8, start.startHeight + start.startY - event.clientY)));
      }}
      onPointerUp={event => endDrag(event)} onPointerCancel={event => endDrag(event, true)}
    ><span/><span className="sheet-grip-hint">Drag for more</span></div> : !sheet?<div role="separator" aria-label="Resize conversation panel" aria-orientation="vertical" aria-valuemin={focus?Math.round(availableWidth*.65):320} aria-valuemax={focus?Math.round(availableWidth*.78):shareLayout?Math.round(availableWidth-220):420} aria-valuenow={Math.round(displayWidth)} className="translation-resize" tabIndex={0}
      onKeyDown={event => {if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {event.preventDefault(); resize(displayWidth + (event.key === 'ArrowLeft' ? 10 : -10));}}}
      onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={event => {if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(event.currentTarget.parentElement!.getBoundingClientRect().right - event.clientX);}}
      onPointerUp={event => {if(focus){const snap=[.65,.7,.75,.78].find(value=>Math.abs(value-focusRatio)*availableWidth<18);if(snap){setFocusRatio(snap);localStorage.setItem('gti.translationFocusRatio',String(snap))}}event.currentTarget.releasePointerCapture(event.pointerId);}}/>:null
    }
    <header className="translation-panel-header">
      <div><Languages size={17}/><h2>Conversation</h2></div>
      <span className="translation-language-select"><select aria-label="Conversation language" value={language} onChange={event => onLanguage(event.target.value)}>{languages.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}</select><ChevronDown size={13}/></span>
      <><button onClick={()=>setSettingsOpen(true)} aria-label="Conversation settings"><Settings2 size={17}/></button><button aria-label={focus?'Exit Conversation focus':'Focus on Conversation'} aria-pressed={focus} onClick={toggleFocus}>{focus?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>{peek&&<button onClick={()=>{onSnap('expanded');requestAnimationFrame(()=>composer.current?.focus())}} aria-label="Write a message"><MessageSquareText size={17}/></button>}</><button onClick={()=>{setSettingsOpen(false);onClose()}} aria-label="Close conversation panel" data-tooltip="Close conversation"><X size={18}/></button>
    </header>
    {!compact&&<>{preferences}{voiceControl}</>}<Modal open={open&&settingsOpen} onOpenChange={setSettingsOpen} title="Conversation settings" description="These settings apply only to you."><div className="conversation-settings-dialog">{preferences}{voiceControl}{voicePreferences}</div></Modal><div className="translation-panel-preferences"><span className="translation-feed-status"><i className={/catching|connect|Waiting/.test(status) ? 'waiting' : ''}/>{status === 'Live translation on' ? 'Live' : status}</span></div>
    <div className="translation-scroll" ref={scroll} tabIndex={0} aria-label="Conversation messages"
      onWheel={event => {if (event.deltaY < 0) pauseFollowing(); else programmatic.current = false;}} onTouchStart={() => {touching.current = true; pauseFollowing();}} onTouchEnd={() => {touching.current = false; const e = scroll.current!; following.current = e.scrollHeight - e.scrollTop - e.clientHeight < 24;}} onTouchCancel={() => {touching.current = false;}}
      onPointerDown={pauseFollowing} onKeyDown={event => {if (['ArrowUp', 'PageUp', 'Home'].includes(event.key)) pauseFollowing(); else programmatic.current = false;}}
      onScroll={() => {
        // WebKit emits a zero-sized scroll event when display:none is applied.
        if (!open) return;
        const element = scroll.current!;
        const movingDown = element.scrollTop > savedScrollTop.current + .5;
        savedScrollTop.current = element.scrollTop;
        if (programmatic.current) return;
        // An upward keyboard/wheel scroll starts inside the bottom threshold.
        // Resume only when the reader moves back down toward the latest message.
        following.current = !touching.current && element.scrollHeight - element.scrollTop - element.clientHeight < 24 && (following.current || movingDown);
        if (following.current) setUnread(false);
      }}>
      {entries.length ? entries.map(entry => <Message key={`${entry.participantId}:${entry.id}`} entry={entry} active={entry===entries.at(-1)&&entry.messageType!=='typed'&&activeSpeakers.includes(entry.participantId)} retry={onRetry} visible={open} color={colors[entry.participantId]||neutralParticipantColor} self={entry.participantId === participantId}/>) : <div className="translation-empty"><h3>The conversation starts here.</h3><p>Speak or send a message. Your language settings are independent.</p></div>}
    </div>
    {unread && <button className="new-translations" onClick={() => {following.current = true; followLatest();}}><ArrowDown size={14}/>New messages</button>}
    <form hidden={peek} className="conversation-composer" onSubmit={event=>{event.preventDefault();if(!draft.trim())return;onSend(draft.trim());setDraft('');following.current=true;followLatest();}}><textarea ref={composer} onFocus={()=>{if(sheet&&!focus&&snap!=='expanded')onSnap('expanded')}} aria-label="Message to everyone" placeholder="Message everyone…" maxLength={3000} rows={1} value={draft} onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();event.currentTarget.form?.requestSubmit();}}}/><button type="submit" disabled={!draft.trim()} aria-label="Send message">Send</button></form>
  </aside>;
}
