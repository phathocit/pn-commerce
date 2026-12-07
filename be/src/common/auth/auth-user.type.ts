import { RoleName } from '../constants/role.constant';

export type AuthUser = {
  userId: string;
  sessionId: string;
  role: RoleName;
};
