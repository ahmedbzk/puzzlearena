import { IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator';

export class RegisterDto {
  @IsString()
  @Length(3, 20, { message: 'Kullanıcı adı 3-20 karakter olmalı.' })
  @Matches(/^[a-zA-Z0-9_çğıöşüÇĞİÖŞÜ]+$/, { message: 'Kullanıcı adında sadece harf, rakam ve _ olabilir.' })
  username: string;

  @IsOptional()
  @IsEmail({}, { message: 'Geçerli bir e-posta girin.' })
  email?: string;

  @IsString()
  @Length(6, 72, { message: 'Şifre en az 6 karakter olmalı.' })
  password: string;

  @IsOptional()
  @IsString()
  @Length(1, 16)
  avatar?: string;
}

export class ChangePasswordDto {
  @IsString()
  @Length(1, 72)
  current: string;

  @IsString()
  @Length(6, 72, { message: 'Yeni şifre en az 6 karakter olmalı.' })
  next: string;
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
