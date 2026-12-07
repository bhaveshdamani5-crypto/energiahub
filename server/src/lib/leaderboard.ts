export function isSeedDemoAccount(email: string): boolean {
  return /^(?:admin|demo|neighbor\d{2})@energiahub\.test$/i.test(email);
}
