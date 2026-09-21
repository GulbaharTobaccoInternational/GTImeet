import React,{lazy,Suspense,useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {Home} from './history/Home';
import {Spinner,Button} from './components/ui';
import {getSession,navigate} from './lib/api';
import './styles.css';
const Interpreter=lazy(()=>import('./interpreter/Interpreter'));
const MeetingRoom=lazy(()=>import('./meeting/MeetingRoom'));
const MeetingDetailsPage=lazy(()=>import('./history/MeetingDetails'));
class Boundary extends React.Component<{children:React.ReactNode},{error:boolean}>{state={error:false};static getDerivedStateFromError(){return {error:true}}render(){return this.state.error?<div className="recovery"><h1>Let’s get you back.</h1><p>The view could not load. Your saved meeting records are safe.</p><Button variant="primary" onClick={()=>location.reload()}>Reload meeting</Button></div>:this.props.children;}}
function App(){const path=useSyncExternalStore(cb=>{window.addEventListener('popstate',cb);return()=>window.removeEventListener('popstate',cb)},()=>location.pathname);const [,route,id]=path.split('/');const session=id?getSession(id):undefined;if(route==='join')return <Home key={id} joinCode={id}/>;if((route==='room'||route==='meetings')&&!session)return <div className="recovery"><h1>Your meeting access lives on your device.</h1><p>To enter this meeting, use its invitation link or meeting code.</p><Button variant="primary" onClick={()=>navigate('/')}>Go to home</Button></div>;return <Boundary key={path}><Suspense fallback={<Spinner label="Opening your meeting…"/>}>{route==='interpreter'?<Interpreter/>:route==='room'&&session?<MeetingRoom session={session}/>:route==='meetings'&&session?<MeetingDetailsPage session={session}/>:<Home/>}</Suspense></Boundary>}
createRoot(document.getElementById('root')!).render(<App/>);
