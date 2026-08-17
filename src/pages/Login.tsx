import {useState,type FormEvent} from 'react';
import {supabase} from '../lib/supabase';
import {Eye,EyeOff,LogIn,Loader2} from 'lucide-react';
import logo from '../assets/LOGO.png';

const VERSION='1.0.0';
const REMEMBER_KEY='confdocente_remember_email';

type Errors={email?:string;password?:string;general?:string};

function validateEmail(v:string):string|undefined{
  const s=v.trim().toLowerCase();
  if(!s)return 'E-mail é obrigatório';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))return 'Formato de e-mail inválido';
  return undefined;
}
function validatePassword(v:string):string|undefined{
  if(!v)return 'Senha é obrigatória';
  if(v.length<6)return 'Senha deve ter pelo menos 6 caracteres';
  return undefined;
}

export default function Login(){
  const [email,setEmail]=useState(()=>localStorage.getItem(REMEMBER_KEY)||'');
  const [password,setPassword]=useState('');
  const [showPwd,setShowPwd]=useState(false);
  const [remember,setRemember]=useState(()=>!!localStorage.getItem(REMEMBER_KEY));
  const [errors,setErrors]=useState<Errors>({});
  const [submitting,setSubmitting]=useState(false);

  const clearError=(field:keyof Errors)=>setErrors(prev=>{if(prev[field]){const n={...prev};delete n[field];return n}return prev});

  const handleSubmit=async(e:FormEvent)=>{
    e.preventDefault();
    const eErr=validateEmail(email);
    const pErr=validatePassword(password);
    if(eErr||pErr){setErrors({email:eErr,password:pErr});return}
    setSubmitting(true);setErrors({});
    const clean=email.trim().toLowerCase();
    if(remember)localStorage.setItem(REMEMBER_KEY,clean);
    else localStorage.removeItem(REMEMBER_KEY);
    const{error}=await supabase.auth.signInWithPassword({email:clean,password});
    if(error){
      console.warn('[Login] status:',error.status,'code:',error.code);
      if(error.status&&error.status>=500){
        setErrors({general:'Não foi possível concluir o acesso devido a uma falha interna de autenticação. Tente novamente ou contate o administrador.'});
      }else{
        setErrors({general:'E-mail ou senha incorretos'});
      }
    }
    setSubmitting(false);
  };

  return(
    <div className="login-page">
      <form className="login-card" onSubmit={handleSubmit} noValidate>
        <img
          src={logo}
          alt="Conferência Docente"
          className="login-logo"
          onError={e=>{e.currentTarget.style.display='none'}}
        />
        <h1 className="login-title">Entrar</h1>
        <p className="login-subtitle">Acesse sua conta para conferir as cargas horárias.</p>

        {errors.general&&<div className="login-alert" role="alert">{errors.general}</div>}

        <div className={`login-field${errors.email?' has-error':''}`}>
          <label htmlFor="login-email">E-mail</label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="seu@email.com"
            value={email}
            onChange={e=>{setEmail(e.target.value);clearError('email')}}
            onBlur={()=>{const err=validateEmail(email);if(err)setErrors(p=>({...p,email:err}))}}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email?'err-email':undefined}
            disabled={submitting}
          />
          {errors.email&&<span id="err-email" className="login-error" role="alert">{errors.email}</span>}
        </div>

        <div className={`login-field${errors.password?' has-error':''}`}>
          <label htmlFor="login-password">Senha</label>
          <div className="login-pwd-wrap">
            <input
              id="login-password"
              type={showPwd?'text':'password'}
              autoComplete="current-password"
              placeholder="••••••"
              value={password}
              onChange={e=>{setPassword(e.target.value);clearError('password')}}
              onBlur={()=>{const err=validatePassword(password);if(err)setErrors(p=>({...p,password:err}))}}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password?'err-pwd':undefined}
              disabled={submitting}
            />
            <button
              type="button"
              className="login-pwd-toggle"
              onClick={()=>setShowPwd(!showPwd)}
              tabIndex={-1}
              aria-label={showPwd?'Ocultar senha':'Mostrar senha'}
            >
              {showPwd?<EyeOff size={18}/>:<Eye size={18}/>}
            </button>
          </div>
          {errors.password&&<span id="err-pwd" className="login-error" role="alert">{errors.password}</span>}
        </div>

        <div className="login-extras">
          <label className="login-check">
            <input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)} disabled={submitting}/>
            Lembrar meu e-mail
          </label>
          <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer" className="login-forgot">
            Esqueci minha senha
          </a>
        </div>

        <button type="submit" className="login-submit" disabled={submitting}>
          {submitting?<><Loader2 size={18} className="spin"/>Entrando...</>:<><LogIn size={18}/>Entrar</>}
        </button>

        <span className="login-version">Conferência Docente v{VERSION}</span>
      </form>
    </div>
  );
}
