import Link from 'next/link';
import {ArrowRight,FileText} from 'lucide-react';
import {CategoryIcon} from './Icons';
import type {Template} from '@/lib/templates';
export default function TemplateCard({template,compact=false}:{template:Template;compact?:boolean}){return <Link className={compact?'template-card compact':'template-card'} href={'/templates/'+template.slug}><span className="template-icon">{compact?<FileText size={29} strokeWidth={1.55}/>:<CategoryIcon name={template.icon}/>}</span><div className="template-card-text">{!compact&&<span className="template-category">{template.category}</span>}<h3>{template.title}</h3>{!compact&&<p>{template.description}</p>}</div><ArrowRight className="card-arrow" size={18}/></Link>}
