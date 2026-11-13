export interface User {
  id: string;
  email: string;
  name: string;
  role: 'USER' | 'ADMIN';
  city: string;
  ward: string | null;
  householdSize: number;
  points: number;
  createdAt: string;
}
