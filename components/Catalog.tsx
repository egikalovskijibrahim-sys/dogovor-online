'use client';
import { useState, useMemo, useEffect } from 'react';
import { Search, X, FileSearch, ChevronDown, SlidersHorizontal, Sparkles } from 'lucide-react';
import { catalogTemplates as templates, categories } from '@/lib/templates';
import TemplateCard from './TemplateCard';
import {matchesCatalogQuery} from '@/lib/catalog-search';
import { Handshake, Briefcase, Users, Wallet, Building2, Home, Car, Heart, Lightbulb, Files, FileText, ShieldAlert, ClipboardList } from 'lucide-react';

const categoryIcons: Record<string, typeof FileText> = {
 'Сделки с имуществом':Handshake,'Услуги и работы':Briefcase,'Трудовые отношения':Users,
 'Финансы':Wallet,'Бизнес':Building2,'Недвижимость':Home,'Транспорт':Car,
 'Семья и личные отношения':Heart,'Интеллектуальные права':Lightbulb,
 'Корпоративные документы':Files,'Доверенности и расписки':FileText,
 'Претензии и расторжение':ShieldAlert,'Приложения и акты':ClipboardList
};

export default function Catalog(){
 const [query,setQuery]=useState('');
 const [category,setCategory]=useState('Все');
 const [sort,setSort]=useState<'popular'|'az'>('popular');
 const [opened,setOpened]=useState<string[]>([]);
 const [closedWhileSearching,setClosedWhileSearching]=useState<string[]>([]);
 useEffect(()=>{
  const sync=()=>{setQuery(new URLSearchParams(window.location.search).get('q')||'');setClosedWhileSearching([]);};
  sync();window.addEventListener('popstate',sync);return()=>window.removeEventListener('popstate',sync);
 },[]);
 function updateQuery(value:string){
  setQuery(value);setClosedWhileSearching([]);
  const url=new URL(window.location.href);
  if(value.trim())url.searchParams.set('q',value);else url.searchParams.delete('q');
  window.history.replaceState(window.history.state,'',url.toString());
 }
 const filtered=useMemo(()=>{
  const result=templates.filter(t=>matchesCatalogQuery(t,query)&&(category==='Все'||t.category===category));
  return [...result].sort((a,b)=>sort==='az'?a.title.localeCompare(b.title,'ru'):(Number(Boolean(b.popular))-Number(Boolean(a.popular))||a.title.localeCompare(b.title,'ru')));
 },[query,category,sort]);
 const categoryCounts=useMemo(()=>categories.filter(c=>c!=='Все').map(c=>({name:c,count:templates.filter(t=>t.category===c&&matchesCatalogQuery(t,query)).length})).filter(c=>c.count>0),[query]);
 const groups=useMemo(()=>{
  const names=category==='Все'?categories.filter(c=>c!=='Все'):[category];
  return names.map(name=>({category:name,items:filtered.filter(t=>t.category===name)})).filter(g=>g.items.length);
 },[filtered,category]);
 function toggle(name:string){
  if(query.trim()||category!=='Все'){setClosedWhileSearching(p=>p.includes(name)?p.filter(c=>c!==name):[...p,name]);return;}
  setOpened(p=>p.includes(name)?p.filter(c=>c!==name):[...p,name]);
 }
 const reset=()=>{updateQuery('');setCategory('Все');setSort('popular');};
 return <>
  <div className="catalog-filters catalog-filters-modern">
   <label className="search catalog-search-modern">
    <Search size={21}/>
    <input type="search" placeholder="Найти договор: аренда, услуги, автомобиль…" aria-label="Поиск по названию договора" value={query} onChange={e=>updateQuery(e.target.value)}/>
    {query&&<button type="button" aria-label="Очистить поиск" onClick={()=>updateQuery('')}><X size={18}/></button>}
    <kbd>Поиск</kbd>
   </label>
   <div className="catalog-toolbar">
    <div className="catalog-category-label"><SlidersHorizontal size={15}/> Категории</div>
    <div className="catalog-category-chips" role="group" aria-label="Фильтр по категориям">
     <button type="button" className={'catalog-chip '+(category==='Все'?'active':'')} onClick={()=>setCategory('Все')}>Все <span>{templates.length}</span></button>
     {categoryCounts.map(item=>{
      const Icon=categoryIcons[item.name]||FileText;
      return <button type="button" key={item.name} className={'catalog-chip '+(category===item.name?'active':'')} onClick={()=>setCategory(item.name)}><Icon size={15}/>{item.name}<span>{item.count}</span></button>;
     })}
    </div>
   </div>
  </div>
  <div className="catalog-results-bar">
   <div className="catalog-count" aria-live="polite">Найдено <strong>{filtered.length}</strong> из {templates.length} шаблонов{category!=='Все'?' · '+category:''}</div>
   <label className="catalog-sort"><span>Сортировка</span><select value={sort} onChange={e=>setSort(e.target.value as 'popular'|'az')}><option value="popular">Сначала популярные</option><option value="az">По алфавиту</option></select></label>
  </div>
  {groups.length?(
   <div className="category-groups">
    {groups.map(group=>{
     const Icon=categoryIcons[group.category]||FileText;
     const isOpen=query.trim()||category!=='Все'?!closedWhileSearching.includes(group.category):opened.includes(group.category);
     return <section className="catalog-category-section" key={group.category}>
      <button type="button" className="catalog-category-heading" onClick={()=>toggle(group.category)} aria-expanded={isOpen}>
       <span className="catalog-category-heading-main"><span className="catalog-category-icon"><Icon size={21} strokeWidth={1.8}/></span><span>{group.category}</span><span className="catalog-category-total">{group.items.length}</span></span>
       <ChevronDown size={20} className={'catalog-category-chevron '+(isOpen?'expanded':'')}/>
      </button>
      {isOpen&&<div className="catalog-grid catalog-category-grid">{group.items.map(template=><TemplateCard key={template.slug} template={template}/>)}</div>}
     </section>;
    })}
   </div>
  ):(
   <div className="empty-state"><FileSearch size={40}/><h2>Ничего не найдено</h2><p>Попробуйте изменить запрос или выбрать другую категорию.</p><button className="button" onClick={reset}>Сбросить фильтры</button></div>
  )}
  {filtered.length>0&&<div className="catalog-end-note"><Sparkles size={16}/> Все шаблоны доступны бесплатно для заполнения и скачивания.</div>}
 </>;
}
