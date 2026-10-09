import {MarkedText} from './MarkedText';
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {languages, type Caption} from '../../shared/types';
import {latency} from './latency';
import {captionTail} from './sheet';

export function CompactCaptions({captions, visible}: {captions: Caption[]; visible: boolean}) {
  // Use the latest individual speech chunk, never the beginning of a long speaker turn.
  const latest = captions.filter(c => !c.excluded&&c.text.trim()).reduce<Caption | undefined>((last, c) => !last || c.at > last.at ? c : last, undefined);
  const [fresh, setFresh] = useState(false);
  const text = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const element = text.current;
    if (!element) return;
    // Keep the last two rendered lines visible, including the newest words.
    const revealLatest = () => {element.scrollTop = element.scrollHeight;};
    revealLatest();
    const observer = new ResizeObserver(revealLatest);
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible, latest?.text]);
  useEffect(() => {
    const age = Date.now() - (latest?.updatedAt || latest?.at || 0);
    setFresh(age < 14000);
    const timer = setTimeout(() => setFresh(false), Math.max(0, 14000 - age));
    return () => clearTimeout(timer);
  }, [latest?.id, latest?.text, latest?.updatedAt]);
  useLayoutEffect(()=>{if(!visible||!fresh||!latest?.text)return;const frame=requestAnimationFrame(()=>latency('client_rendered',`${latest.participantId}:${latest.id}`,{requestId:latest.requestId,...latest.timing,characters:latest.text.length,words:latest.text.trim().split(/\s+/).length,final:latest.final,target:latest.language,surface:'overlay'}));return()=>cancelAnimationFrame(frame)},[visible,fresh,latest?.text,latest?.requestId,latest?.final]);
  if (!visible || !latest) return null;
  return <div className={`compact-captions ${fresh ? 'is-current' : ''}`} aria-hidden={!fresh} data-caption-id={latest.id}>
    <span className="compact-caption-speaker">{latest.speaker}</span>
    <p ref={text} lang={latest.language} dir={languages.find(l => l.code === latest.language)?.rtl ? 'rtl' : 'auto'}>{latest.spans?.length?<MarkedText text={latest.text} spans={latest.spans}/>:captionTail(latest.text)}
    </p>
  </div>;
}
