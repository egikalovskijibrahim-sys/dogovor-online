import type { Metadata } from 'next';
import './globals.css';
import './theme.css';
import './document.css';
import './refined.css';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
const siteUrl=process.env.NEXT_PUBLIC_SITE_URL?.trim();
export const metadata:Metadata={title:{default:'Договор.Онлайн — бесплатный конструктор договоров',template:'%s | Договор.Онлайн'},description:'Выберите шаблон договора, заполните данные и скачайте документ в PDF или Word.',robots:siteUrl?{index:true,follow:true}:{index:false,follow:false},...(siteUrl?{metadataBase:new URL(siteUrl)}:{})};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="ru" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:"try{document.documentElement.dataset.theme=localStorage.getItem('dogovor-online-theme')==='dark'?'dark':'light'}catch(e){document.documentElement.dataset.theme='light'}"}}/></head><body><Header/><main>{children}</main><Footer/></body></html>}
