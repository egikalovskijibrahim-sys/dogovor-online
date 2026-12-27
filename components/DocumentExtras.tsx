import type {DocumentContent} from '@/lib/templates';
export default function DocumentExtras({content}:{content:Pick<DocumentContent,'tables'|'attachments'>}){
 return <>{(content.tables||[]).map(t=><section className="contract-final-table" key={t.id}><h3>{t.title}</h3><div className="contract-table-scroll"><table><thead><tr>{t.headers.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{t.rows.map((r,i)=><tr key={i}>{r.map((x,j)=><td key={j}>{x}</td>)}</tr>)}</tbody></table></div>{t.total&&<p><b>Итого: {t.total} ₽</b></p>}</section>)}{(content.attachments||[]).map(a=><section className="contract-final-table" key={a.id}><h3>{a.title}</h3>{a.lines.map((x,i)=><p key={i}>{x}</p>)}</section>)}</>;
}
