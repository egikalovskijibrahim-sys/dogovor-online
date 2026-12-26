import { FileText, ShoppingBag, KeyRound, BriefcaseBusiness, UsersRound, Hammer, Coins, Truck, Handshake, LockKeyhole, Package } from 'lucide-react';
const icons={shopping:ShoppingBag,key:KeyRound,briefcase:BriefcaseBusiness,users:UsersRound,hammer:Hammer,coins:Coins,truck:Truck,handshake:Handshake,lock:LockKeyhole,package:Package};
export function CategoryIcon({name,size=24}:{name:string;size?:number}){const Icon=icons[name as keyof typeof icons]||FileText;return <Icon size={size} strokeWidth={1.7}/>;}
