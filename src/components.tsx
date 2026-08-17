import type{ReactNode}from'react';
import{NavLink,useNavigate}from'react-router-dom';
import{LogOut,Menu,X,ChevronDown,KeyRound}from'lucide-react';
import{useAuth}from'./AuthContext';
import { getNavItems, profileLabel } from './lib/permissions';
import{useState,useRef,useEffect}from'react';
import logo from'./assets/LOGO.png';

export function Button(p:React.ButtonHTMLAttributes<HTMLButtonElement>){
  return<button {...p} className={`btn ${p.className||''}`}>{p.children}</button>;
}
export function Badge({children,tone='gray'}:{children:ReactNode;tone?:string}){
  return<span className={`badge ${tone}`}>{children}</span>;
}
export function Card({children,className='',style,onClick}:{children:ReactNode;className?:string;style?:React.CSSProperties;onClick?:()=>void}){
  return<section className={`card ${className}`} style={style} onClick={onClick}>{children}</section>;
}

export function Layout({children}:{children:ReactNode}){
  const{profile,signOut}=useAuth();
  const[accountOpen,setAccountOpen]=useState(false);
  const[mobileOpen,setMobileOpen]=useState(false);
  const accountRef=useRef<HTMLDivElement>(null);
  const nav=useNavigate();

  useEffect(()=>{
    const handler=(e:MouseEvent)=>{
      if(accountRef.current&&!accountRef.current.contains(e.target as Node))setAccountOpen(false);
    };
    document.addEventListener('mousedown',handler);
    return()=>document.removeEventListener('mousedown',handler);
  },[]);

  const visibleItems = getNavItems(profile?.perfil);

  return(
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <button className="hamburger" onClick={()=>setMobileOpen(!mobileOpen)} aria-label="Menu">
            {mobileOpen?<X size={22}/>:<Menu size={22}/>}
          </button>
          <div className="topbar-brand" onClick={()=>nav('/')}>
            <img src={logo} alt="" className="topbar-logo" onError={e=>{e.currentTarget.style.display='none'}}/>
            <span>Conferência Docente</span>
          </div>
        </div>

        <nav className={`topbar-nav${mobileOpen?' open':''}`}>
          {visibleItems.map((i:{label:string;path:string})=>(
            <NavLink key={i.path} to={i.path} end={i.path==='/'}
              onClick={()=>setMobileOpen(false)}>
              {i.label}
            </NavLink>
          ))}
        </nav>

        <div className="topbar-right">
          <div className="account-wrap" ref={accountRef}>
            <button className="account-btn" onClick={()=>setAccountOpen(!accountOpen)}>
              <span className="account-name">{profile?.nome}</span>
              <span className="account-role">{profileLabel(profile?.perfil)}</span>
              <ChevronDown size={14}/>
            </button>
            {accountOpen&&(
              <div className="account-menu">
                <div className="account-info">
                  <b>{profile?.nome}</b>
                  <small>{profile?.email}</small>
                  <small>{profileLabel(profile?.perfil)}</small>
                </div>
                <hr/>
                <button onClick={()=>{setAccountOpen(false);nav('/alterar-senha');}}><KeyRound size={16}/>Alterar minha senha</button>
                <button onClick={()=>{setAccountOpen(false);signOut()}}><LogOut size={16}/>Sair</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="app-main">{children}</main>
    </div>
  );
}
