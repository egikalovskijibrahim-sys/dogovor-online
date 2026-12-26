import Link from 'next/link';
export default function NotFound(){return <div className="shell page empty-state"><h1>Страница не найдена</h1><p>Выберите другой договор в каталоге.</p><Link className="button" href="/templates">В каталог</Link></div>}
