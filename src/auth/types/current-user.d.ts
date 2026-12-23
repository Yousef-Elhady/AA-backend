import { UserRole } from '../../users/enums/user-role.enum';

export type CurrentUser = {
  id: number;
  role: UserRole;
};
