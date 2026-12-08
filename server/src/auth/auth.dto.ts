import { IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator';

const PASSWORD_MSG = 'Şifre 6-72 karakter olmalı.';

export class RegisterDto {
  @IsString()
  @Length(3, 20, { message: 'Kullanıcı adı 3-20 karakter olmalı.' })
  @Matches(/^[a-zA-Z0-9_çğıöşüÇĞİÖŞÜ]+$/, { message: 'Kullanıcı adında sadece harf, rakam ve _ olabilir.' })
  username: string;

  @IsEmail({}, { message: 'Geçerli bir e-posta girin.' })
  @Length(3, 191, { message: 'Geçerli bir e-posta girin.' })
  email: string;

  @IsString()
  @Length(6, 72, { message: PASSWORD_MSG })
  password: string;

  /** Friend's invite code from the invite link (optional). */
  @IsOptional()
  @IsString()
  @Length(0, 16)
  invite?: string;
}

export class LoginDto {
  /** Username or e-mail. */
  @IsString()
  @Length(1, 191)
  login: string;

  @IsString()
  @Length(1, 72)
  password: string;
}

/** "Şifremi unuttum", step 1: username or e-mail → a code goes to the account's e-mail. */
export class ForgotDto {
  @IsString()
  @Length(1, 191)
  login: string;
}

/** Step 2: the code from the e-mail + the new password. */
export class ResetDto {
  @IsString()
  @Length(1, 191)
  login: string;

  @IsString()
  @Matches(/^\s*\d{6}\s*$/, { message: 'Kod 6 haneli olmalı.' })
  code: string;

  @IsString()
  @Length(6, 72, { message: PASSWORD_MSG })
  password: string;
}

export class PasswordDto {
  @IsString()
  @Length(1, 72)
  current: string;

  @IsString()
  @Length(6, 72, { message: PASSWORD_MSG })
  password: string;
}

export class EmailDto {
  @IsEmail({}, { message: 'Geçerli bir e-posta girin.' })
  @Length(3, 191, { message: 'Geçerli bir e-posta girin.' })
  email: string;

  /** Required when the account has a password. */
  @IsOptional()
  @IsString()
  @Length(0, 72)
  password?: string;
}

export class CodeDto {
  @IsString()
  @Matches(/^\s*\d{6}\s*$/, { message: 'Kod 6 haneli olmalı.' })
  code: string;
}

export class SocialDto {
  @IsString()
  @Length(10, 4096)
  token: string;

  @IsOptional()
  @IsString()
  @Length(0, 16)
  invite?: string;
}
