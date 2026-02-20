
import { Request, Response } from "express";
import { syncExchangeRates } from "../Service/getExchangeRate";  // adjust path

export const syncToDbController = async (req: Request, res: Response) => {
  try {
    const result = await syncExchangeRates();

    if (!result.success) {
      return res.status(500).json({
        success: false,
        message: result.message || "Sync failed",
        error: result.error || null
      });
    }
    return res.status(200).json({
      success: true,
      message: result.message,
      rowsProcessed: result.rowsProcessed || 0
    });

  } catch (error: any) {
    console.error("[syncToDbController] Error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error during sync",
      error: error.message || "Unknown error"
    });
  }
};