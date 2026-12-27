'use client';
import { useState, useMemo } from 'react';
import { Search, X, FileSearch, ChevronDown } from 'lucide-react';
import { templates, categories } from '@/lib/templates';
import TemplateCard from './TemplateCard';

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

  const filtered = useMemo(() => templates.filter(t =>
    !query.trim() ||
    (t.title + ' ' + t.short + ' ' + t.description + ' ' + t.category)
      .toLowerCase().includes(query.trim().toLowerCase())
  ), [query]);

  const groups = categories
    .filter(c => c !== 'Все')
    .map(category => ({
      category,
      items: filtered.filter(t => t.category === category)
    }))
    .filter(group => group.items.length > 0);

  function toggle(category: string) {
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
            onChange={e => setQuery(e.target.value)}
          />
          {query && (
            <button aria-label="Очистить поиск" onClick={() => setQuery('')}>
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
const isOpen = opened.includes(group.category) || !!query.trim();

            return (
              <section
                key={group.category}
                style={{
                  marginBottom: 14,
                  border: '1px solid var(--border, #e9e5f2)',
                  borderRadius: 16,
                  overflow: 'hidden',
                  background: 'var(--white, #fff)'
                }}
              >
                <button
                  type="button"
                  onClick={() => toggle(group.category)}
                  aria-expanded={isOpen}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '20px 22px',
                    border: 0,
                    background: 'transparent',
                    color: 'inherit',
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontSize: 16,
                    fontWeight: 650
                  }}
                >
                  <span style={{display:'flex',alignItems:'center',gap:12}}>
  <span style={{display:'flex',alignItems:'center',justifyContent:'center',width:42,height:42,borderRadius:12,background:'var(--dark-soft, #F1EBFF)',color:'var(--dark-accent, #7546F5)',flexShrink:0}}>
    <CategoryIcon size={22} strokeWidth={1.8}/>
  </span>
  {group.category}
                    <span style={{
                      marginLeft: 10,
                      color: 'var(--dark-muted, #8b7ca9)',
                      fontSize: 13,
                      fontWeight: 500
                    }}>
                      {group.items.length}
                    </span>
                  </span>

                  <ChevronDown
                    size={21}
                    style={{
                      flexShrink: 0,
                      transition: 'transform .25s ease',
                      transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      color: 'var(--dark-accent, #7546F5)'
                    }}
                  />
                </button>

                {isOpen && (
                  <div
                    className="catalog-grid"
                    style={{ padding: '0 18px 20px' }}
                  >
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
          <button className="button" onClick={() => setQuery('')}>
            Сбросить поиск
          </button>
        </div>
      )}
    </>
  );
}