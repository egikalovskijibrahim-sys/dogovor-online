import Link from 'next/link';
import { Logo } from './Header';
export default function Footer(){return <footer className="footer"><div className="shell footer-top"><div><Logo/><p>Бесплатный конструктор документов.</p></div><nav aria-label="Навигация в подвале"><Link href="/templates">Все шаблоны</Link><Link href="/#how">Как это работает</Link><Link href="/#faq">Вопросы и ответы</Link></nav></div><div className="shell footer-bottom"><span>© {new Date().getFullYear()} Договор.Онлайн</span><span>Демонстрационные проекты документов. Требуется проверка перед использованием.</span></div></footer>}
