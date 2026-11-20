import type {Kutu6, NesneKatalogGirdi} from './ortak';

type V3 = [number, number, number];
export type DuvarAdi = 'arka' | 'sol' | 'sag' | 'zemin' | 'tavan';
export type Aciklik = {duvar: 'arka' | 'sol' | 'sag'; u0: number; u1: number};
export type OdaOlcu = {G: number; D: number; H: number; T: number; kapi: (Aciklik & {h: number}) | null; pencereler: (Aciklik & {y0: number; y1: number})[]; supurgelik: number};
export type NesneGirdi = {nesne: string; id?: string; duvar?: DuvarAdi; x?: number; z?: number; y?: number; hiza?: string; [durum: string]: unknown};
export type OdaGirdi = {
	genislik?: number;
	derinlik?: number;
	yukseklik?: number;
	kapi?: false | {duvar?: 'arka' | 'sol' | 'sag'; x?: number; z?: number; genislik?: number; yukseklik?: number};
	pencere?: {duvar?: 'arka' | 'sol' | 'sag'; x?: number; z?: number; genislik?: number; alt?: number; yukseklik?: number};
	nesneler?: NesneGirdi[];
	supurgelik?: boolean | number;
};
export type YerlesikNesne = {id: string; ad: string; kat: NesneKatalogGirdi; giris: NesneGirdi; konum: V3; duvar: DuvarAdi; don: number; kutu: Kutu6};
export type KurulmusOda = {olcu: OdaOlcu; nesneler: YerlesikNesne[]; hatalar: string[]};
export type AlanGirdi = {nesne: string; kip?: 'ic' | 'ust' | 'cevre' | 'sutun'; yukseklik?: number; pay?: number};

export const DUVAR_KALINLIK: number;
export const PAY: number;
export const ODA_VARSAYILAN: {genislik: number; derinlik: number; yukseklik: number};
export const ALAN_KIPLERI: string[];
export function yereldenOdaya(n: V3, konum: V3, duvar: DuvarAdi): V3;
export function kutuDonustur(k: Kutu6, konum: V3, duvar: DuvarAdi): Kutu6;
export function odaOlcu(oda?: OdaGirdi): OdaOlcu;
export function varsayilanDuvar(kat: NesneKatalogGirdi): DuvarAdi;
export function yerlestir(kat: NesneKatalogGirdi, g: NesneGirdi, olcu: OdaOlcu): {konum: V3; duvar: DuvarAdi; don: number; kutu: Kutu6};
export function odaKur(oda: OdaGirdi, katalog: Record<string, NesneKatalogGirdi>, yol?: string): KurulmusOda;
export function alanKur(alan: AlanGirdi, oda: KurulmusOda): {kutular: Kutu6[]; capa: V3} | null;
export function hedefDenetle(n: string, oda: KurulmusOda, sahne: {alanlar?: unknown[]; yaylar?: unknown[]}): string | null;
