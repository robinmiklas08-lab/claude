export type StubRow = Record<string, unknown>;
export interface StubData { cities: StubRow[]; restaurants: StubRow[]; dishes: StubRow[]; restaurant_hours: StubRow[]; cuisines: StubRow[] }
export function createData(): StubData;
export function applyRatings(data: StubData): void;
