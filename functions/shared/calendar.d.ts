// Tipos para o app (TypeScript) usar o módulo compartilhado de agenda.
import type { Item } from '../../src/db/types';

export declare const SITE: string;
export declare function tzOffsetMinutes(tz: string, dateKey: string, time?: string): number;
export declare function isCalendarEligible(item: Partial<Item> | null | undefined): boolean;
export declare function effectiveTime(item: Item): string | null;
export declare function eventTimes(item: Item):
  | { allDay: true; startDate: string; endDate: string }
  | { allDay: false; startDate: string; startTime: string; endDate: string; endTime: string };
export declare function rrule(item: Item, tz: string): string | null;
export declare function eventDescription(item: Item): string;
export declare function icsEvent(item: Item, opts: { tz: string; now?: number }): string[];
export declare function buildIcs(items: Item[], opts?: { tz?: string; name?: string; now?: number }): string;
export declare function googleCalendarUrl(item: Item, opts: { tz: string }): string;
export declare function googleEventResource(item: Item, opts: { tz: string }): Record<string, unknown>;
