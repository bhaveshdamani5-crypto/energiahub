export const CONSTANTS = {
  // Solar sizing
  AREA_PER_KW_M2: 10,
  USABLE_ROOF_FRACTION: 0.7,
  PERFORMANCE_RATIO: 0.75,
  DEFAULT_PEAK_SUN_HOURS: 5.0,
  MIN_PEAK_SUN_HOURS: 2.0,
  MAX_PEAK_SUN_HOURS: 7.5,
  DAYS_PER_MONTH: 30,
  PANEL_DEGRADATION_PER_YEAR: 0.005,
  PROJECTION_YEARS: 25,

  // Money (INR) - editable defaults
  COST_PER_KW_INR: 50000,
  DEFAULT_TARIFF_INR_PER_KWH: 7,
  SUBSIDY_ENABLED: true,
  SUBSIDY_FIRST_2KW_INR_PER_KW: 30000,
  SUBSIDY_3RD_KW_INR: 18000,
  SUBSIDY_MAX_INR: 78000,
  SUBSIDY_SPECIAL_FIRST_2KW_INR_PER_KW: 33000,
  SUBSIDY_SPECIAL_3RD_KW_INR: 19800,
  SUBSIDY_SPECIAL_MAX_INR: 85800,

  // Environment
  GRID_EMISSION_FACTOR_KG_PER_KWH: 0.82,
  CO2_PER_TREE_KG_PER_YEAR: 21,
  AVG_HOME_KWH_PER_DAY: 8,

  // Slab tariff used by Module 1 (ILLUSTRATIVE - edit to the local DISCOM tariff)
  TARIFF_SLABS: [
    { upToKwh: 100, ratePerKwh: 4.0 },
    { upToKwh: 200, ratePerKwh: 5.5 },
    { upToKwh: null, ratePerKwh: 7.0 },
  ] as { upToKwh: number | null; ratePerKwh: number }[],
  FIXED_CHARGE_INR: 0,

  // Appliance Showdown defaults; monthly energy uses watts × hours × duty cycle × 30.
  APPLIANCES: [
    { id: 'air-conditioner', name: 'Air conditioner (1.5 ton)', watts: 1500, hoursPerDay: 8, dutyCycle: 0.55 },
    { id: 'geyser', name: 'Water heater / geyser', watts: 2000, hoursPerDay: 0.75, dutyCycle: 1 },
    { id: 'refrigerator', name: 'Refrigerator', watts: 150, hoursPerDay: 24, dutyCycle: 0.35 },
    { id: 'ceiling-fan', name: 'Ceiling fan', watts: 75, hoursPerDay: 12, dutyCycle: 1 },
    { id: 'water-pump', name: 'Water pump', watts: 750, hoursPerDay: 1, dutyCycle: 0.35 },
    { id: 'induction-cooktop', name: 'Induction cooktop', watts: 1800, hoursPerDay: 1, dutyCycle: 0.65 },
    { id: 'television', name: 'LED television', watts: 100, hoursPerDay: 4, dutyCycle: 1 },
    { id: 'washing-machine', name: 'Washing machine', watts: 500, hoursPerDay: 1, dutyCycle: 0.25 },
    { id: 'room-cooler', name: 'Room air cooler', watts: 180, hoursPerDay: 8, dutyCycle: 0.7 },
    { id: 'laptop', name: 'Laptop', watts: 65, hoursPerDay: 6, dutyCycle: 1 },
    { id: 'led-bulb', name: 'LED bulb', watts: 9, hoursPerDay: 6, dutyCycle: 1 },
    { id: 'router', name: 'Wi-Fi router', watts: 12, hoursPerDay: 24, dutyCycle: 1 },
    { id: 'mixer', name: 'Mixer grinder', watts: 500, hoursPerDay: 0.2, dutyCycle: 1 },
    { id: 'clothes-iron', name: 'Electric iron', watts: 1000, hoursPerDay: 0.5, dutyCycle: 0.4 },
    { id: 'rice-cooker', name: 'Rice cooker', watts: 700, hoursPerDay: 0.75, dutyCycle: 0.45 },
  ] as const,

  // Gamification (Module 1)
  POINTS: { READING: 10, BILL_SAVED: 10, SAVER_BONUS: 20, SOLAR_ASSESSMENT: 15, STREAK_4: 50 },
};

export const publicConfig = () => ({
  GRID_EMISSION_FACTOR_KG_PER_KWH: CONSTANTS.GRID_EMISSION_FACTOR_KG_PER_KWH,
  DEFAULT_TARIFF_INR_PER_KWH: CONSTANTS.DEFAULT_TARIFF_INR_PER_KWH,
  COST_PER_KW_INR: CONSTANTS.COST_PER_KW_INR,
  CO2_PER_TREE_KG_PER_YEAR: CONSTANTS.CO2_PER_TREE_KG_PER_YEAR,
  PERFORMANCE_RATIO: CONSTANTS.PERFORMANCE_RATIO,
  AREA_PER_KW_M2: CONSTANTS.AREA_PER_KW_M2,
  USABLE_ROOF_FRACTION: CONSTANTS.USABLE_ROOF_FRACTION,
  TARIFF_SLABS: CONSTANTS.TARIFF_SLABS,
});
