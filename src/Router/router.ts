import { Router } from "express";
import { customAuth } from "../MiddleWare/auth";
import { syncToDbController } from "../Controller/syncToDbController";
export const exchangeRateRoute = Router();

exchangeRateRoute.get('/sync-to-db/:dateTime?', customAuth, syncToDbController); 
