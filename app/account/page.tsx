import type {Metadata} from 'next';
import AccountPanel from '@/components/AccountPanel';
export const metadata:Metadata={title:'Аккаунт и сотрудники',description:'Облачный кабинет, доступ сотрудников и согласование документов.'};
export default function AccountPage(){return <div className="shell page account-page"><AccountPanel/></div>}
