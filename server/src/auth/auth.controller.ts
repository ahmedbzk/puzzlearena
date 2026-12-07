import { Throttle } from '@nestjs/throttler';
import { LIMIT } from '../common/throttle';
import { Body, Controller, Get, HttpCode, Ip, Post, UseGuards } from '@nestjs/common';
import { ConfirmPasswordDto, LoginDto, PasswordDto, RecoverDto, RegisterDto } from './auth.dto';
import { AuthGuard, AuthUser, CurrentUser } from './auth.guard';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Throttle(LIMIT.register)
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Throttle(LIMIT.login)
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto, @Ip() ip: string) {
    return this.auth.login(dto, ip);
  }

  /** "Şifremi unuttum": username + recovery code → new password (and a fresh code). */
  @Throttle(LIMIT.recover)
  @Post('recover')
  @HttpCode(200)
  recover(@Body() dto: RecoverDto, @Ip() ip: string) {
    return this.auth.recover(dto, ip);
  }

  @Throttle(LIMIT.recover)
  @Post('password')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  password(@CurrentUser() user: AuthUser, @Body() dto: PasswordDto) {
    return this.auth.changePassword(user.id, dto);
  }

  @Throttle(LIMIT.recover)
  @Post('recovery-code')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  recoveryCode(@CurrentUser() user: AuthUser, @Body() dto: ConfirmPasswordDto) {
    return this.auth.newRecoveryCode(user.id, dto.password);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
