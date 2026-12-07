export type RoleName = 'ADMIN' | 'CUSTOMER';

export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'LOCKED';

export type AuthUser = {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  avatar?: string | null;
  role: RoleName;
};

export type LoginDto = {
  email: string;
  password: string;
};

export type RegisterDto = {
  fullName: string;
  email: string;
  phone: string;
  password: string;
};

export type LoginResponse = {
  accessToken: string;
  expiresIn: number;
  user: AuthUser;
};

export type RefreshResponse = {
  accessToken: string;
  expiresIn: number;
  user: AuthUser;
};

export type RegisterResponse = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  createdAt: string;
};

export type LogoutResponse = {
  message: string;
};

export type AuthMethod = 'LOCAL' | 'GOOGLE';

export type UserProfile = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  dateOfBirth: string | null;
  role: string;
  avatar: string | null;
  authMethod: AuthMethod;
};

export type ProfileResponse = UserProfile;

export type UpdateProfileDto = {
  fullName?: string;
  phone?: string | null;
  dateOfBirth?: string | null;
};

export type ForgotPasswordDto = {
  email: string;
};

export type ResetPasswordDto = {
  token: string;
  newPassword: string;
};

export type ChangePasswordDto = {
  currentPassword: string;
  newPassword: string;
};

export type MessageResponse = {
  message: string;
};

export type GoogleLoginDto = {
  idToken: string;
};
