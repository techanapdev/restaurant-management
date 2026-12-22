import { route } from "@/lib/api/route";
import { StationParams, StationPrinterBody } from "@/modules/printing/schema";
import { setStationPrinter } from "@/modules/printing/server/printing-service";

/** PUT /api/v1/kitchen-stations/:stationId/printer — screen / printer / both, and the printer's address. */
export const PUT = route({ params: StationParams, body: StationPrinterBody }, ({ supabase, params, body }) =>
  setStationPrinter(supabase, params.stationId, body),
);
