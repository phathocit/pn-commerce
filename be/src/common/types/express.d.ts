import 'express-serve-static-core';
import { AuthUser } from 'src/common/auth/auth-user.type';

declare module 'express-serve-static-core' {
  interface Request {
    requestId: string;
    user?: AuthUser;
  }
}
