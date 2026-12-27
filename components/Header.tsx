'use client';
import Link from 'next/link';
import { ArrowUpRight, Scale, Menu, X } from 'lucide-react';
import {useState} from 'react';
export function Logo(){return <Link href="/" className="logo" aria-label="Договор.Онлайн — главная"><span className="logo-mark"><Scale size={25} strokeWidth={1.8}/></span><span>Договор<span className="brand-dot">.</span>Онлайн</span></Link>}
export default function Header(){
const [open,setOpen]=useState(false);
return <header className="header"><div className="shell head-inner"><Logo/><nav aria-label="Главная навигация" className={open?'nav nav-open':'nav'}><Link onClick={()=>setOpen(false)} href="/templates">Шаблоны</Link><Link onClick={()=>setOpen(false)} href="/cabinet">Мои документы</Link><Link onClick={()=>setOpen(false)} href="/account">Аккаунт</Link><Link onClick={()=>setOpen(false)} href="/#how">Как это работает</Link><Link onClick={()=>setOpen(false)} href="/#faq">Вопросы</Link></nav><Link href="/templates" className="button button-small header-cta">Создать договор <ArrowUpRight size={17}/></Link><button className="mobile-toggle" aria-label={open?'Закрыть меню':'Открыть меню'} aria-expanded={open} onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button></div></header>
}
