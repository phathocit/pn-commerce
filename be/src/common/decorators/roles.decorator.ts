import { SetMetadata } from '@nestjs/common';

import { ROLES_KEY } from '../constants/auth.constant';

import type { RoleName } from '../constants/role.constant';

export const Roles = (...roles: RoleName[]) => SetMetadata(ROLES_KEY, roles);
