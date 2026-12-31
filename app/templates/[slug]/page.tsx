import type { Metadata } from 'next';
import {notFound} from 'next/navigation';
import Link from 'next/link';
import {ChevronRight} from 'lucide-react';
import {templates,legacyTemplateRoutes} from '@/lib/templates';
import Builder from '@/components/Builder';
export function generateStaticParams(){return templates.map(t=>({slug:t.slug}));}
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{const {slug}=await params;const t=templates.find(t=>t.slug===slug);return t?{title:t.title,description:t.description,alternates:{canonical:'/templates/'+(legacyTemplateRoutes[slug]||slug)},...(legacyTemplateRoutes[slug]?{robots:{index:false,follow:true}}:{})}:{};}
export default async function BuilderPage({params}:{params:Promise<{slug:string}>}){const {slug}=await params;const t=templates.find(t=>t.slug===slug);if(!t)notFound();return <div className="shell page builder-page"><div className="breadcrumb"><Link href="/">Главная</Link><ChevronRight size={15}/><Link href="/templates">Шаблоны</Link><ChevronRight size={15}/><span>{t.title}</span></div><div className="builder-heading"><div><span className="kicker">{t.category.toUpperCase()}</span><h1>{t.title}</h1><p>{t.description} Выберите условия и заполните поля в тексте ниже.</p></div><span className="free-label">Бесплатно</span></div><Builder template={t}/></div>}
