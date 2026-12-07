export const ROLE = {
  ADMIN: 'ADMIN',
  CUSTOMER: 'CUSTOMER',
} as const;

export type RoleName = (typeof ROLE)[keyof typeof ROLE];
