import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import './control-hints.css';
const friendly:Record<string,string>={'Text note':'Add text','Comment pin':'Add comment','Freehand draw':'Draw','Circle / ellipse':'Circle / ellipse','Laser pointer':'Pointer','Select annotation':'Select annotation','Close live translation panel':'Collapse translation history'};
type Hint={anchor:HTMLElement;label:string;touch:boolean};
/** One lightweight, portalled hint for existing controls, including dialog controls. */
export function ControlHints(){
  const [hint,setHint]=useState<Hint|null>(null),[position,setPosition]=useState({left:0,top:0});
  const bubble=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined,expiry:ReturnType<typeof setTimeout>|undefined,anchor:HTMLElement|null=null,nativeTitle:string|null=null;
    const control=(target:EventTarget|null)=>target instanceof Element?target.closest<HTMLElement>('button[aria-label],button[data-tooltip],button[title],select[aria-label]'):null;
    const hide=()=>{clearTimeout(timer);clearTimeout(expiry);if(anchor&&nativeTitle!==null)anchor.setAttribute('title',nativeTitle);nativeTitle=null;anchor=null;setHint(null)};
    const show=(element:HTMLElement,touch=false,delay=350)=>{
      const label=element.dataset.tooltip||element.getAttribute('aria-label')||element.title;
      if(!label)return;
      if(anchor===element&&!touch)return;
      hide();anchor=element;nativeTitle=element.getAttribute('title');element.removeAttribute('title');timer=setTimeout(()=>{setHint({anchor:element,label:friendly[label]||label,touch});if(touch)expiry=setTimeout(hide,1500)},delay);
    };
    const over=(e:PointerEvent)=>{if(e.pointerType==='touch')return;const el=control(e.target);if(el)show(el)};
    const out=(e:PointerEvent)=>{if(e.pointerType==='touch')return;if(anchor&&!anchor.contains(e.relatedTarget as Node|null))hide()};
    const focus=(e:FocusEvent)=>{const el=control(e.target);if(el&&el.matches(':focus-visible'))show(el,false,150)};
    const blur=(e:FocusEvent)=>{if(anchor&&!anchor.contains(e.relatedTarget as Node|null))hide()};
    const touch=(e:PointerEvent)=>{if(e.pointerType!=='touch')return;const el=control(e.target);if(el?.closest('.annotation-tools')&&el.hasAttribute('aria-pressed'))show(el,true,50)};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')hide()};
    const scroll=(e:Event)=>{if(e.target instanceof Element&&anchor&&!e.target.contains(anchor))return;hide()};
    document.addEventListener('pointerover',over);document.addEventListener('pointerout',out);document.addEventListener('focusin',focus);document.addEventListener('focusout',blur);document.addEventListener('pointerdown',hide);document.addEventListener('pointerup',touch);document.addEventListener('keydown',key);document.addEventListener('scroll',scroll,true);window.addEventListener('resize',hide);
    return()=>{hide();document.removeEventListener('pointerover',over);document.removeEventListener('pointerout',out);document.removeEventListener('focusin',focus);document.removeEventListener('focusout',blur);document.removeEventListener('pointerdown',hide);document.removeEventListener('pointerup',touch);document.removeEventListener('keydown',key);document.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',hide)};
  },[]);
  useLayoutEffect(()=>{
    if(!hint||!bubble.current)return;
    const r=hint.anchor.getBoundingClientRect(),b=bubble.current.getBoundingClientRect(),viewport=window.visualViewport;
    const top=viewport?.offsetTop||0,left=viewport?.offsetLeft||0,width=viewport?.width||innerWidth,height=viewport?.height||innerHeight;
    setPosition({left:Math.max(left+8,Math.min(r.left+r.width/2-b.width/2,left+width-b.width-8)),top:r.top-b.height-9>=top+8?r.top-b.height-9:Math.min(r.bottom+9,top+height-b.height-8)});
    const previous=hint.anchor.getAttribute('aria-describedby');
    hint.anchor.setAttribute('aria-describedby',[previous,'meeting-control-hint'].filter(Boolean).join(' '));
    return()=>{if(previous)hint.anchor.setAttribute('aria-describedby',previous);else hint.anchor.removeAttribute('aria-describedby')};
  },[hint]);
  return hint?createPortal(<div ref={bubble} id="meeting-control-hint" className="control-hint" role={hint.touch?'status':'tooltip'} style={position}>{hint.label}</div>,document.fullscreenElement||document.body):null;
}
