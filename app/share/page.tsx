import type {Metadata} from 'next';
import ShareReview from '@/components/ShareReview';
export const metadata:Metadata={title:'Согласование документа',robots:{index:false,follow:false}};
export default function SharePage(){return <div className="shell page share-page"><ShareReview/></div>}
