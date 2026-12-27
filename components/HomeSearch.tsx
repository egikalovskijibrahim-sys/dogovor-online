'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Search} from 'lucide-react';

export default function HomeSearch(){
 const router=useRouter();
 const [query,setQuery]=useState('');
 return <form className="home-search" role="search" onSubmit={e=>{
  e.preventDefault();
  const q=query.trim();
  router.push('/templates/'+(q?'?q='+encodeURIComponent(q):''));
 }}>
  <label className="search"><Search size={20}/><input type="search" aria-label="Найти договор" placeholder="Например, купля-продажа автомобиля" value={query} onChange={e=>setQuery(e.target.value)} maxLength={200}/></label>
  <button className="button" type="submit">Найти</button>
 </form>;
}
