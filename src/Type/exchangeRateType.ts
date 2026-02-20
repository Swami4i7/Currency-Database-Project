// exchangeratetype.ts

export interface Headers {
  Referer: string | undefined;
}

/**
 * Dynamic object representing one row from the scraped exchange rate table
 */
export interface ReturnResponseItem {
  [header: string]: string;
}

export interface FetchResult {
  rates: ReturnResponseItem[];
  lastUpdated?: string;
  calendarDate?: string;   
}

/**
 * Prepared row ready for Oracle DB insertion
 */
export interface DbInsertItem {
  calendarDate: string;    
  currency: string;
  rate: string;            
}
/**
 * Success response for CSV generation endpoint (if still used)
 */
export interface CsvSuccessMessage {
  FileName: string;
  Message: string;
}

/**
 * Common error shape returned by service functions
 */
export interface ErrorMessage {
  message: string;
  code?: number | string;
}

/**
 * Flexible API response shape for controllers
 */
export interface ApiResponse {
  code?: number;
  message?: string;
  data?: unknown;
  error?: string;
}