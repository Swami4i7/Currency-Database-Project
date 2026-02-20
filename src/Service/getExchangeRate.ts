const axios = require("axios");
const moment = require("moment");
const cheerio = require("cheerio");
import { Headers, ReturnResponseItem, ErrorMessage, FetchResult, DbInsertItem} from "../Type/exchangeRateType";
import oracledb from 'oracledb';

const headers: Headers = {
  Referer: process.env.referer,
};
async function fetchData(url: string): Promise<FetchResult> {
  let response;
  try {
    response = await axios.post(
      url,
      {},
      {
        headers,
      }
    );
  } catch (err: any) {
    console.error("Fetch error: ", err);
    if (err.code === "ERR_BAD_RESPONSE") {
      return { rates: [{ statusCode: err.response?.status, message: err.response?.statusText || "Bad response" }] };
    }
    return { rates: [{ message: err.response?.data?.message || err.message || "Unknown error" }] } as unknown as FetchResult;
  }
  
  const $ = cheerio.load(response.data);
  let returnResponse: ReturnResponseItem[] = [];
let lastUpdatedRaw: string | undefined;
let calendarDate: string | undefined;  // YYYY-MM-DD

const lastUpdatedP = $('p:contains("Last updated:")').first();
if (lastUpdatedP.length) {
  const text = lastUpdatedP.text().replaceAll(/\s+/g, ' ').trim();
  const match = text.match(/Last updated:\s*(.+)/i);
  if (match?.[1]) {
    lastUpdatedRaw = match[1].trim();
    let dateStr = lastUpdatedRaw;

    const monthMap: Record<string, string> = {
      'يناير': 'January',   'فبراير': 'February', 'مارس': 'March',
      'ابريل': 'April',     'مايو': 'May',       'يونيو': 'June',
      'يوليو': 'July',      'اغسطس': 'August',   'سبتمبر': 'September',
      'اكتوبر': 'October',  'نوفمبر': 'November','ديسمبر': 'December'
    };

    for (const [ar, en] of Object.entries(monthMap)) {
      dateStr = (dateStr || '').replace(new RegExp(ar, 'gi'), en);
    }

    const parsed = moment(dateStr, [
      "dddd DD MMMM YYYY hh:mm:ss A",  
      "dddd DD MMMM YYYY",             
      "DD MMMM YYYY hh:mm:ss A"
    ], true);

    if (parsed.isValid()) { 
      calendarDate = parsed.format('YYYY-MM-DD');
    } else {
      console.warn(`Could not parse date from: "${lastUpdatedRaw}"`);
    }
  }
}

if (!calendarDate) {
  return { rates: [], lastUpdated: undefined, calendarDate: undefined };
}
  const headerCells = $("thead tr th");
  const bodyCells = $("tbody tr td");
  let colIndex = 0;
  let rowObj: ReturnResponseItem = {};
  for (let i = 0; i < bodyCells.length; i++) {
    if (i > 0 && i % headerCells.length === 0) {
      returnResponse.push(rowObj);
      rowObj = {};
      colIndex = 0;
    }
    const headerText = $(headerCells[colIndex])
      .text()
      .replaceAll(/[\r\n]+/g, " ")
      .trim();

    rowObj[headerText] = $(bodyCells[i]).text().trim();
    colIndex++;
  }
  if (Object.keys(rowObj).length > 0) {
    returnResponse.push(rowObj);
  }
  return { rates: returnResponse, calendarDate };
}

export async function prepareExchangeData(url: string): Promise<{ data: DbInsertItem[], message: string | ErrorMessage }> {
  try {
    const fetchRes = await fetchData(url);
    const rows = fetchRes.rates ?? [];
    if (!fetchRes.calendarDate) {
      return {
        data: [],
        message: "Failed to parse calendar date from 'Last updated' on the page"
      };
    }

    if (rows.length === 0 || rows[0]?.message || rows[0]?.statusCode) {
      return {
        data: [],
        message: rows[0]?.message || "No rates found"
      };
    }

    const dbData: DbInsertItem[] = rows.map(row => {
      const currency = (row.Currency || '').trim().toUpperCase();
      if (!currency) {
        console.warn("Skipping row with empty currency:", row);
        return null;
      }

      return {
        calendarDate: fetchRes.calendarDate as string,
        currency,
        rate: (row.Rates || '0').trim()
      };
    }).filter((item): item is DbInsertItem => item !== null);

    if (dbData.length === 0) {
      return { data: [], message: "No valid currency/rate pairs found" };
    }

    console.log(`Prepared ${dbData.length} rows for date ${fetchRes.calendarDate}`);

    return { data: dbData, message: 'Data prepared successfully' };

  } catch (error: any) {
    console.error("prepareExchangeData error:", error);
    return { data: [], message: { message: "Internal error: " + error.message } };
  }
}

export async function syncToOracleDb(data: DbInsertItem[]): Promise<{ success: boolean; message: string }> {
  let connection;
  try {
    connection = await oracledb.getConnection('EXCHANGE_POOL');

    if (data.length === 0) {
      return { success: true, message: "No data to insert" };
    }

    const targetDate = data[0].calendarDate;
    if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      throw new Error(`Invalid calendar date format: ${targetDate}`);
    }

    console.log(`[DB] Preparing to insert ${data.length} rows for calendar date ${targetDate}`);

    const insertQuery = `
      INSERT INTO xxgal_cbuae_er_sync_t (
        er_sync_id,
        calender_date,
        currency,
        rate,
        processed_flag,
        created_by,
        creation_date,
        last_updated_by,
        last_update_date,
        last_update_login
      ) VALUES (
        xxgal_cbuae_er_sync_s.NEXTVAL,
        TO_DATE(:1, 'YYYY-MM-DD'),
        :2,
        :3,
        'N',
        1,
        SYSDATE,
        1,
        SYSDATE,
        1
      )
    `;

    const binds = data.map(item => [
      item.calendarDate,                    
      item.currency,
      Number.parseFloat(item.rate) || 0    
    ]);

    const result = await connection.executeMany(insertQuery, binds, {
      autoCommit: false
    });

    await connection.commit();

    const insertedCount = result.rowsAffected || data.length;

    return {
      success: true,
      message: `Successfully inserted ${insertedCount} rows for ${targetDate}`
    };

  } catch (error: any) {
    if (connection) await connection.rollback();
    console.error('syncToOracleDb error:', error);
    return { success: false, message: error.message || 'Insert failed' };
  } finally {
    if (connection) await connection.close();
  }
}

export async function syncExchangeRates(): Promise<{
  success: boolean;
  message: string;
  rowsProcessed?: number;
  error?: any;
}> {
  try {
    const url = process.env.exchangeRateUrl || "";
    if (!url) {
      return { success: false, message: "Missing exchangeRateUrl in env" };
    }

    console.log(`[SYNC] URL: ${url}`);
    
    const { data, message } = await prepareExchangeData(url);
    
    if (typeof message !== 'string') {
      return { success: false, message: message.message || "Prepare failed", error: message };
    }

    if (data.length === 0) {
      return { success: false, message: "No data to sync" };
    }

    console.log(`[SYNC] Prepared ${data.length} items`);

    const syncResult = await syncToOracleDb(data);

    if (!syncResult.success) {
      return { success: false, message: syncResult.message };
    }

    return {
      success: true,
      message: "Sync completed successfully",
      rowsProcessed: data.length
    };
  } catch (err: any) {
    console.error("[SYNC] Error:", err);
    return { success: false, message: "Sync failed", error: err.message };
  }
}