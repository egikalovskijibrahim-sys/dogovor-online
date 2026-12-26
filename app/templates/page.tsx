import type { Metadata } from 'next';
import Link from 'next/link';
import {ChevronRight} from 'lucide-react';
import Catalog from '@/components/Catalog';
export const metadata:Metadata={title:'Каталог договоров',description:'Бесплатные демонстрационные шаблоны договоров. Поиск, категории и заполнение онлайн.',alternates:{canonical:'/templates'}};
export default function TemplatesPage(){return <div className="shell page catalog-page"><div className="breadcrumb"><Link href="/">Главная</Link><ChevronRight size={15}/><span>Шаблоны</span></div><div className="catalog-header"><span className="kicker">КАТАЛОГ ДОКУМЕНТОВ</span><h1>Выберите договор<span>.</span></h1><p>Найдите подходящий шаблон и заполните форму. Скачивание бесплатно.</p></div><Catalog/></div>}
