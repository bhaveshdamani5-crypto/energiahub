const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

export const formatInr = (v: number) => inr.format(v);
export const formatKwh = (v: number) => `${num.format(v)} kWh`;
export const formatKg = (kg: number) => (kg >= 1000 ? `${num.format(kg / 1000)} t CO₂` : `${num.format(kg)} kg CO₂`);
export const formatNumber = (v: number) => num.format(v);
