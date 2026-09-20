import {memo,useLayoutEffect,useMemo,useRef,useState,type PointerEvent,type CSSProperties} from 'react';
import {ArrowDown,ChevronDown,Languages,X} from 'lucide-react';
import {languages,type Caption,type Participant} from '../../shared/types';
import type {CaptionTurn} from '../../shared/turns';
import {snapSheet,type SheetSnap} from './sheet';
import {participantColors,neutralParticipantColor} from './participant-colors';
import {latency} from './latency';
function languageName(code?:string){if(!code||code==='auto')return 'Detected speech';return languages.find(x=>x.code===code||x.name.toLowerCase()===code.toLowerCase())?.name||code;}
const Message=memo(function Message({entry,self,visible,color}:{entry:CaptionTurn;self:boolean;visible:boolean;color:typeof neutralParticipantColor}){const mixed=entry.chunks.some(x=>x.language!==entry.language);useLayoutEffect(()=>{if(!visible||!entry.text)return;const frame=requestAnimationFrame(()=>{for(const chunk of entry.chunks)if(chunk.text)latency('client_rendered',`${chunk.participantId}:${chunk.id}`,{requestId:chunk.requestId,...chunk.timing,final:chunk.final,target:chunk.language})});return()=>cancelAnimationFrame(frame);},[entry.text,entry.requestId,entry.final,visible]);return <article className={`translation-message ${self?'self':''} ${entry.final?'final':'interim'}`} style={{'--speaker-accent':color.accent,'--speaker-tint':color.tint} as CSSProperties} data-speaker-id={entry.participantId} data-turn={`${entry.participantId}:${entry.id}`} data-final={entry.final} data-language={entry.language} data-segments={entry.chunks.length}><div className="translation-message-meta"><span className="translation-avatar" aria-hidden="true">{entry.speaker.slice(0,1)}</span><strong>{entry.speaker}{self&&<small> You</small>}</strong><time dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time></div><div className="translation-language">{languageName(entry.sourceLanguage)} <span aria-hidden="true">→</span> {mixed?'Updating language…':languageName(entry.language)}</div><p lang={entry.language} dir={languages.find(l=>l.code===entry.language)?.rtl?'rtl':'auto'}>{mixed?entry.chunks.map(chunk=><span className="translation-language-chunk" key={chunk.id} lang={chunk.language}><small>{languageName(chunk.language)}</small>{chunk.text||'Translating…'}</span>):entry.text||'Listening…'}{!entry.final&&<span className="translation-live-dot" aria-label="Interim translation"/>}</p>{entry.pending&&<small className="translation-block-status">{entry.chunks.filter(x=>!x.final).length>1?'Catching up…':'Translating…'}</small>}{entry.original&&<details className="translation-original"><summary>Show original</summary><p dir="auto">{entry.original}</p></details>}</article>});

type PanelProps = {
  entries: CaptionTurn[];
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

export function TranslationPanel({entries, participants=[], language, onLanguage, onClose, participantId, status, open, sheet, snap, availableHeight, height, onDrag, onSnap}: PanelProps) {
  const colors=useMemo(()=>participantColors(participants),[participants]);
  const [width, setWidth] = useState(() => Math.max(320, Math.min(420, Number(localStorage.getItem('gti.translationWidth')) || 360)));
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
      if (open && following.current && !programmatic.current) followLatest('instant');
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
  return <aside id="live-translation" className="translation-panel" aria-label="Live Translation" hidden={!open} style={{'--translation-width': `${width}px`, ...(sheet ? {height} : {})} as CSSProperties}>
    {sheet ? <div className="translation-sheet-grip" role="slider" aria-label="Translation sheet size" aria-valuemin={0} aria-valuemax={2} aria-valuenow={snap === 'expanded' ? 2 : 1} aria-valuetext={snap === 'expanded' ? 'Expanded' : 'Partially open'} tabIndex={0}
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
    ><span/><span className="sheet-grip-hint">Drag for more</span></div> : <div role="separator" aria-label="Resize live translation panel" aria-orientation="vertical" aria-valuemin={320} aria-valuemax={420} aria-valuenow={width} className="translation-resize" tabIndex={0}
      onKeyDown={event => {if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {event.preventDefault(); resize(width + (event.key === 'ArrowLeft' ? 10 : -10));}}}
      onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={event => {if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(event.currentTarget.parentElement!.getBoundingClientRect().right - event.clientX);}}
      onPointerUp={event => event.currentTarget.releasePointerCapture(event.pointerId)}/>
    }
    <header className="translation-panel-header">
      <div><Languages size={17}/><h2>Live Translation</h2></div>
      <span className="translation-language-select"><select aria-label="Live translation language" value={language} onChange={event => onLanguage(event.target.value)}>{languages.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}</select><ChevronDown size={13}/></span>
      <button onClick={onClose} aria-label="Close live translation panel" data-tooltip="Collapse translation history"><X size={18}/></button>
    </header>
    <div className="translation-panel-preferences"><span className="translation-feed-status"><i className={/catching|connect|Waiting/.test(status) ? 'waiting' : ''}/>{status === 'Live translation on' ? 'Live' : status}</span></div>
    <div className="translation-scroll" ref={scroll} tabIndex={0} aria-label="Translated conversation"
      onWheel={event => {if (event.deltaY < 0) pauseFollowing(); else programmatic.current = false;}} onTouchStart={() => {touching.current = true; pauseFollowing();}} onTouchEnd={() => {touching.current = false; const e = scroll.current!; following.current = e.scrollHeight - e.scrollTop - e.clientHeight < 24;}} onTouchCancel={() => {touching.current = false;}}
      onPointerDown={pauseFollowing} onKeyDown={event => {if (['ArrowUp', 'PageUp', 'Home'].includes(event.key)) pauseFollowing(); else programmatic.current = false;}}
      onScroll={() => {
        // WebKit emits a zero-sized scroll event when display:none is applied.
        if (!open) return;
        const element = scroll.current!;
        savedScrollTop.current = element.scrollTop;
        if (programmatic.current) return;
        following.current = !touching.current && element.scrollHeight - element.scrollTop - element.clientHeight < 24;
        if (following.current) setUnread(false);
      }}>
      {entries.length ? entries.map(entry => <Message key={`${entry.participantId}:${entry.id}`} entry={entry} visible={open} color={colors[entry.participantId]||neutralParticipantColor} self={entry.participantId === participantId}/>) : <div className="translation-empty"><h3>Your conversation, translated.</h3><p>Speak to see live translations here.</p></div>}
    </div>
    {unread && <button className="new-translations" onClick={() => {following.current = true; followLatest();}}><ArrowDown size={14}/>New translations</button>}
    <div className="translation-panel-note">Live wording may refine as the speaker continues.</div>
  </aside>;
}
