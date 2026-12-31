export const dynamic = 'force-static';
import type {MetadataRoute} from 'next';
import {catalogTemplates as templates} from '@/lib/templates';
export default function sitemap():MetadataRoute.Sitemap{const url=process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/,'');if(!url)return [];return [{url,changeFrequency:'monthly',priority:1},{url:url+'/templates',changeFrequency:'weekly',priority:.9},{url:url+'/terms',changeFrequency:'yearly',priority:.3},{url:url+'/privacy',changeFrequency:'yearly',priority:.3},...templates.map(t=>({url:url+'/templates/'+t.slug,changeFrequency:'monthly' as const,priority:.7}))];}

