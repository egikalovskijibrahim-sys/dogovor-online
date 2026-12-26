export const dynamic = 'force-static';
import type {MetadataRoute} from 'next';
export default function robots():MetadataRoute.Robots{const url=process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/,'');return url?{rules:{userAgent:'*',allow:'/'},sitemap:url+'/sitemap.xml'}:{rules:{userAgent:'*',disallow:'/'}};}

