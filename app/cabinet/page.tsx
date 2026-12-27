import type {Metadata} from 'next';
import DocumentCabinet from '@/components/DocumentCabinet';
export const metadata:Metadata={title:'Мои документы',description:'Сохранённые договоры и документы.'};
export default function CabinetPage(){return <div className="shell page cabinet-page"><DocumentCabinet/></div>}
