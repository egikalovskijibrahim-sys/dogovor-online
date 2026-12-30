'use client';
import { useState, useMemo, useEffect } from 'react';
import { Search, X, FileSearch, ChevronDown } from 'lucide-react';
import { templates, categories } from '@/lib/templates';
import TemplateCard from './TemplateCard';
import {matchesCatalogQuery} from '@/lib/catalog-search';

import { Handshake, Briefcase, Users, Wallet, Building2, Home, Car, Heart, Lightbulb, Files, FileText, ShieldAlert, ClipboardList } from 'lucide-react';

const categoryIcons: Record<string, typeof FileText> = {
  'Сделки с имуществом': Handshake,
  'Услуги и работы': Briefcase,
  'Трудовые отношения': Users,
  'Финансы': Wallet,
  'Бизнес': Building2,
  'Недвижимость': Home,
  'Транспорт': Car,
  'Семья и личные отношения': Heart,
  'Интеллектуальные права': Lightbulb,
  'Корпоративные документы': Files,
  'Доверенности и расписки': FileText,
  'Претензии и расторжение': ShieldAlert,
  'Приложения и акты': ClipboardList
};

export default function Catalog() {
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<string[]>([]);
  const [closedWhileSearching,setClosedWhileSearching]=useState<string[]>([]);
  useEffect(()=>{
    const sync=()=>{setQuery(new URLSearchParams(window.location.search).get('q')||'');setClosedWhileSearching([]);};
    sync();
    window.addEventListener('popstate',sync);
    return ()=>window.removeEventListener('popstate',sync);
  },[]);
  function updateQuery(value:string){
    setQuery(value);setClosedWhileSearching([]);
    const url=new URL(window.location.href);
    if(value.trim())url.searchParams.set('q',value);else url.searchParams.delete('q');
    window.history.replaceState(window.history.state,'',url.toString());
  }

  const filtered = useMemo(() => templates.filter(t => matchesCatalogQuery(t,query)), [query]);

  const groups = categories
    .filter(c => c !== 'Все')
    .map(category => ({
      category,
      items: filtered.filter(t => t.category === category)
    }))
    .filter(group => group.items.length > 0);

  function toggle(category: string) {
    if(query.trim()){setClosedWhileSearching(prev=>prev.includes(category)?prev.filter(c=>c!==category):[...prev,category]);return;}
    setOpened(prev =>
      prev.includes(category)
        ? prev.filter(c => c !== category)
        : [...prev, category]
    );
  }

  return (
    <>
      <div className="catalog-filters">
        <label className="search">
          <Search size={22} />
          <input
            type="search"
            placeholder="Поиск по названию договора"
            aria-label="Поиск по названию договора"
            value={query}
            onChange={e => updateQuery(e.target.value)}
          />
          {query && (
            <button aria-label="Очистить поиск" onClick={() => updateQuery('')}>
              <X size={18} />
            </button>
          )}
        </label>
      </div>

      <div className="catalog-count" aria-live="polite">
        Найдено: {filtered.length} из {templates.length}
      </div>

      {groups.length ? (
        <div className="category-groups">
          {groups.map(group => {
            const CategoryIcon = categoryIcons[group.category] || FileText;
const isOpen = query.trim()?!closedWhileSearching.includes(group.category):opened.includes(group.category);

            return (
              <section key={group.category} className="catalog-group">
                <button
                  type="button"
                  className="catalog-group-toggle"
                  onClick={() => toggle(group.category)}
                  aria-expanded={isOpen}
                >
                  <span className="category-heading">
                    <span className="category-symbol" aria-hidden="true">
                      <CategoryIcon size={22} strokeWidth={1.8}/>
                    </span>
                    <span className="category-name">{group.category}</span>
                  </span>
                  <span className="category-trailing">
                    <span className="category-count">{group.items.length}</span>
                    <ChevronDown className="category-chevron" size={21} aria-hidden="true"/>
                  </span>
                </button>

                {isOpen && (
                  <div className="catalog-grid">
                    {group.items.map(template => (
                      <TemplateCard
                        key={template.slug}
                        template={template}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">
          <FileSearch size={40} />
          <h2>Ничего не найдено</h2>
          <p>Попробуйте изменить поисковый запрос.</p>
          <button className="button" onClick={() => updateQuery('')}>
            Сбросить поиск
          </button>
        </div>
      )}
    </>
  );
}