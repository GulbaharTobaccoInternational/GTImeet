export type Language = { code: string; name: string; native: string; rtl?: boolean };
export const languages: Language[] = [
{code:'en',name:'English',native:'English'},{code:'pl',name:'Polish',native:'Polski'},
{code:'ru',name:'Russian',native:'Русский'},{code:'ar',name:'Arabic',native:'العربية',rtl:true},
{code:'hi',name:'Hindi',native:'हिन्दी'},{code:'ml',name:'Malayalam',native:'മലയാളം'},
{code:'ps',name:'Pashto',native:'پښتو',rtl:true},{code:'fa-AF',name:'Dari',native:'دری',rtl:true},
{code:'fa',name:'Persian',native:'فارسی',rtl:true},{code:'uz',name:'Uzbek',native:'Oʻzbekcha'},
{code:'kk',name:'Kazakh',native:'Қазақша'},{code:'fr',name:'French',native:'Français'},
{code:'de',name:'German',native:'Deutsch'},{code:'es',name:'Spanish',native:'Español'},
{code:'it',name:'Italian',native:'Italiano'},{code:'pt',name:'Portuguese',native:'Português'},
{code:'tr',name:'Turkish',native:'Türkçe'},{code:'uk',name:'Ukrainian',native:'Українська'},
{code:'zh',name:'Chinese',native:'中文'},{code:'ja',name:'Japanese',native:'日本語'},
{code:'ko',name:'Korean',native:'한국어'},{code:'nl',name:'Dutch',native:'Nederlands'},
{code:'sv',name:'Swedish',native:'Svenska'},{code:'da',name:'Danish',native:'Dansk'},
{code:'fi',name:'Finnish',native:'Suomi'},{code:'no',name:'Norwegian',native:'Norsk'},
{code:'cs',name:'Czech',native:'Čeština'},{code:'ro',name:'Romanian',native:'Română'},
{code:'el',name:'Greek',native:'Ελληνικά'},{code:'hu',name:'Hungarian',native:'Magyar'},
{code:'he',name:'Hebrew',native:'עברית',rtl:true},{code:'ur',name:'Urdu',native:'اردو',rtl:true},
{code:'bn',name:'Bengali',native:'বাংলা'},{code:'ta',name:'Tamil',native:'தமிழ்'},
{code:'te',name:'Telugu',native:'తెలుగు'},{code:'mr',name:'Marathi',native:'मराठी'},
{code:'id',name:'Indonesian',native:'Bahasa Indonesia'},{code:'ms',name:'Malay',native:'Bahasa Melayu'},
{code:'vi',name:'Vietnamese',native:'Tiếng Việt'},{code:'th',name:'Thai',native:'ไทย'},
{code:'sw',name:'Swahili',native:'Kiswahili'},{code:'tl',name:'Filipino',native:'Filipino'},
{code:'az',name:'Azerbaijani',native:'Azərbaycanca'},{code:'bg',name:'Bulgarian',native:'Български'},
{code:'hr',name:'Croatian',native:'Hrvatski'},{code:'sr',name:'Serbian',native:'Српски'},
{code:'sk',name:'Slovak',native:'Slovenčina'},{code:'sl',name:'Slovenian',native:'Slovenščina'},
{code:'lt',name:'Lithuanian',native:'Lietuvių'},{code:'lv',name:'Latvian',native:'Latviešu'},
{code:'et',name:'Estonian',native:'Eesti'},{code:'ka',name:'Georgian',native:'ქართული'},
{code:'hy',name:'Armenian',native:'Հայերեն'},{code:'ne',name:'Nepali',native:'नेपाली'},
];
export interface ViewState { fileId: string | null; page: number; zoom: number; pan: {x:number;y:number}; presenterId: string | null; compareId?: string|null; comparePage?: number; compareMode?: 'side'|'slider'; compareSplit?:number;syncCompare?:boolean;compareZoom?:number;comparePan?:Point; }
export const initialView: ViewState = {fileId:null,page:1,zoom:1,pan:{x:0,y:0},presenterId:null};
export interface SoloState {speakerId:string|null;revision:number;priorMics:Record<string,boolean>;applied:boolean;}
export interface Meeting {solo_speaker_id?:string|null;solo_revision?:number;solo_started_at?:string|null;solo_prior_mics?:Record<string,boolean>;solo_applied?:boolean;solo_missing_since?:string|null;solo_checked_at?:string|null;solo_lock?:string|null;solo_lock_until?:string|null; id:string; code:string; title:string; status:'active'|'ended'; started_at:string; ended_at:string|null; host_id:string; presentation:ViewState; revision:number; summary_status:'pending'|'generating'|'ready'|'failed'; }
export interface Participant { id:string; meeting_id:string; name:string; joined_at:string; last_seen:string; caption_language:string; hand_raised?:boolean; }
export interface Session { exitState?:'ended'|'left'; meeting:Meeting; participant:Participant; token:string; }
export interface InferredSpan {start:number;end:number;original:string;evidence:string;}
export interface Segment {display_original?:string|null;inferred_spans?:InferredSpan[];translation_spans?:Record<string,InferredSpan[]>;repair_checked?:boolean; message_type?:'spoken'|'typed'; id:string; meeting_id:string; participant_id:string; speaker:string; original:string; language:string; translations:Record<string,string>; created_at:string; }
export interface MeetingFile { id:string; meeting_id:string; name:string; mime:string; path:string; size:number; created_at:string; url?:string; }
export type Point={x:number;y:number};
export interface Annotation { id:string; meeting_id:string; file_id:string; page:number; participant_id:string; kind:'draw'|'ellipse'|'arrow'|'note'|'pin'; points:Point[]; text?:string; color:string; created_at?:string; }
export interface Snapshot { id:string; participant_id?:string; meeting_id:string; file_id:string; page:number; path:string; note:string; decision:'approved'|'changes'|null; view:ViewState; annotations:Annotation[]; created_at:string; url?:string; }
export interface Minutes { quick?:{outcome:string;decisionIndexes:number[];actionIndexes:number[]}; title:string; summary:string; purpose:string; discussion:string[]; decisions:string[]; approvals:string[]; changes:string[]; actions:{task:string;owner:string|null;deadline:string|null}[]; uncertainties:string[]; }
export interface MeetingDetails {features?:{experimentalMeetingVoice:boolean};meeting:Meeting;participants:Participant[];segments:Segment[];files:MeetingFile[];annotations:Annotation[];snapshots:Snapshot[];minutes:Minutes|null;turnTranslations?:import('./turns').TurnTranslation[];}
export interface SpeechTiming {audioCapturedAt?:number;audioReceivedAt?:number;transcriptionPartialAt?:number;transcriptionCompletedAt?:number;transcriptionFinalAt?:number;transcriptionUsableAt?:number;publishedAt?:number;receivedAt?:number;}
export interface Caption {translationPaused?:boolean;spans?:InferredSpan[];excluded?:boolean;messageType?:'spoken'|'typed';delivery?:'sending'|'failed'|'saved';translationError?:string;id:string;speaker:string;participantId:string;original:string;text:string;language:string;sourceLanguage?:string;final:boolean;at:number;updatedAt:number;pending?:boolean;requestId?:string;timing?:SpeechTiming;}
export type RoomEvent = {type:'speech';id:string;text:string;final:boolean;utteranceComplete?:boolean;speaker:string;participantId:string;at:number;language?:string;timing?:SpeechTiming}|{type:'view';view:ViewState;revision:number}|{type:'pointer';point:Point|null;fileId:string;page:number}|{type:'refresh';area:'files'|'annotations'|'snapshots'|'meeting'|'messages'}|{type:'stroke';annotation:Annotation}|{type:'reaction';id:string;emoji:'👍'|'👎';at:number}|{type:'hand';raised:boolean;at:number}|{type:'ending'}|{type:'ending-ready'}|{type:'ended'};
