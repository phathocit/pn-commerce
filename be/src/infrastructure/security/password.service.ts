import { Injectable } from '@nestjs/common';
import { hashPassword, verifyPassword } from './password.util';

@Injectable()
export class PasswordService {
  hash(password: string) {
    return hashPassword(password);
  }

  verify(hash: string, password: string) {
    return verifyPassword(hash, password);
  }
}
