/** The drivers and vehicles the Cabs admin tables offer for a ride (an available driver; an active vehicle with its seats). */
export type DriverOption = { id: string; name: string };
export type VehicleOption = { id: string; numberPlate: string; model: string; capacity: number };
