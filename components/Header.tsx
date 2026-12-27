'use client';
import Link from 'next/link';
import {ArrowUpRight, Scale, Menu, X, Moon, Sun} from 'lucide-react';
import {useEffect,useState} from 'react';

type Theme='light'|'dark';
const THEME_KEY='dogovor-online-theme';
export function Logo(){return <Link href="/" className="logo" aria-label="Договор.Онлайн — главная"><span className="logo-mark"><Scale size={25} strokeWidth={1.8}/></span><span>Договор<span className="brand-dot">.</span>Онлайн</span></Link>}
export default function Header(){
 const [open,setOpen]=useState(false);
 const [theme,setTheme]=useState<Theme>('light');
 useEffect(()=>{
  const root=document.documentElement;
  setTheme(root.dataset.theme==='dark'?'dark':'light');
  function sync(e:StorageEvent){
   if(e.key===THEME_KEY){const next=e.newValue==='dark'?'dark':'light';root.dataset.theme=next;setTheme(next);}
  }
  window.addEventListener('storage',sync);
  return()=>window.removeEventListener('storage',sync);
 },[]);
 function toggleTheme(){
  const next:Theme=theme==='light'?'dark':'light';
  document.documentElement.dataset.theme=next;
  setTheme(next);
  try{localStorage.setItem(THEME_KEY,next);}catch{}
 }
 const themeLabel=theme==='dark'?'Включить светлую тему':'Включить тёмную тему';
 return <header className="header"><div className="shell head-inner"><Logo/>
  <nav aria-label="Главная навигация" className={open?'nav nav-open':'nav'}><Link onClick={()=>setOpen(false)} href="/templates">Шаблоны</Link><Link onClick={()=>setOpen(false)} href="/cabinet">Мои документы</Link><Link onClick={()=>setOpen(false)} href="/account">Аккаунт</Link><Link onClick={()=>setOpen(false)} href="/#how">Как это работает</Link><Link onClick={()=>setOpen(false)} href="/#faq">Вопросы</Link></nav>
  <div className="header-actions">
   <button type="button" className="theme-toggle" aria-label={themeLabel} aria-pressed={theme==='dark'} title={themeLabel} onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}<span>{theme==='dark'?'Светлая':'Тёмная'}</span></button>
   <Link href="/templates" className="button button-small header-cta">Создать договор <ArrowUpRight size={17}/></Link>
   <button className="mobile-toggle" aria-label={open?'Закрыть меню':'Открыть меню'} aria-expanded={open} onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button>
  </div>
 </div></header>
}
